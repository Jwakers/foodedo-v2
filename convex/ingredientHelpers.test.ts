import { expect, test } from "vitest";
import { convexTest } from "../tests/convex-test";
import schema from "./schema";
import { api } from "./_generated/api";
import { maximumPlanSlots } from "./lib/activePlan";
import { RECIPE_LIMITS } from "../src/lib/domain/recipes";
import { GUEST_DRAFT_SCHEMA_VERSION } from "../src/lib/domain/guest-draft";
import {
  planIngredientKey,
  type PlanIngredient,
} from "../src/lib/domain/ingredient-helpers";

const modules = import.meta.glob("./**/*.ts");
const spinach: PlanIngredient = {
  name: "spinach",
  shoppingCategory: "fruit_and_veg",
};
const mushrooms: PlanIngredient = {
  name: "mushroom",
  shoppingCategory: "fruit_and_veg",
};
const oil: PlanIngredient = { name: "olive oil", shoppingCategory: "pantry" };

async function setup() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const ownerId = await ctx.db.insert("users", {
      authSubject: "ingredient-owner",
      email: null,
      name: null,
      createdAt: 1,
      updatedAt: 1,
    });
    const strangerId = await ctx.db.insert("users", {
      authSubject: "ingredient-stranger",
      email: null,
      name: null,
      createdAt: 1,
      updatedAt: 1,
    });
    const imageStorageId = await ctx.storage.store(
      new Blob(["image"], { type: "image/webp" }),
    );
    for (let index = 0; index < 35; index++)
      await ctx.db.insert("catalogueMeals", {
        catalogueMealId: `meal-${index}`,
        version: 1,
        slug: `meal-${index}`,
        position: index,
        status: "published",
        title: `Meal ${index}`,
        ingredients:
          index === 0 || index === 2
            ? [
                {
                  id: "spinach",
                  ...spinach,
                  quantity: index === 0 ? "150" : "100",
                  unit: "g",
                },
                { id: "oil", ...oil, quantity: "1", unit: "tbsp" },
              ]
            : index === 1
              ? [{ id: "mushrooms", ...mushrooms, quantity: "200", unit: "g" }]
              : [
                  {
                    id: "rice",
                    name: "rice",
                    shoppingCategory: "pantry",
                    quantity: "100",
                    unit: "g",
                  },
                ],
        steps: [{ id: "cook", text: "Cook." }],
        servings: 2,
        proteinCategory: "meat-free",
        imageStorageId,
        publishedAt: 1,
        createdAt: 1,
      });
    const imported = async (owner: typeof ownerId, title: string) =>
      ctx.db.insert("recipes", {
        ownerId: owner,
        title,
        ingredients: [{ id: "spinach", ...spinach, quantity: "50", unit: "g" }],
        steps: [{ id: "cook", text: "Cook." }],
        proteinCategory: "meat-free",
        source: { type: "import", method: "text", importedAt: 1 },
        savedAt: 1,
        updatedAt: 1,
      });
    await imported(ownerId, "Owner spinach");
    await imported(strangerId, "Private stranger spinach");
    return { ownerId, strangerId };
  });
  const owner = t.withIdentity({ subject: "ingredient-owner" });
  const stranger = t.withIdentity({ subject: "ingredient-stranger" });
  const claim = {
    claimKey: "ingredient-helper-claim",
    schemaVersion: GUEST_DRAFT_SCHEMA_VERSION,
    planStartDate: "2026-11-30",
    servings: 2,
    ingredientsToUse: [spinach, oil],
    mealChoices: [0, 2, 1].map((i, day) => ({
      date: ["2026-11-30", "2026-12-01", "2026-12-02"][day]!,
      catalogueMealId: `meal-${i}`,
      catalogueVersion: 1,
    })),
  };
  return { t, owner, stranger, claim, ...ids };
}

test("planning ingredient filters search beyond the first page, use OR within each filter, and preserve import ownership", async () => {
  const { t, owner } = await setup();
  const paginationOpts = { numItems: 10, cursor: null };
  const normal = await t.query(api.catalogue.list, { paginationOpts });
  expect(
    normal.page.some((meal) =>
      ["meal-0", "meal-1", "meal-2"].includes(meal.id),
    ),
  ).toBe(false);
  const filtered = await t.query(api.catalogue.list, {
    paginationOpts,
    ingredientKeys: [spinach, mushrooms].map(planIngredientKey),
  });
  expect(filtered.page.map((meal) => meal.id).toSorted()).toEqual([
    "meal-0",
    "meal-1",
    "meal-2",
  ]);
  const sharedOnly = await t.query(api.catalogue.list, {
    paginationOpts,
    sharedIngredientKeys: [planIngredientKey(spinach), planIngredientKey(oil)],
  });
  expect(sharedOnly.page.map((meal) => meal.id).toSorted()).toEqual([
    "meal-0",
    "meal-2",
  ]);
  const stapleOnly = await t.query(api.catalogue.list, {
    paginationOpts,
    sharedIngredientKeys: [planIngredientKey(oil)],
  });
  expect(stapleOnly.page).toEqual([]);
  const explicitStaple = await t.query(api.catalogue.list, {
    paginationOpts,
    ingredientKeys: [planIngredientKey(oil)],
  });
  expect(explicitStaple.page).toHaveLength(2);
  const both = await t.query(api.catalogue.list, {
    paginationOpts,
    ingredientKeys: [spinach, mushrooms].map(planIngredientKey),
    sharedIngredientKeys: [planIngredientKey(mushrooms)],
  });
  expect(both.page.map((meal) => meal.id)).toEqual(["meal-1"]);
  const disjoint = await t.query(api.catalogue.list, {
    paginationOpts,
    ingredientKeys: [planIngredientKey(mushrooms)],
    sharedIngredientKeys: [planIngredientKey(spinach)],
  });
  expect(disjoint.page).toEqual([]);
  const clearedSharing = await t.query(api.catalogue.list, {
    paginationOpts,
    ingredientKeys: [planIngredientKey(mushrooms)],
  });
  expect(clearedSharing.page.map((meal) => meal.id)).toEqual(["meal-1"]);

  const imports = await owner.query(api.recipes.listMine, {
    paginationOpts,
    importsOnly: true,
    ingredientKeys: [planIngredientKey(spinach)],
  });
  expect(imports.page.map((meal) => meal.title)).toEqual(["Owner spinach"]);
  expect(filtered.page[0]?.ingredientNames?.length).toBeGreaterThan(0);
  const largerPlan = await t.query(api.catalogue.list, {
    paginationOpts,
    sharedIngredientKeys: Array.from(
      { length: 701 },
      (_, index) => `vegetable-${index}\0fruit_and_veg`,
    ),
  });
  expect(largerPlan.page).toEqual([]);
  await expect(
    t.query(api.catalogue.list, {
      paginationOpts,
      ingredientKeys: Array(
        maximumPlanSlots * RECIPE_LIMITS.ingredientLines + 1,
      ).fill("spinach"),
    }),
  ).rejects.toThrow();
});

test("claim and Shopping retain plan intentions, never pre-check or subtract, and recheck changed totals", async () => {
  const { t, owner, stranger, claim } = await setup();
  const result = await owner.mutation(api.mealPlans.claimGuestDraft, claim);
  expect(result.status).toBe("claimed");
  const plan = (await owner.query(api.mealPlans.getCurrent, {}))!;
  expect(plan.ingredientsToUse).toEqual([spinach, oil]);
  expect(plan.mealSlots[0]?.ingredientNames).toContainEqual(spinach);
  const shopping = await owner.query(api.shoppingLists.getCurrent, {});
  if (shopping.status !== "ready" || !shopping.list)
    throw new Error("Missing shopping list");
  const item = shopping.list.items.find((item) => item.name === "spinach")!;
  expect(item).toMatchObject({
    displayName: "250 g spinach",
    isFromIngredientsToUse: true,
    checked: false,
    deletedAt: null,
    included: true,
  });
  expect(
    shopping.list.items.find((item) => item.name === "olive oil"),
  ).toMatchObject({
    isFromIngredientsToUse: true,
    included: true,
    checked: false,
  });
  expect(
    shopping.list.items.find((item) => item.name === "mushroom"),
  ).toMatchObject({ isFromIngredientsToUse: false });
  await owner.mutation(api.shoppingLists.removeItem, { itemId: item._id });
  await owner.mutation(api.shoppingLists.ensureForCurrentPlan, {});
  let selected = await owner.query(api.shoppingLists.getById, {
    shoppingListId: shopping.list._id,
  });
  expect(
    selected?.items.find((row) => row._id === item._id)?.deletedAt,
  ).not.toBeNull();
  await t.run((ctx) =>
    ctx.db.patch(plan._id, { servings: 3, updatedAt: plan.updatedAt + 1 }),
  );
  await owner.mutation(api.shoppingLists.ensureForCurrentPlan, {});
  selected = await owner.query(api.shoppingLists.getById, {
    shoppingListId: shopping.list._id,
  });
  expect(selected?.items.find((row) => row._id === item._id)).toMatchObject({
    displayName: "375 g spinach",
    checked: false,
    deletedAt: null,
    isFromIngredientsToUse: true,
  });
  await owner.mutation(api.shoppingLists.setItemChecked, {
    itemId: item._id,
    checked: true,
  });
  await t.run((ctx) =>
    ctx.db.patch(plan._id, { servings: 4, updatedAt: plan.updatedAt + 2 }),
  );
  await owner.mutation(api.shoppingLists.ensureForCurrentPlan, {});
  selected = await owner.query(api.shoppingLists.getById, {
    shoppingListId: shopping.list._id,
  });
  expect(selected?.items.find((row) => row._id === item._id)).toMatchObject({
    displayName: "500 g spinach",
    checked: false,
    deletedAt: null,
  });
  await expect(
    stranger.query(api.shoppingLists.getById, {
      shoppingListId: shopping.list._id,
    }),
  ).resolves.toBeNull();
  await expect(
    stranger.mutation(api.shoppingLists.setItemChecked, {
      itemId: item._id,
      checked: true,
    }),
  ).resolves.toEqual({ status: "not_found" });
  await expect(
    t.mutation(api.mealPlans.claimGuestDraft, claim),
  ).rejects.toThrow();
});

test("shared ranking compares percentages globally before pagination, breaks ties by count, and excludes all planned recipes", async () => {
  const { t, owner, claim } = await setup();
  const shared = Array.from({ length: 10 }, (_, i) => ({
    name: `shared vegetable ${i}`,
    shoppingCategory: "fruit_and_veg" as const,
  }));
  const line = (ingredient: PlanIngredient, i: number) => ({
    ...ingredient,
    id: `line-${i}`,
    quantity: "100",
    unit: "g",
  });
  await t.run(async (ctx) => {
    const meals = await ctx.db.query("catalogueMeals").collect();
    for (const meal of meals) {
      const ingredients =
        meal.catalogueMealId === "meal-0"
          ? [
              ...shared.slice(0, 9),
              {
                name: "extra vegetable",
                shoppingCategory: "fruit_and_veg" as const,
              },
              oil,
            ]
          : meal.catalogueMealId === "meal-1"
            ? [
                ...shared,
                ...Array.from({ length: 10 }, (_, i) => ({
                  name: `other vegetable ${i}`,
                  shoppingCategory: "fruit_and_veg" as const,
                })),
              ]
            : meal.catalogueMealId === "meal-2"
              ? [
                  shared[0]!,
                  {
                    name: "extra vegetable",
                    shoppingCategory: "fruit_and_veg" as const,
                  },
                ]
              : [oil];
      await ctx.db.patch(meal._id, { ingredients: ingredients.map(line) });
    }
  });
  const args = {
    sharedIngredientKeys: [...shared, oil].map(planIngredientKey),
    sort: "quickest" as const,
  };
  const first = await t.query(api.catalogue.list, {
    ...args,
    paginationOpts: { numItems: 1, cursor: null },
  });
  expect(first.page.map((meal) => meal.id)).toEqual(["meal-0"]); // 9/10 beats 10/20
  const second = await t.query(api.catalogue.list, {
    ...args,
    paginationOpts: { numItems: 1, cursor: first.continueCursor },
  });
  expect(second.page.map((meal) => meal.id)).toEqual(["meal-1"]); // tied 50%, more matches
  const third = await t.query(api.catalogue.list, {
    ...args,
    paginationOpts: { numItems: 1, cursor: second.continueCursor },
  });
  expect(third.page.map((meal) => meal.id)).toEqual(["meal-2"]);
  expect(third.isDone).toBe(true);
  const pinnedFirst = await t.query(api.catalogue.list, {
    ...args,
    paginationOpts: {
      numItems: 1,
      cursor: null,
      endCursor: first.continueCursor,
    },
  });
  expect(pinnedFirst.page.map((meal) => meal.id)).toEqual(["meal-0"]);
  const excluded = await t.query(api.catalogue.list, {
    ...args,
    excludedPlanningKeys: ["catalogue:meal-0", "catalogue:meal-1"],
    paginationOpts: { numItems: 20, cursor: null },
  });
  expect(excluded.page.map((meal) => meal.id)).toEqual(["meal-2"]);
  const excludedWithoutSharing = await t.query(api.catalogue.list, {
    excludedPlanningKeys: ["catalogue:meal-0", "catalogue:meal-1"],
    paginationOpts: { numItems: 50, cursor: null },
  });
  expect(
    excludedWithoutSharing.page.some((meal) =>
      ["meal-0", "meal-1"].includes(meal.id),
    ),
  ).toBe(false);
  const imports = await owner.query(api.recipes.listMine, {
    importsOnly: true,
    ingredientKeys: [planIngredientKey(spinach)],
    paginationOpts: { numItems: 10, cursor: null },
  });
  const original = imports.page[0]!;
  expect(original.planningKey).toBe(`recipe:${original._id}`);
  const excludedImport = await owner.query(api.recipes.listMine, {
    importsOnly: true,
    excludedPlanningKeys: [original.planningKey!],
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(excludedImport.page).toEqual([]);
  await owner.mutation(api.mealPlans.claimGuestDraft, claim);
  const plan = (await owner.query(api.mealPlans.getCurrent, {}))!;
  await t.run(async (ctx) => {
    const recipe = (await ctx.db.get(original._id))!;
    const { _id, _creationTime, savedAt, ...content } = recipe;
    void _creationTime;
    void savedAt;
    const snapshotId = await ctx.db.insert("recipes", {
      ...content,
      selectionKey: _id,
    });
    await ctx.db.patch(plan.mealSlots[0]!._id, { recipeId: snapshotId });
  });
  const withSnapshot = (await owner.query(api.mealPlans.getCurrent, {}))!;
  expect(withSnapshot.mealSlots[0]?.planningKey).toBe(original.planningKey);
  expect(withSnapshot.mealSlots[0]?.recipeId).not.toBe(original._id);
});

test("on-hand items are rechecked when another meal adds an unquantified requirement", async () => {
  const { t, owner, claim } = await setup();
  await owner.mutation(api.mealPlans.claimGuestDraft, claim);
  const plan = (await owner.query(api.mealPlans.getCurrent, {}))!;
  const unquantified = (name: string) => [
    {
      id: "veg",
      name,
      shoppingCategory: "fruit_and_veg" as const,
      amountText: "a handful",
    },
  ];
  await t.run(async (ctx) => {
    for (const [index, slot] of plan.mealSlots.entries()) {
      await ctx.db.patch(slot.recipeId, {
        ingredients: unquantified(index < 2 ? "spinach" : "mushroom"),
      });
    }
    await ctx.db.patch(plan._id, { updatedAt: plan.updatedAt + 1 });
  });
  await owner.mutation(api.shoppingLists.ensureForCurrentPlan, {});
  const initial = await owner.query(api.shoppingLists.getCurrent, {});
  if (initial.status !== "ready" || !initial.list)
    throw new Error("Missing list");
  const item = initial.list.items.find((row) => row.name === "spinach")!;
  expect(item.sources).toHaveLength(2);
  expect(item.sources.map((source) => source.amount)).toEqual([
    "a handful",
    "a handful",
  ]);
  await owner.mutation(api.shoppingLists.setItemChecked, {
    itemId: item._id,
    checked: true,
  });
  await t.run(async (ctx) => {
    await ctx.db.patch(plan.mealSlots[2]!.recipeId, {
      ingredients: unquantified("spinach"),
    });
    await ctx.db.patch(plan._id, { updatedAt: plan.updatedAt + 2 });
  });
  await owner.mutation(api.shoppingLists.ensureForCurrentPlan, {});
  const updated = await owner.query(api.shoppingLists.getById, {
    shoppingListId: initial.list._id,
  });
  const changed = updated?.items.find((row) => row._id === item._id);
  expect(changed?.sources).toHaveLength(3);
  expect(changed?.checked).toBe(false);
});

test("editing saved-plan ingredients preserves meals, reconciles Shopping, and rejects stale revisions", async () => {
  const { owner, stranger, claim } = await setup();
  await owner.mutation(api.mealPlans.claimGuestDraft, {
    ...claim,
    ingredientsToUse: [spinach],
  });
  let plan = (await owner.query(api.mealPlans.getCurrent, {}))!;
  const meals = plan.mealSlots.map((slot) => slot.recipeId);
  const defaults = await owner.query(api.planningPreferences.getCurrent, {});
  const shopping = await owner.query(api.shoppingLists.getCurrent, {});
  if (shopping.status !== "ready" || !shopping.list)
    throw new Error("Missing list");
  const spinachItem = shopping.list.items.find(
    (item) => item.name === "spinach",
  )!;
  expect(
    shopping.list.items.find((item) => item.name === "olive oil")?.included,
  ).toBe(false);
  await owner.mutation(api.shoppingLists.setItemChecked, {
    itemId: spinachItem._id,
    checked: true,
  });
  const args = {
    mealPlanId: plan._id,
    expectedUpdatedAt: plan.updatedAt,
    planDays: 3,
    startDate: plan.startDate,
    servings: plan.servings!,
    persistForFuture: false,
  };
  expect(
    await owner.mutation(api.mealPlans.adjustActivePlan, {
      ...args,
      ingredientsToUse: [mushrooms, oil],
    }),
  ).toMatchObject({ status: "adjusted" });
  plan = (await owner.query(api.mealPlans.getCurrent, {}))!;
  expect(plan.ingredientsToUse).toEqual([mushrooms, oil]);
  expect(plan.mealSlots.map((slot) => slot.recipeId)).toEqual(meals);
  let items = (await owner.query(api.shoppingLists.getById, {
    shoppingListId: shopping.list._id,
  }))!.items;
  expect(items.find((item) => item.name === "spinach")).toMatchObject({
    isFromIngredientsToUse: false,
    checked: true,
  });
  expect(items.find((item) => item.name === "mushroom")).toMatchObject({
    isFromIngredientsToUse: true,
    checked: false,
  });
  expect(items.find((item) => item.name === "olive oil")).toMatchObject({
    isFromIngredientsToUse: true,
    included: true,
    checked: false,
  });
  expect(await owner.query(api.planningPreferences.getCurrent, {})).toEqual(
    defaults,
  );
  expect(
    await owner.mutation(api.mealPlans.adjustActivePlan, {
      ...args,
      ingredientsToUse: [],
    }),
  ).toEqual({ status: "plan_changed" });
  expect(
    (await owner.query(api.mealPlans.getCurrent, {}))!.ingredientsToUse,
  ).toEqual([mushrooms, oil]);
  expect(
    await stranger.mutation(api.mealPlans.adjustActivePlan, {
      ...args,
      expectedUpdatedAt: plan.updatedAt,
      ingredientsToUse: [],
    }),
  ).toEqual({ status: "no_active_plan" });
  // Older clients omit the new field when changing other settings.
  await owner.mutation(api.mealPlans.adjustActivePlan, {
    ...args,
    expectedUpdatedAt: plan.updatedAt,
    servings: 3,
  });
  plan = (await owner.query(api.mealPlans.getCurrent, {}))!;
  expect(plan.ingredientsToUse).toEqual([mushrooms, oil]);
  await owner.mutation(api.mealPlans.adjustActivePlan, {
    ...args,
    expectedUpdatedAt: plan.updatedAt,
    servings: 3,
    ingredientsToUse: [],
  });
  plan = (await owner.query(api.mealPlans.getCurrent, {}))!;
  expect(plan.ingredientsToUse).toEqual([]);
  expect(plan.mealSlots.map((slot) => slot.recipeId)).toEqual(meals);
  items = (await owner.query(api.shoppingLists.getById, {
    shoppingListId: shopping.list._id,
  }))!.items;
  expect(items.some((item) => item.isFromIngredientsToUse)).toBe(false);
});

test("chicken breast aliases reach catalogue filters, saved plan summaries and Shopping without rewriting recipes", async () => {
  const { t, owner, claim } = await setup();
  const names = ["chicken breast", "chicken breast fillets"];
  await t.run(async (ctx) => {
    for (const [index, mealIndex] of [0, 2].entries()) {
      const meal = await ctx.db
        .query("catalogueMeals")
        .withIndex("by_meal_id_and_version", (q) =>
          q.eq("catalogueMealId", `meal-${mealIndex}`).eq("version", 1),
        )
        .unique();
      if (!meal) throw new Error("Missing meal");
      await ctx.db.patch(meal._id, {
        title:
          index === 0 ? "Chicken Alfredo Pasta" : "Peri-Peri Chicken Wraps",
        ingredients: [
          {
            id: "chicken",
            name: names[index],
            shoppingCategory: "meat_and_fish",
            quantity: index === 0 ? "400" : "600",
            unit: "g",
          },
        ],
        proteinCategory: "chicken",
      });
    }
  });
  const catalogue = await t.query(api.catalogue.getCurrent, {});
  for (const [index, id] of ["meal-0", "meal-2"].entries()) {
    const meal = catalogue?.meals.find((meal) => meal.id === id);
    expect(meal?.ingredientNames).toEqual([
      { name: "chicken breast", shoppingCategory: "meat_and_fish" },
    ]);
    expect(meal?.reuseIngredients?.[0].name).toBe(names[index]);
  }
  const matches = await t.query(api.catalogue.list, {
    paginationOpts: { numItems: 10, cursor: null },
    sharedIngredientKeys: [
      planIngredientKey({
        name: "chicken breast",
        shoppingCategory: "meat_and_fish",
      }),
    ],
  });
  expect(matches.page.map((meal) => meal.id).toSorted()).toEqual([
    "meal-0",
    "meal-2",
  ]);
  expect(
    (await owner.mutation(api.mealPlans.claimGuestDraft, claim)).status,
  ).toBe("claimed");
  const plan = await owner.query(api.mealPlans.getCurrent, {});
  expect(
    plan?.mealSlots.slice(0, 2).map((slot) => slot.reuseIngredients?.[0].name),
  ).toEqual(names);
  const shopping = await owner.query(api.shoppingLists.getCurrent, {});
  if (shopping.status !== "ready" || !shopping.list)
    throw new Error("Missing Shopping");
  const meat = shopping.list.items.filter(
    (item) => item.category === "meat_and_fish",
  );
  expect(meat).toHaveLength(1);
  expect(meat[0].displayName).toBe("1000 g chicken breasts");
  expect(meat[0].sources.map((source) => source.amount)).toEqual([
    "400 g",
    "600 g",
  ]);
  const recipes = await t.run(async (ctx) =>
    Promise.all(
      plan!.mealSlots.slice(0, 2).map((slot) => ctx.db.get(slot.recipeId!)),
    ),
  );
  expect(recipes.map((recipe) => recipe?.ingredients[0].name)).toEqual(names);
});
