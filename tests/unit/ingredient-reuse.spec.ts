import { expect, test } from "@playwright/test";
import {
  newlySharedIngredientKeys,
  reusableIngredientLines,
  reuseIngredientKeys,
  sharedPlanIngredients,
  shoppingSourceMealCount,
  shoppingSourceAmounts,
} from "../../src/lib/domain/ingredient-reuse";
import { selectMealPlanCandidates } from "../../src/lib/domain/meal-plan-selection";
import {
  resolveActivePlanWeekRows,
  type GuestPlanMealRow,
  type ActivePlanWeekSlot,
} from "../../src/lib/domain/plan-display";
import type { RecipeIngredientLine } from "../../src/lib/domain/recipes";
import { toGuestCatalogueContract } from "../../src/features/plan/use-guest-plan-draft";
import {
  createGuestDraft,
  swapGuestPlanMeal,
} from "../../src/lib/domain/guest-draft";

function line(
  name: string,
  quantity = "100",
  unit = "g",
): RecipeIngredientLine {
  return { id: name, name, quantity, unit, shoppingCategory: "fruit_and_veg" };
}
function row(
  date: string,
  id: string,
  ingredients: RecipeIngredientLine[],
  extra = {},
): GuestPlanMealRow {
  return {
    kind: "planned",
    date,
    durationLabel: null,
    requestedServings: 2,
    meal: {
      id,
      version: 1,
      slug: id,
      position: 0,
      title: id,
      proteinCategory: "meat-free",
      servings: 4,
      reuseIngredients: ingredients,
      ...extra,
    },
  };
}
const spinach = reuseIngredientKeys([line("spinach")]);

test("uses the same whole-name aliases as Shopping and keeps product forms apart", () => {
  expect(reuseIngredientKeys([line("red peppers")])).toEqual(
    reuseIngredientKeys([line("red bell pepper")]),
  );
  const ingredients = [
    line("spinach"),
    line("frozen spinach"),
    line("dried spinach"),
    { ...line("spinach"), note: "frozen, defrosted" },
    { ...line("spinach"), sourceText: "100g frozen spinach" },
    line("salt"),
    line("olive oil"),
    line("unfamiliar greens"),
  ];
  expect(reusableIngredientLines(ingredients)).toEqual([ingredients[0]]);
  expect(reuseIngredientKeys([line("baby spinach")])).not.toEqual(spinach);
  expect(
    reuseIngredientKeys([{ ...line("spinach"), shoppingCategory: "pantry" }]),
  ).toEqual([]);
});

test("rewards only the second distinct dinner, with deduplication and a bounded score", () => {
  const candidate = { key: "c", reuseIngredientKeys: [...spinach, ...spinach] };
  expect(
    newlySharedIngredientKeys(candidate, [
      { key: "a", reuseIngredientKeys: spinach },
    ]),
  ).toEqual(spinach);
  expect(
    newlySharedIngredientKeys(candidate, [
      { key: "a", reuseIngredientKeys: spinach },
      { key: "a", reuseIngredientKeys: spinach },
    ]),
  ).toEqual(spinach);
  expect(
    newlySharedIngredientKeys(candidate, [
      { key: "a", reuseIngredientKeys: spinach },
      { key: "b", reuseIngredientKeys: spinach },
    ]),
  ).toEqual([]);
  expect(newlySharedIngredientKeys(candidate, [candidate])).toEqual([]);
});

test("reuse wins equal choices, while protein variety and favourites stay stronger", () => {
  const retained = [
    {
      key: "retained",
      proteinCategory: "chicken" as const,
      isSaved: false,
      reuseIngredientKeys: spinach,
    },
  ];
  const select = (pool: Parameters<typeof selectMealPlanCandidates>[0]) =>
    selectMealPlanCandidates(pool, {
      numberOfMeals: 1,
      variationKey: "reuse",
      prioritiseSavedRecipes: true,
      retainedCandidates: retained,
    })[0]!;
  const shared = {
    key: "shared",
    proteinCategory: "chicken" as const,
    isSaved: false,
    reuseIngredientKeys: spinach,
  };
  expect(
    select([shared, { ...shared, key: "plain", reuseIngredientKeys: [] }])
      .candidateKey,
  ).toBe("shared");
  expect(
    select([
      shared,
      {
        ...shared,
        key: "varied",
        proteinCategory: "fish",
        reuseIngredientKeys: [],
      },
    ]).candidateKey,
  ).toBe("varied");
  expect(
    select([
      shared,
      { ...shared, key: "saved", isSaved: true, reuseIngredientKeys: [] },
    ]).candidateKey,
  ).toBe("saved");
  const keys = ["a", "b", "c", "d"];
  const capped = selectMealPlanCandidates(
    [{ ...shared, reuseIngredientKeys: keys }],
    {
      numberOfMeals: 1,
      variationKey: "cap",
      prioritiseSavedRecipes: false,
      retainedCandidates: [{ ...retained[0]!, reuseIngredientKeys: keys }],
    },
  )[0]!;
  expect(
    capped.contributions.find(
      (rule) => rule.ruleId === "fresh-ingredient-reuse",
    )?.score,
  ).toBe(12);
});

test("uses the existing serving minimum and source-only policies for explanation totals", () => {
  const rows = [
    row("2026-11-01", "curry", [line("spinach", "150")], {
      minimumServings: 4,
    }),
    row("2026-11-02", "pasta", [line("spinach", "100")]),
  ];
  expect(sharedPlanIngredients(rows)[0]?.displayName).toBe("200 g spinach");
  const sourceOnly = [
    rows[0]!,
    row("2026-11-02", "pasta", [line("spinach", "100")], {
      servingScaling: "source_only",
    }),
  ];
  expect(sharedPlanIngredients(sourceOnly)[0]?.displayName).toBe(
    "250 g spinach",
  );
});

test("a single meal, repeated recipe or duplicate ingredient line does not invent reuse", () => {
  const curry = row("2026-11-01", "curry", [
    line("spinach"),
    { ...line("spinach"), id: "second" },
  ]);
  expect(sharedPlanIngredients([curry])).toEqual([]);
  expect(
    sharedPlanIngredients([curry, { ...curry, date: "2026-11-02" }]),
  ).toEqual([]);
  const shared = sharedPlanIngredients([
    curry,
    row("2026-11-02", "pasta", [line("spinach")]),
  ]);
  expect(shared[0]?.sources).toHaveLength(2);
  expect(shared[0]?.sources[0]?.amounts).toEqual(["100 g spinach"]);
});

test("incompatible and unknown quantities stay readable rather than becoming a false total", () => {
  const shared = sharedPlanIngredients([
    row("2026-11-01", "curry", [line("spinach", "100", "g")]),
    row("2026-11-02", "pasta", [line("spinach", "1", "handful")]),
  ])[0]!;
  expect(shared.displayName).toBe("spinach");
  expect(shared.sources.map((source) => source.amounts)).toEqual([
    ["50 g spinach"],
    ["½ handful spinach"],
  ]);
  const unknown = sharedPlanIngredients([
    row("2026-11-01", "a", [
      { ...line("spinach"), quantity: undefined, unit: undefined },
    ]),
    row("2026-11-02", "b", [line("spinach")]),
  ])[0]!;
  expect(unknown.displayName).toBe("spinach");
  expect(unknown.sources[0]?.amounts).toEqual([]);
  const source = {
    recipeId: "curry",
    recipeTitle: "Curry",
    date: null,
    amount: "50 g",
  };
  expect(
    shoppingSourceAmounts("spinach", [source, { ...source, amount: "" }]),
  ).toEqual(["50 g", "See recipe for other quantity"]);
});

test("Shopping counts plan occurrences, not ingredient lines", () => {
  const source = {
    recipeId: "curry",
    recipeTitle: "Curry",
    date: "2026-11-01",
    amount: "50 g",
  };
  expect(shoppingSourceMealCount([source, source])).toBe(1);
  expect(
    shoppingSourceMealCount([source, { ...source, date: "2026-11-02" }]),
  ).toBe(2);
});

test("guest selection receives exactly the reusable facts provided by catalogue summaries", () => {
  const meal = (
    row("2026-11-01", "curry", [line("spinach")]) as Extract<
      GuestPlanMealRow,
      { kind: "planned" }
    >
  ).meal;
  const contract = toGuestCatalogueContract({
    meals: [meal],
    readableMeals: [meal],
  });
  expect(contract.currentMeals[0]?.reuseIngredientKeys).toEqual(spinach);
});

test("repeated imported snapshots keep recipe identity and saved titles instead of inventing reuse", () => {
  const slot: ActivePlanWeekSlot = {
    recipeId: "import-1",
    date: "2026-11-01",
    status: "planned",
    catalogueMealId: null,
    catalogueVersion: null,
    catalogueMealSlug: null,
    title: "My edited curry",
    description: null,
    imageSrc: null,
    prepMinutes: null,
    cookMinutes: null,
    servings: 4,
    reuseIngredients: [line("spinach")],
  };
  const rows = resolveActivePlanWeekRows({
    startDate: slot.date,
    endDate: "2026-11-02",
    mealsByReference: new Map(),
    servings: 2,
    mealSlots: [slot, { ...slot, date: "2026-11-02" }],
  });
  expect(sharedPlanIngredients(rows)).toEqual([]);
  expect(rows[0]?.kind === "planned" && rows[0].meal.title).toBe(
    "My edited curry",
  );
});

test("a newer catalogue revision cannot supply invented reuse facts for an older retained meal", () => {
  const reference = (id: string) => ({
    catalogueMealId: id,
    catalogueVersion: 1,
    proteinCategory: "meat-free" as const,
  });
  const original = createGuestDraft({
    catalogueMeals: [reference("a"), reference("b"), reference("e")],
    firstCatalogueMealId: "a",
    planDays: 3,
    planStartDate: "2026-11-01",
    now: 1,
  });
  const date = original.mealChoices.find(
    (choice) => choice.catalogueMealId === "b",
  )!.date;
  const current = [
    { ...reference("a"), catalogueVersion: 2, reuseIngredientKeys: spinach },
    reference("b"),
    reference("e"),
    { ...reference("c"), reuseIngredientKeys: spinach },
    reference("d"),
  ];
  const unknown = current.map((meal) =>
    meal.catalogueMealId === "a" ? { ...meal, reuseIngredientKeys: [] } : meal,
  );
  for (let revision = 2; revision < 22; revision++) {
    const draft = { ...original, updatedAt: revision };
    expect(swapGuestPlanMeal(draft, date, current, 100).mealChoices).toEqual(
      swapGuestPlanMeal(draft, date, unknown, 100).mealChoices,
    );
  }
});

test("Alfredo and peri-peri breast fillets share one ingredient and retain scaled source amounts", () => {
  const breast = {
    ...line("chicken breast", "400"),
    shoppingCategory: "meat_and_fish" as const,
  };
  const fillets = {
    ...line("chicken breast fillets", "600"),
    shoppingCategory: "meat_and_fish" as const,
  };
  expect(reuseIngredientKeys([breast])).toEqual(reuseIngredientKeys([fillets]));
  expect(reuseIngredientKeys([breast])).toHaveLength(1);
  const shared = sharedPlanIngredients([
    row(
      "2026-11-01",
      "Chicken Alfredo Pasta",
      reusableIngredientLines([breast]),
    ),
    row(
      "2026-11-02",
      "Peri-Peri Chicken Wraps",
      reusableIngredientLines([fillets]),
    ),
  ]);
  expect(shared).toHaveLength(1);
  expect(shared[0].displayName).toBe("500 g chicken breasts");
  expect(shared[0].sources.map((s) => s.amounts)).toEqual([
    ["200 g chicken breasts"],
    ["300 g chicken breasts"],
  ]);
  expect([breast.name, fillets.name]).toEqual([
    "chicken breast",
    "chicken breast fillets",
  ]);
  for (const name of [
    "chicken thigh",
    "chicken breast mince",
    "cooked chicken breast",
    "frozen chicken breast",
    "skin-on chicken breast",
    "bone-in chicken breast",
  ]) {
    expect(reuseIngredientKeys([{ ...breast, name }])).toEqual([]);
  }
  for (const note of [
    "cooked and shredded",
    "frozen, thawed",
    "bone-in",
    "skin-on",
  ]) {
    expect(reuseIngredientKeys([{ ...breast, note }])).toEqual([]);
  }
});
