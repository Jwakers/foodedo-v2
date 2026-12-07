import { defaultPlanServings } from "./mealPlans/model";
import { planIngredientKey } from "../../src/lib/domain/ingredient-helpers";
import { internal } from "../_generated/api";
import {
  deriveShoppingListItems,
  shoppingItemIdentityKey,
  shoppingRequirementsKey,
  SHOPPING_LIST_LIMITS,
} from "../../src/lib/domain/shopping-list";
import { recipeServingModel } from "../../src/lib/domain/ingredient-scaling";
import { withStepIngredientMappings } from "../../src/lib/domain/step-ingredients";
import type { RecipeIngredientLine } from "../../src/lib/domain/recipes";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import type { SpaceId } from "./spaces";

import { maximumPlanSlots } from "./activePlan";
const maximumListsForOnePlan = 10;

/** Keep the active plan atomic; archived history is reconciled one plan per batch. */
export async function syncShoppingListsForRecipe(
  ctx: MutationCtx,
  ownerId: SpaceId,
  recipeId: Id<"recipes">,
) {
  const plans = await ctx.db
    .query("mealPlans")
    .withIndex("by_owner_and_status_and_updated_at", (q) =>
      q.eq("ownerId", ownerId).eq("status", "active"),
    )
    .take(3);
  if (plans.length > 2)
    throw new Error("Resolve active plan conflicts before editing recipes.");
  for (const plan of plans) {
    const slots = await ctx.db
      .query("mealSlots")
      .withIndex("by_plan_and_date", (q) => q.eq("mealPlanId", plan._id))
      .take(maximumPlanSlots + 1);
    if (slots.length > maximumPlanSlots)
      throw new Error("This plan exceeds the supported limit.");
    if (slots.some((slot) => slot.recipeId === recipeId))
      await syncShoppingListForPlan(ctx, ownerId, plan._id);
  }
  // Refresh up to two historical references inline without nesting a second pagination.
  const history = await ctx.db
    .query("mealSlots")
    .withIndex("by_recipe", (q) => q.eq("recipeId", recipeId))
    .take(3);
  for (const slot of history.slice(0, 2)) {
    const historicalPlan = await ctx.db.get(slot.mealPlanId);
    if (
      historicalPlan?.ownerId === ownerId &&
      historicalPlan.status === "archived"
    )
      await syncShoppingListForPlan(ctx, ownerId, historicalPlan._id);
  }
  if (history.length > 2)
    await ctx.scheduler.runAfter(
      0,
      internal.shoppingListReconciliation.reconcileRecipeHistory,
      { recipeId, cursor: null },
    );
}

/**
 * Marks an existing linked list archived without re-deriving its items.
 * Used when a plan is archived so Shop history stays consistent.
 */
export async function archiveShoppingListForPlan(
  ctx: MutationCtx,
  ownerId: SpaceId,
  mealPlanId: Id<"mealPlans">,
  updatedAt: number,
) {
  const lists = await ctx.db
    .query("shoppingLists")
    .withIndex("by_meal_plan", (q) => q.eq("mealPlanId", mealPlanId))
    .order("desc")
    .take(maximumListsForOnePlan + 1);
  if (lists.length > maximumListsForOnePlan) {
    throw new Error("A meal plan has too many shopping lists to reconcile.");
  }

  for (const list of lists) {
    if (list.ownerId !== ownerId) continue;
    if (list.status === "archived") continue;
    await ctx.db.patch(list._id, { status: "archived", updatedAt });
  }
}

/**
 * Makes one plan's list match its current recipes while preserving explicit
 * user state on ingredients that still exist.
 */
export async function syncShoppingListForPlan(
  ctx: MutationCtx,
  ownerId: SpaceId,
  mealPlanId: Id<"mealPlans">,
  options: { newlySelectedIngredientKeys?: readonly string[] } = {},
) {
  const mealPlan = await ctx.db.get(mealPlanId);
  if (mealPlan === null || mealPlan.ownerId !== ownerId) {
    throw new Error("The meal plan is unavailable.");
  }

  const mealSlots = await ctx.db
    .query("mealSlots")
    .withIndex("by_plan_and_date", (q) => q.eq("mealPlanId", mealPlanId))
    .take(maximumPlanSlots + 1);
  if (mealSlots.length === 0 || mealSlots.length > maximumPlanSlots) {
    throw new Error("The meal plan cannot be turned into a shopping list.");
  }

  const recipes: Array<{
    recipeId: Id<"recipes">;
    title: string;
    requestedServings: number;
    date: string;
    ingredients: RecipeIngredientLine[];
  }> = [];
  for (const mealSlot of mealSlots) {
    const recipe = await ctx.db.get(mealSlot.recipeId);
    if (recipe === null || recipe.ownerId !== ownerId) {
      throw new Error("A planned recipe is unavailable.");
    }
    recipes.push({
      recipeId: recipe._id,
      title: recipe.title,
      requestedServings:
        mealSlot.servingsOverride ?? mealPlan.servings ?? defaultPlanServings,
      date: mealSlot.date,
      ingredients: recipeServingModel(
        {
          ...withStepIngredientMappings(recipe),
          ingredients: recipe.ingredients.map((ingredient) => ({
            ...ingredient,
            shoppingCategory: ingredient.shoppingCategory ?? "other",
          })),
        },
        mealSlot.servingsOverride ?? mealPlan.servings ?? defaultPlanServings,
      ).ingredients,
    });
  }

  const ingredientsAtHome = new Set(
    (mealPlan.ingredientsToUse ?? []).map(planIngredientKey),
  );
  const derivedItems = deriveShoppingListItems(recipes);
  if (derivedItems.length > SHOPPING_LIST_LIMITS.items) {
    throw new Error("The shopping list exceeds the supported item limit.");
  }

  const lists = await ctx.db
    .query("shoppingLists")
    .withIndex("by_meal_plan", (q) => q.eq("mealPlanId", mealPlanId))
    .order("desc")
    .take(maximumListsForOnePlan + 1);
  if (lists.length > maximumListsForOnePlan) {
    throw new Error("A meal plan has too many shopping lists to reconcile.");
  }

  const changedAt = Math.max(Date.now(), mealPlan.updatedAt);
  const shoppingListId =
    lists[0]?._id ??
    (await ctx.db.insert("shoppingLists", {
      ownerId,
      mealPlanId,
      mealPlanUpdatedAt: mealPlan.updatedAt,
      status: mealPlan.status,
      createdAt: changedAt,
      updatedAt: changedAt,
    }));

  const existingItems = await ctx.db
    .query("shoppingListItems")
    .withIndex("by_list_and_order", (q) =>
      q.eq("shoppingListId", shoppingListId),
    )
    .take(SHOPPING_LIST_LIMITS.items + 1);
  if (existingItems.length > SHOPPING_LIST_LIMITS.items) {
    throw new Error("The shopping list exceeds the supported item limit.");
  }

  const derivedByKey = new Map<string, Doc<"shoppingListItems">[]>();
  const manualItems: Doc<"shoppingListItems">[] = [];
  for (const item of existingItems) {
    if (item.origin === "manual") {
      manualItems.push(item);
      continue;
    }
    const key = shoppingItemIdentityKey(item.name, item.category ?? "other");
    const matchingItems = derivedByKey.get(key) ?? [];
    matchingItems.push(item);
    derivedByKey.set(key, matchingItems);
  }

  for (let order = 0; order < derivedItems.length; order += 1) {
    const nextItem = derivedItems[order]!;
    const key = shoppingItemIdentityKey(nextItem.name, nextItem.category);
    const matches = derivedByKey.get(key) ?? [];
    // When old spellings collapse into one item, only carry completed/removed
    // state if every previous row had it. A partially bought total still needs
    // to be visible on the list.
    const mergedState =
      matches.length > 1
        ? {
            checked: matches.every((item) => item.checked),
            deletedAt: matches.every((item) => item.deletedAt !== undefined)
              ? matches[0]!.deletedAt
              : undefined,
          }
        : {};
    const existingItem = matches.shift();
    derivedByKey.delete(key);
    for (const duplicate of matches) await ctx.db.delete(duplicate._id);

    if (existingItem === undefined) {
      await ctx.db.insert("shoppingListItems", {
        shoppingListId,
        ownerId,
        name: nextItem.name,
        displayName: nextItem.displayName,
        category: nextItem.category,
        detailLines: nextItem.detailLines,
        sourceRecipeIds: nextItem.sourceRecipeIds,
        sources: nextItem.sources,
        origin: "derived",
        treatment: nextItem.treatment,
        included:
          nextItem.treatment === "required" || ingredientsAtHome.has(key),
        checked: false,
        order,
        createdAt: changedAt,
        updatedAt: changedAt,
      });
      continue;
    }

    const recheckAtHome =
      ingredientsAtHome.has(key) &&
      shoppingRequirementsKey(nextItem.name, existingItem.sources ?? []) !==
        shoppingRequirementsKey(nextItem.name, nextItem.sources);
    const included =
      nextItem.treatment === "required" ||
      options.newlySelectedIngredientKeys?.includes(key)
        ? true
        : existingItem.treatment === "staple"
          ? existingItem.included
          : existingItem.checked;
    await ctx.db.patch(existingItem._id, {
      ...mergedState,
      ...(recheckAtHome ? { checked: false, deletedAt: undefined } : {}),
      name: nextItem.name,
      displayName: nextItem.displayName,
      category: nextItem.category,
      detailLines: nextItem.detailLines,
      sourceRecipeIds: nextItem.sourceRecipeIds,
      sources: nextItem.sources,
      treatment: nextItem.treatment,
      included,
      order,
      updatedAt: changedAt,
    });
  }

  for (const obsoleteItems of derivedByKey.values()) {
    for (const item of obsoleteItems) await ctx.db.delete(item._id);
  }

  manualItems.sort((a, b) => a.order - b.order);
  for (let index = 0; index < manualItems.length; index += 1) {
    await ctx.db.patch(manualItems[index]!._id, {
      order: derivedItems.length + index,
      updatedAt: changedAt,
    });
  }

  await ctx.db.patch(shoppingListId, {
    mealPlanUpdatedAt: mealPlan.updatedAt,
    status: mealPlan.status,
    updatedAt: changedAt,
  });

  for (const duplicateList of lists.slice(1)) {
    await deleteShoppingList(ctx, duplicateList._id);
  }

  return shoppingListId;
}

async function deleteShoppingList(
  ctx: MutationCtx,
  shoppingListId: Id<"shoppingLists">,
) {
  const items = await ctx.db
    .query("shoppingListItems")
    .withIndex("by_list_and_order", (q) =>
      q.eq("shoppingListId", shoppingListId),
    )
    .take(SHOPPING_LIST_LIMITS.items + 1);
  if (items.length > SHOPPING_LIST_LIMITS.items) {
    throw new Error("The shopping list exceeds the supported item limit.");
  }
  for (const item of items) await ctx.db.delete(item._id);
  await ctx.db.delete(shoppingListId);
}

/** Carry intentional shopping state across an explicitly reviewed replacement. */
export async function carryShoppingState(
  ctx: MutationCtx,
  previousPlanId: Id<"mealPlans">,
  nextPlanId: Id<"mealPlans">,
) {
  const [previous, next] = await Promise.all(
    [previousPlanId, nextPlanId].map((mealPlanId) =>
      ctx.db
        .query("shoppingLists")
        .withIndex("by_meal_plan", (q) => q.eq("mealPlanId", mealPlanId))
        .unique(),
    ),
  );
  if (!previous || !next || previous.ownerId !== next.ownerId) return;
  const readItems = (shoppingListId: Id<"shoppingLists">) =>
    ctx.db
      .query("shoppingListItems")
      .withIndex("by_list_and_order", (q) =>
        q.eq("shoppingListId", shoppingListId),
      )
      .take(SHOPPING_LIST_LIMITS.items + 1);
  const [oldItems, newItems] = await Promise.all([
    readItems(previous._id),
    readItems(next._id),
  ]);
  const manual = oldItems.filter((item) => item.origin === "manual");
  if (
    oldItems.length > SHOPPING_LIST_LIMITS.items ||
    newItems.length + manual.length > SHOPPING_LIST_LIMITS.items
  )
    throw new Error("The shopping list exceeds the supported item limit.");
  const byKey = new Map(
    oldItems
      .filter((item) => item.origin === "derived")
      .map((item) => [
        shoppingItemIdentityKey(item.name, item.category ?? "other"),
        item,
      ]),
  );
  for (const item of newItems) {
    const old = byKey.get(
      shoppingItemIdentityKey(item.name, item.category ?? "other"),
    );
    if (old)
      await ctx.db.patch(item._id, {
        checked: old.checked,
        deletedAt: old.deletedAt,
        included: item.treatment === "required" || old.included,
      });
  }
  for (const [i, item] of manual.entries()) {
    const { _id, _creationTime, ...content } = item;
    void _id;
    void _creationTime;
    await ctx.db.insert("shoppingListItems", {
      ...content,
      shoppingListId: next._id,
      order: newItems.length + i,
    });
  }
}
