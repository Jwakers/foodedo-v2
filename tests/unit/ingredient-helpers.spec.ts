import { expect, test } from "@playwright/test";
import {
  ingredientKeysForMeal,
  matchingPlanIngredients,
  matchesIngredientKeys,
  planIngredientKey,
  prepareIngredientsToUse,
  recipeIngredientNames,
  type PlanIngredient,
} from "../../src/lib/domain/ingredient-helpers";
import {
  createGuestDraft,
  readGuestDraft,
  clearGuestPlanMeal,
  shuffleGuestPlan,
  extendGuestPlanByOneDay,
} from "../../src/lib/domain/guest-draft";
import { clearHydratedGuestPlanDraft } from "../../src/features/plan/guest-plan-claim-resume";

const spinach: PlanIngredient = {
  name: "spinach",
  shoppingCategory: "fruit_and_veg",
};
const pepper: PlanIngredient = {
  name: "red pepper",
  shoppingCategory: "fruit_and_veg",
};

test("whole-name aliases match while different forms and categories stay distinct", () => {
  const meal = {
    ingredients: [
      {
        id: "pepper",
        name: "Red bell peppers",
        shoppingCategory: "fruit_and_veg" as const,
      },
      {
        id: "spinach",
        name: "spinach",
        note: "frozen",
        shoppingCategory: "fruit_and_veg" as const,
      },
      { id: "water", name: "water", shoppingCategory: "pantry" as const },
    ],
  };
  expect(matchingPlanIngredients(meal, [pepper, spinach])).toEqual([pepper]);
  expect(
    matchesIngredientKeys(meal, [
      planIngredientKey({ ...pepper, shoppingCategory: "pantry" }),
    ]),
  ).toBe(false);
  expect(recipeIngredientNames(meal.ingredients)).toHaveLength(1);
  expect(matchesIngredientKeys(meal, undefined)).toBe(true);
  expect(matchesIngredientKeys(meal, [])).toBe(false);
});

test("ingredient choices are bounded, normalised and deduplicated without amounts", () => {
  expect(
    prepareIngredientsToUse([pepper, { ...pepper, name: "Red bell peppers" }]),
  ).toEqual([{ ...pepper, name: "red bell pepper" }]);
  expect(() => prepareIngredientsToUse(Array(11).fill(spinach))).toThrow(
    /up to 10/,
  );
  expect(() =>
    prepareIngredientsToUse([{ name: "", shoppingCategory: "pantry" }]),
  ).toThrow();
  expect(() =>
    prepareIngredientsToUse([{ name: "spinach", shoppingCategory: "unknown" }]),
  ).toThrow();
});

test("planning covers selected ingredients, and keeps intentions through guest edits and reload", () => {
  const catalogueMeals = Array.from({ length: 8 }, (_, index) => ({
    catalogueMealId: `meal-${index}`,
    catalogueVersion: 1,
    proteinCategory: "meat-free" as const,
    ingredientKeys:
      index === 0
        ? [planIngredientKey(spinach)]
        : index === 1
          ? [planIngredientKey(pepper)]
          : [],
  }));
  const draft = createGuestDraft({
    planStartDate: "2026-11-30",
    planDays: 3,
    servings: 2,
    now: 1,
    catalogueMeals,
    ingredientsToUse: [spinach, pepper],
  });
  expect(draft.mealChoices.map((meal) => meal.catalogueMealId)).toEqual(
    expect.arrayContaining(["meal-0", "meal-1"]),
  );
  const changed = extendGuestPlanByOneDay(
    shuffleGuestPlan(
      clearGuestPlanMeal(draft, "2026-11-30", 2),
      catalogueMeals,
      3,
    ),
    catalogueMeals,
    4,
  );
  const reloaded = readGuestDraft(JSON.parse(JSON.stringify(changed)), {
    catalogueMeals,
  });
  expect(reloaded?.ingredientsToUse).toEqual(
    prepareIngredientsToUse([spinach, pepper]),
  );
  expect(
    readGuestDraft(
      {
        ...changed,
        ingredientsToUse: [{ name: "", shoppingCategory: "pantry" }],
      },
      { catalogueMeals },
    ),
  ).toBeNull();
  expect(ingredientKeysForMeal({ ingredientNames: [spinach] })).toEqual([
    planIngredientKey(spinach),
  ]);
});

test("a saved plan with the same meals but different ingredient intentions never clears the local draft", async () => {
  const catalogueMeals = [0, 1, 2].map((i) => ({
    catalogueMealId: String(i),
    catalogueVersion: 1,
  }));
  const draft = createGuestDraft({
    planStartDate: "2026-11-30",
    planDays: 3,
    catalogueMeals,
    now: 1,
    ingredientsToUse: [spinach],
  });
  let cleared = false;
  const result = await clearHydratedGuestPlanDraft({
    currentPlan: {
      startDate: draft.planStartDate,
      endDate: "2026-12-02",
      mealSlots: draft.mealChoices,
    },
    readDraft: async () => draft,
    clearDraft: async () => {
      cleared = true;
      return true;
    },
  });
  expect(result).toBe(false);
  expect(cleared).toBe(false);
});

test("shared matches exclude Shopping staples, deduplicate ingredients and ignore the replaced meal", async () => {
  const { retainedPlanIngredientKeys, sharedPlanIngredientCount } =
    await import("../../src/lib/domain/ingredient-helpers");
  const staples: PlanIngredient[] = ["salt", "white pepper", "olive oil"].map(
    (name) => ({ name, shoppingCategory: "pantry" }),
  );
  const rice: PlanIngredient = { name: "rice", shoppingCategory: "pantry" };
  const rows = [
    {
      kind: "planned" as const,
      date: "2026-11-30",
      durationLabel: null,
      meal: {
        id: "retained",
        version: 1,
        slug: "retained",
        position: 0,
        title: "Retained",
        proteinCategory: "meat-free" as const,
        ingredientNames: [spinach, rice, ...staples],
      },
    },
    {
      kind: "planned" as const,
      date: "2026-12-01",
      durationLabel: null,
      meal: {
        id: "replaced",
        version: 1,
        slug: "replaced",
        position: 1,
        title: "Replaced",
        proteinCategory: "meat-free" as const,
        ingredientNames: [pepper],
      },
    },
  ];
  const keys = retainedPlanIngredientKeys(rows, "2026-12-01");
  expect(new Set(keys)).toEqual(
    new Set([spinach, rice].map(planIngredientKey)),
  );
  expect(
    sharedPlanIngredientCount({ ingredientNames: [...staples, pepper] }, keys),
  ).toBe(0);
  expect(
    sharedPlanIngredientCount(
      { ingredientNames: [spinach, spinach, rice, ...staples] },
      keys,
    ),
  ).toBe(2);
  // An explicit intention to use oil still works independently of shared matching.
  expect(
    matchingPlanIngredients({ ingredientNames: staples }, [staples[2]!]),
  ).toEqual([staples[2]]);
});

test("overlap percentage uses distinct eligible recipe ingredients, excluding staples from both sides", async () => {
  const { sharedPlanIngredientMatch } =
    await import("../../src/lib/domain/ingredient-helpers");
  const oil = { name: "olive oil", shoppingCategory: "pantry" as const };
  expect(
    sharedPlanIngredientMatch(
      { ingredientNames: [spinach, spinach, pepper, oil] },
      [planIngredientKey(spinach), planIngredientKey(oil)],
    ),
  ).toEqual({ count: 1, fraction: 0.5 });
  expect(
    sharedPlanIngredientMatch({ ingredientNames: [oil] }, [
      planIngredientKey(oil),
    ]),
  ).toEqual({ count: 0, fraction: 0 });
});

test("unmatched ingredient forms still count in the percentage denominator", async () => {
  const { sharedPlanIngredientMatch } =
    await import("../../src/lib/domain/ingredient-helpers");
  const meal = {
    ingredients: [
      { id: "pepper", ...pepper },
      { id: "spinach", ...spinach, note: "frozen" },
      { id: "oil", name: "olive oil", shoppingCategory: "pantry" as const },
    ],
  };
  expect(
    sharedPlanIngredientMatch(meal, [pepper, spinach].map(planIngredientKey)),
  ).toEqual({ count: 1, fraction: 0.5 });
});

test("chicken breast aliases match plan filters without collapsing other cuts or categories", () => {
  const breast = {
    name: "chicken breast",
    shoppingCategory: "meat_and_fish" as const,
  };
  const key = planIngredientKey(breast);
  for (const name of [
    "chicken breast",
    "chicken breasts",
    "chicken breast fillet",
    "chicken breast fillets",
  ]) {
    expect(
      matchesIngredientKeys(
        {
          ingredients: [
            { id: "chicken", name, shoppingCategory: "meat_and_fish" },
          ],
        },
        [key],
      ),
    ).toBe(true);
  }
  for (const name of [
    "chicken thighs",
    "chicken mince",
    "cooked chicken breast",
    "bone-in chicken breast",
    "skin-on chicken breast",
  ]) {
    expect(
      matchesIngredientKeys(
        {
          ingredients: [
            { id: "chicken", name, shoppingCategory: "meat_and_fish" },
          ],
        },
        [key],
      ),
    ).toBe(false);
  }
  expect(planIngredientKey({ ...breast, shoppingCategory: "other" })).not.toBe(
    key,
  );
});
