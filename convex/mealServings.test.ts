import { expect, test } from "vitest";
import { convexTest } from "../tests/convex-test";
import { api, internal } from "./_generated/api";
import prawns from "../tests/fixtures/prawn-serving-regression.json";
import {
  prepareRecipeContent,
  type CatalogueMeal,
} from "../src/lib/domain/recipes";
import schema from "./schema";
import { syncShoppingListForPlan } from "./lib/shoppingListSync";

const modules = import.meta.glob("./**/*.ts");
async function setup() {
  const t = convexTest(schema, modules);
  const seed = await t.run(async (ctx) => {
    const ownerId = await ctx.db.insert("users", {
      authSubject: "servings-owner",
      email: null,
      name: null,
      createdAt: 1,
      updatedAt: 1,
    });
    const strangerId = await ctx.db.insert("users", {
      authSubject: "servings-stranger",
      email: null,
      name: null,
      createdAt: 1,
      updatedAt: 1,
    });
    const recipeId = await ctx.db.insert("recipes", {
      ownerId,
      title: "Tomato pasta",
      source: { type: "manual" },
      servings: 4,
      proteinCategory: "meat-free",
      ingredients: [
        {
          id: "pasta",
          name: "pasta",
          quantity: "400",
          unit: "g",
          shoppingCategory: "pantry",
        },
        {
          id: "tomato",
          name: "tomatoes",
          quantity: "400",
          unit: "g",
          shoppingCategory: "fruit_and_veg",
        },
        {
          id: "salt",
          name: "salt",
          quantity: "4",
          unit: "g",
          shoppingCategory: "pantry",
        },
      ],
      steps: [{ id: "cook", text: "Cook." }],
      updatedAt: 1,
    });
    const planId = await ctx.db.insert("mealPlans", {
      ownerId,
      startDate: "2026-12-07",
      endDate: "2026-12-09",
      servings: 4,
      status: "active",
      createdAt: 1,
      updatedAt: 1,
    });
    const slots = [];
    for (const date of ["2026-12-07", "2026-12-08", "2026-12-09"])
      slots.push(
        await ctx.db.insert("mealSlots", {
          ownerId,
          mealPlanId: planId,
          date,
          recipeId,
          status: "planned",
          createdAt: 1,
          updatedAt: 1,
        }),
      );
    await syncShoppingListForPlan(ctx, ownerId, planId);
    return { ownerId, strangerId, recipeId, planId, slots };
  });
  const owner = t.withIdentity({ subject: "servings-owner" });
  const stranger = t.withIdentity({ subject: "servings-stranger" });
  async function plan() {
    const result = await owner.query(api.mealPlans.getCurrent, {});
    if (!result) throw new Error("Missing plan");
    return result;
  }
  async function shop() {
    const result = await owner.query(api.shoppingLists.getCurrent, {});
    if (result.status !== "ready" || !result.list)
      throw new Error("Missing list");
    return result.list;
  }
  async function update(date: string, servingsOverride: number | null) {
    const result = await owner.mutation(api.mealPlans.setMealServings, {
      mealPlanId: seed.planId,
      expectedUpdatedAt: (await plan()).updatedAt,
      date,
      servingsOverride,
    });
    expect(result.status).toBe("updated");
    return result;
  }
  return { t, ...seed, owner, stranger, plan, shop, update };
}

test("per-occurrence quantities preserve one shopping list, checks, removals, staples, extras and recipe yield", async () => {
  const f = await setup();
  const initial = await f.shop();
  const pasta = initial.items.find((i) => i.name === "pasta")!;
  const tomatoes = initial.items.find((i) => i.name === "tomatoes")!;
  const salt = initial.items.find((i) => i.name === "salt")!;
  await f.owner.mutation(api.shoppingLists.setItemChecked, {
    itemId: pasta._id,
    checked: true,
  });
  await f.owner.mutation(api.shoppingLists.removeItem, {
    itemId: tomatoes._id,
  });
  await f.owner.mutation(api.shoppingLists.setStapleIncluded, {
    itemId: salt._id,
    included: true,
  });
  await f.owner.mutation(api.shoppingLists.addItem, {
    shoppingListId: initial._id,
    name: "Milk",
  });
  await f.update("2026-12-07", 2);
  await f.update("2026-12-08", 2);
  const list = await f.shop();
  expect(list._id).toBe(initial._id);
  const updatedPasta = list.items.find((i) => i._id === pasta._id)!;
  expect(updatedPasta.checked).toBe(true);
  expect(
    updatedPasta.sources.map((s) => [s.date, s.amount, s.requestedServings]),
  ).toEqual([
    ["2026-12-07", "200 g", 2],
    ["2026-12-08", "200 g", 2],
    ["2026-12-09", "400 g", 4],
  ]);
  expect(
    list.items.find((i) => i._id === tomatoes._id)?.deletedAt,
  ).not.toBeNull();
  expect(list.items.find((i) => i._id === salt._id)?.included).toBe(true);
  expect(list.items.find((i) => i.name === "Milk")).toMatchObject({
    origin: "manual",
    checked: false,
  });
  expect(
    (await f.owner.query(api.recipes.getMine, { recipeId: f.recipeId }))
      ?.servings,
  ).toBe(4);
  expect((await f.plan()).servings).toBe(4);
  // Old lists with amounts but no source serving count resolve each dated occurrence.
  await f.t.run((ctx) =>
    ctx.db.patch(pasta._id, {
      sources: updatedPasta.sources.map(
        ({ recipeId, recipeTitle, date, amount }) => ({
          recipeId,
          recipeTitle,
          date,
          amount,
        }),
      ),
    }),
  );
  expect(
    (await f.shop()).items
      .find((i) => i._id === pasta._id)
      ?.sources.map((s) => s.requestedServings),
  ).toEqual([2, 2, 4]);
  await f.t.run((ctx) => ctx.db.patch(pasta._id, { sources: undefined }));
  expect(
    (await f.shop()).items
      .find((i) => i._id === pasta._id)
      ?.sources.map((s) => s.amount),
  ).toEqual(["200 g", "200 g", "400 g"]);
  const current = await f.plan();
  await f.owner.mutation(api.mealPlans.adjustActivePlan, {
    mealPlanId: current._id,
    expectedUpdatedAt: current.updatedAt,
    planDays: 3,
    startDate: current.startDate,
    servings: 6,
    persistForFuture: false,
  });
  expect(
    (await f.shop()).items
      .find((i) => i._id === pasta._id)
      ?.sources.map((s) => s.amount),
  ).toEqual(["200 g", "200 g", "600 g"]);
  await f.update("2026-12-07", null);
  expect((await f.plan()).mealSlots[0]?.servingsOverride).toBeUndefined();
  expect(
    (await f.shop()).items
      .find((i) => i._id === pasta._id)
      ?.sources.map((s) => s.amount),
  ).toEqual(["600 g", "200 g", "600 g"]);
});

test("minimums, source-only recipes and missing yields still govern cooking amounts", async () => {
  const f = await setup();
  await f.t.run((ctx) => ctx.db.patch(f.recipeId, { minimumServings: 3 }));
  await f.update("2026-12-07", 1);
  expect(
    (await f.shop()).items.find((i) => i.name === "pasta")?.sources[0],
  ).toMatchObject({ amount: "300 g", requestedServings: 1 });
  await f.t.run((ctx) =>
    ctx.db.patch(f.recipeId, { servingScaling: "source_only" }),
  );
  await f.update("2026-12-07", 2);
  expect(
    (await f.shop()).items.find((i) => i.name === "pasta")?.sources[0],
  ).toMatchObject({ amount: "400 g", requestedServings: 2 });
  await f.t.run((ctx) =>
    ctx.db.patch(f.recipeId, {
      servingScaling: undefined,
      minimumServings: undefined,
      servings: undefined,
    }),
  );
  await f.update("2026-12-07", 1);
  expect(
    (await f.shop()).items.find((i) => i.name === "pasta")?.sources[0]?.amount,
  ).toBe("400 g");
});

test("stale edits, invalid counts, empty dates, resolved meals and archived plans cannot change quantities", async () => {
  const f = await setup();
  const args = {
    mealPlanId: f.planId,
    expectedUpdatedAt: 1,
    date: "2026-12-07",
    servingsOverride: 2,
  };
  const result = await f.update(args.date, 2);
  const before = await f.shop();
  expect(
    await f.owner.mutation(api.mealPlans.setMealServings, {
      ...args,
      servingsOverride: 3,
    }),
  ).toEqual({ status: "plan_changed" });
  for (const value of [0, -1, 1.5, 21])
    await expect(
      f.owner.mutation(api.mealPlans.setMealServings, {
        ...args,
        expectedUpdatedAt: (await f.plan()).updatedAt,
        servingsOverride: value,
      }),
    ).rejects.toThrow();
  expect(
    await f.owner.mutation(api.mealPlans.setMealServings, {
      ...args,
      expectedUpdatedAt: (await f.plan()).updatedAt,
      date: "2026-12-10",
    }),
  ).toEqual({ status: "plan_unavailable" });
  expect(await f.shop()).toEqual(before);
  expect(result.status).toBe("updated");
  await f.t.run((ctx) => ctx.db.patch(f.slots[0]!, { status: "cooked" }));
  expect(
    await f.owner.mutation(api.mealPlans.setMealServings, {
      ...args,
      expectedUpdatedAt: (await f.plan()).updatedAt,
    }),
  ).toEqual({ status: "plan_unavailable" });
  await f.t.run((ctx) => ctx.db.patch(f.planId, { status: "archived" }));
  expect(await f.owner.mutation(api.mealPlans.setMealServings, args)).toEqual({
    status: "no_active_plan",
  });
  const archived = await f.owner.query(api.mealPlans.getArchived, {
    mealPlanId: f.planId,
  });
  expect(archived?.mealSlots[0]?.servingsOverride).toBe(2);
});

test("authorization and transaction rollback protect other plans and shopping lists", async () => {
  const f = await setup();
  const args = {
    mealPlanId: f.planId,
    expectedUpdatedAt: 1,
    date: "2026-12-07",
    servingsOverride: 2,
  };
  await expect(
    f.t.mutation(api.mealPlans.setMealServings, args),
  ).rejects.toThrow();
  expect(
    await f.stranger.mutation(api.mealPlans.setMealServings, args),
  ).toEqual({ status: "no_active_plan" });
  await f.t.run(async (ctx) => {
    const foreignRecipe = await ctx.db.insert("recipes", {
      ownerId: f.strangerId,
      title: "Private",
      source: { type: "manual" },
      proteinCategory: "beef",
      ingredients: [],
      steps: [],
      updatedAt: 1,
    });
    await ctx.db.patch(f.slots[1]!, { recipeId: foreignRecipe });
  });
  await expect(
    f.owner.mutation(api.mealPlans.setMealServings, args),
  ).rejects.toThrow("unavailable");
  expect((await f.plan()).updatedAt).toBe(1);
  expect((await f.plan()).mealSlots[0]?.servingsOverride).toBeUndefined();
  expect(await f.t.run((ctx) => ctx.db.get(f.slots[0]!))).toMatchObject({
    updatedAt: 1,
  });
});

test("household copy keeps overrides; members can edit shared servings without touching private plans", async () => {
  const f = await setup();
  await f.update("2026-12-07", 2);
  const householdId = await f.owner.mutation(api.households.create, {});
  const shared = await f.owner.query(api.mealPlans.getCurrent, { householdId });
  expect(shared?.mealSlots[0]?.servingsOverride).toBe(2);
  const sharedArgs = {
    householdId,
    mealPlanId: shared!._id,
    expectedUpdatedAt: shared!.updatedAt,
    date: "2026-12-07",
    servingsOverride: 3,
  };
  await expect(
    f.stranger.mutation(api.mealPlans.setMealServings, sharedArgs),
  ).rejects.toThrow();
  const token = "b".repeat(64);
  await f.owner.mutation(api.households.invite, { householdId, token });
  await f.stranger.mutation(api.households.acceptInvite, { token });
  expect(
    (await f.stranger.mutation(api.mealPlans.setMealServings, sharedArgs))
      .status,
  ).toBe("updated");
  const shop = await f.stranger.query(api.shoppingLists.getCurrent, {
    householdId,
  });
  if (shop.status !== "ready" || !shop.list)
    throw new Error("Missing shared list");
  expect(
    shop.list.items.find((i) => i.name === "pasta")?.sources[0],
  ).toMatchObject({ amount: "300 g", requestedServings: 3 });
  expect((await f.plan()).mealSlots[0]?.servingsOverride).toBe(2);
  expect(
    (await f.shop()).items.find((i) => i.name === "pasta")?.sources[0]?.amount,
  ).toBe("200 g");
});

test("claim validates and persists per-meal overrides idempotently with shopping quantities", async () => {
  const f = await setup();
  await f.t.run(async (ctx) => {
    const imageStorageId = await ctx.storage.store(new Blob(["image"]));
    const recipe = await ctx.db.get(f.recipeId);
    if (!recipe) throw new Error("Missing recipe");
    await ctx.db.insert("catalogueMeals", {
      catalogueMealId: "servings-pasta",
      version: 1,
      slug: "servings-pasta",
      position: 0,
      status: "published",
      title: recipe.title,
      servings: 4,
      proteinCategory: recipe.proteinCategory,
      ingredients: recipe.ingredients,
      steps: recipe.steps,
      imageStorageId,
      createdAt: 1,
      publishedAt: 1,
    });
  });
  const args = {
    schemaVersion: 3 as const,
    claimKey: "servings_claim_test_12345",
    planStartDate: "2026-12-10",
    servings: 4,
    mealChoices: [
      {
        date: "2026-12-10",
        catalogueMealId: "servings-pasta",
        catalogueVersion: 1,
        servingsOverride: 2,
      },
      {
        date: "2026-12-11",
        catalogueMealId: "servings-pasta",
        catalogueVersion: 1,
      },
      { date: "2026-12-12", catalogueMealId: null, catalogueVersion: null },
    ],
  };
  for (const value of [0, 21, 1.5])
    await expect(
      f.owner.mutation(api.mealPlans.claimGuestDraft, {
        ...args,
        mealChoices: args.mealChoices.map((c, i) =>
          i === 0 ? { ...c, servingsOverride: value } : c,
        ),
      }),
    ).rejects.toThrow();
  await expect(
    f.owner.mutation(api.mealPlans.claimGuestDraft, {
      ...args,
      mealChoices: args.mealChoices.map((c, i) =>
        i === 2 ? { ...c, servingsOverride: 2 } : c,
      ),
    }),
  ).rejects.toThrow();
  expect((await f.plan())._id).toBe(f.planId);
  expect(
    (await f.owner.mutation(api.mealPlans.claimGuestDraft, args)).status,
  ).toBe("claimed");
  expect(
    (await f.owner.mutation(api.mealPlans.claimGuestDraft, args)).status,
  ).toBe("already_claimed");
  expect((await f.plan()).mealSlots.map((s) => s.servingsOverride)).toEqual([
    2,
    undefined,
  ]);
  expect(
    (await f.shop()).items
      .find((i) => i.name === "pasta")
      ?.sources.map((s) => [s.amount, s.requestedServings]),
  ).toEqual([
    ["200 g", 2],
    ["400 g", 4],
  ]);
});

test("swaps, their undo, date adjustment preserve the right occurrence scope", async () => {
  const f = await setup();
  await f.update("2026-12-07", 2);
  const replacementId = await f.owner.mutation(api.recipes.create, {
    recipe: {
      title: "Rice",
      servings: 4,
      proteinCategory: "meat-free",
      ingredients: [
        {
          id: "rice",
          name: "rice",
          quantity: "400",
          unit: "g",
          shoppingCategory: "pantry",
        },
      ],
      steps: [{ id: "cook", text: "Cook." }],
    },
  });
  await f.t.run((ctx) =>
    ctx.db.patch(replacementId, {
      source: { type: "import", method: "text", importedAt: 1 },
      savedAt: 1,
      servingScaling: "safe",
    }),
  );
  const swapped = await f.owner.mutation(api.mealPlans.planMeal, {
    mealPlanId: f.planId,
    expectedUpdatedAt: (await f.plan()).updatedAt,
    date: "2026-12-07",
    importedRecipeId: replacementId,
    includeUndo: true,
  });
  expect(swapped.status).toBe("planned");
  expect((await f.plan()).mealSlots[0]?.servingsOverride).toBe(2);
  expect(
    (await f.shop()).items.find((i) => i.name === "rice")?.sources[0]?.amount,
  ).toBe("200 g");
  if (swapped.status !== "planned" || !swapped.undo)
    throw new Error("Missing undo");
  expect(
    await f.owner.mutation(api.mealPlans.undoMealChange, {
      mealPlanId: f.planId,
      expectedUpdatedAt: swapped.undo.updatedAt,
      date: "2026-12-07",
      previousRecipeId: swapped.undo.previousRecipeId,
    }),
  ).toEqual({ status: "restored" });
  const current = await f.plan();
  expect(
    (
      await f.owner.mutation(api.mealPlans.adjustActivePlan, {
        mealPlanId: f.planId,
        expectedUpdatedAt: current.updatedAt,
        planDays: 3,
        startDate: "2026-12-14",
        servings: 5,
        persistForFuture: false,
      })
    ).status,
  ).toBe("adjusted");
  expect((await f.plan()).mealSlots[0]).toMatchObject({
    date: "2026-12-14",
    servingsOverride: 2,
  });
  expect(
    (await f.shop()).items
      .find((i) => i.name === "pasta")
      ?.sources.map((s) => [s.date, s.amount]),
  ).toEqual([
    ["2026-12-14", "200 g"],
    ["2026-12-15", "500 g"],
    ["2026-12-16", "500 g"],
  ]);
});

test("replanning carries overrides by date and undo restores the previous linked list", async () => {
  const f = await setup();
  await f.update("2026-12-07", 2);
  const originalList = await f.shop();
  await f.t.run(async (ctx) => {
    const imageStorageId = await ctx.storage.store(new Blob(["image"]));
    for (let index = 0; index < 6; index++)
      await ctx.db.insert("catalogueMeals", {
        catalogueMealId: `replacement-${index}`,
        version: 1,
        slug: `replacement-${index}`,
        position: index,
        status: "published",
        title: `Replacement ${index}`,
        servings: 4,
        proteinCategory: "meat-free",
        ingredients: [
          {
            id: "rice",
            name: "rice",
            quantity: "400",
            unit: "g",
            shoppingCategory: "pantry",
          },
        ],
        steps: [{ id: "s", text: "Cook." }],
        imageStorageId,
        createdAt: 1,
        publishedAt: 1,
      });
  });
  const current = await f.plan();
  const replacement = await f.owner.mutation(
    api.mealPlans.applyRegenerationProposal,
    { sourcePlanId: f.planId, sourceUpdatedAt: current.updatedAt, variant: 1 },
  );
  expect(replacement.status).toBe("applied");
  if (replacement.status !== "applied") throw new Error("Expected replacement");
  expect((await f.plan()).mealSlots.map((s) => s.servingsOverride)).toEqual([
    2,
    undefined,
    undefined,
  ]);
  expect(
    (await f.shop()).items
      .find((i) => i.name === "rice")
      ?.sources.map((s) => s.amount),
  ).toEqual(["200 g", "400 g", "400 g"]);
  expect(
    (
      await f.owner.mutation(api.mealPlans.undoPlanReplacement, {
        previousMealPlanId: f.planId,
        currentMealPlanId: replacement.mealPlanId,
        currentUpdatedAt: replacement.currentUpdatedAt,
      })
    ).status,
  ).toBe("restored");
  expect((await f.plan()).mealSlots[0]?.servingsOverride).toBe(2);
  expect((await f.shop())._id).toBe(originalList._id);
});

test("legacy plans without a stored default use the same default in Week and Shopping", async () => {
  const f = await setup();
  await f.t.run((ctx) => ctx.db.patch(f.planId, { servings: undefined }));
  await f.update("2026-12-07", 2);
  expect((await f.plan()).servings).toBe(4);
  expect(
    (await f.shop()).items
      .find((i) => i.name === "pasta")
      ?.sources.map((s) => [s.amount, s.requestedServings]),
  ).toEqual([
    ["200 g", 2],
    ["400 g", 4],
    ["400 g", 4],
  ]);
});

test("the reported prawn spaghetti updates Shopping to 600g for six and repairs stale list amounts", async () => {
  const f = await setup();
  const prepared = prepareRecipeContent(prawns as CatalogueMeal);
  await f.t.run((ctx) => ctx.db.patch(f.recipeId, prepared));
  await f.update("2026-12-07", 6);
  const readPrawns = async () =>
    (await f.shop()).items.find((i) => i.name === "raw king prawns")!;
  expect(
    (await readPrawns()).sources.map((s) => [s.amount, s.requestedServings]),
  ).toEqual([
    ["600 g", 6],
    ["400 g", 4],
    ["400 g", 4],
  ]);
  const snapshot = await f.owner.query(api.recipes.getMine, {
    recipeId: f.recipeId,
  });
  expect(snapshot?.servingScaling).toBe("safe");
  const row = await readPrawns();
  await f.owner.mutation(api.shoppingLists.setItemChecked, {
    itemId: row._id,
    checked: true,
  });
  await f.t.run(async (ctx) => {
    await ctx.db.patch(f.recipeId, {
      steps: prepared.steps.map((step) => ({
        ...step,
        ingredientMapping: {
          ...step.ingredientMapping!,
          inputSignature: "old-mapping",
          hasFixedAmounts: true,
          hasUnscalableAmounts: undefined,
          servingAmounts: undefined,
          supportingAmounts: undefined,
        },
      })),
    });
    await ctx.db.patch(row._id, {
      sources: row.sources.map((source) => ({ ...source, amount: "400 g" })),
    });
  });
  await f.owner.mutation(internal.recipes.backfillIngredientMappings, {
    paginationOpts: { numItems: 25, cursor: null },
  });
  expect((await readPrawns()).sources[0].amount).toBe("600 g");
  expect((await readPrawns()).checked).toBe(true);
});
