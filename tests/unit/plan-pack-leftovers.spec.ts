import { expect, test } from "@playwright/test";
import { planPackLeftovers } from "../../src/lib/domain/plan-pack-leftovers";
import type {
  CatalogueMeal,
  RecipeIngredientLine,
} from "../../src/lib/domain/recipes";

function line(
  name: string,
  quantity: string,
  unit = "g",
  note?: string,
): RecipeIngredientLine {
  return {
    id: name,
    name,
    shoppingCategory: "meat_and_fish",
    quantity,
    unit,
    note,
  };
}

function recipe(...ingredients: RecipeIngredientLine[]): {
  meal: CatalogueMeal;
} {
  return {
    meal: {
      id: "recipe",
      title: "Dinner",
      position: 0,
      version: 1,
      slug: "dinner",
      ingredients,
      steps: [],
      servings: 4,
      proteinCategory: "beef",
      servingScaling: "safe",
    },
  };
}

test("uses serving-scaled totals across meals and reports several proteins", () => {
  expect(
    planPackLeftovers([
      recipe(
        line("beef mince", "500"),
        line("chicken breast fillets", "0.5", "kg"),
        line("turkey mince", "400"),
      ),
      {
        ...recipe(line("minced beef", "500"), line("pork mince", "500")),
        requestedServings: 2,
      },
    ]),
  ).toEqual([
    {
      name: "Beef mince",
      packGrams: 500,
      requiredGrams: 750,
      spareGrams: 250,
      packs: 2,
    },
    {
      name: "Chicken breast",
      packGrams: 650,
      requiredGrams: 500,
      spareGrams: 150,
      packs: 1,
    },
    {
      name: "Turkey mince",
      packGrams: 500,
      requiredGrams: 400,
      spareGrams: 100,
      packs: 1,
    },
    {
      name: "Pork mince",
      packGrams: 500,
      requiredGrams: 250,
      spareGrams: 250,
      packs: 1,
    },
  ]);
});

test("combines chicken thigh fillets across two dinners before checking spare packs", () => {
  const karahi = recipe(line("chicken thigh fillets", "700"));
  const stew = recipe(line("chicken thigh fillets", "500"));

  expect(planPackLeftovers([karahi])).toEqual([
    {
      name: "Chicken thigh fillets",
      packGrams: 600,
      requiredGrams: 700,
      packs: 2,
      spareGrams: 500,
    },
  ]);
  expect(planPackLeftovers([karahi, stew])).toEqual([]);
});

test("distinguishes bone-in and boneless thighs", () => {
  expect(
    planPackLeftovers([
      recipe(
        line("chicken thighs", "400", "g", "boneless"),
        line("bone-in chicken thighs", "800"),
      ),
    ]),
  ).toEqual([
    {
      name: "Chicken thigh fillets",
      packGrams: 600,
      requiredGrams: 400,
      spareGrams: 200,
      packs: 1,
    },
    {
      name: "Bone-in chicken thighs",
      packGrams: 1000,
      requiredGrams: 800,
      spareGrams: 200,
      packs: 1,
    },
  ]);
});

test("skips exact packs, already-owned proteins and uncertain forms or quantities", () => {
  expect(
    planPackLeftovers(
      [
        recipe(
          line("beef mince", "500"),
          line("chicken breasts", "500"),
          line("turkey mince", "400"),
          line("chicken thigh fillets", "450"),
        ),
        recipe(
          line("turkey mince", "200–250"),
          line("chicken thighs", "1", "pack"),
          line("pork mince", "300", "g", "cooked"),
        ),
      ],
      [{ name: "chicken breast fillet", shoppingCategory: "meat_and_fish" }],
    ),
  ).toEqual([]);
});

test("serving edits recalculate fractional gram totals before rounding the pack estimate", () => {
  const meal = recipe(line("beef mince", "750"));
  expect(planPackLeftovers([{ ...meal, requestedServings: 5 }])).toEqual([]);
  expect(
    planPackLeftovers([{ ...meal, requestedServings: 6 }])[0],
  ).toMatchObject({ requiredGrams: 1125, spareGrams: 375, packs: 3 });
  expect(planPackLeftovers([{ ...meal, requestedServings: 7 }])).toEqual([]);
});

for (const [required, shown] of [
  [424, true],
  [425, true],
  [426, false],
  [938, false],
  [1274, true],
  [1275, true],
  [1276, false],
  [1300, false],
] as const) {
  test(`flags ${required}g only when spare is at least 15% of all purchased packs`, () => {
    const result = planPackLeftovers([
      recipe(line("beef mince", String(required))),
    ]);
    expect(result.length).toBe(shown ? 1 : 0);
    if (shown) expect(result[0].requiredGrams).toBe(required);
  });
}

test("evaluates the surplus after combining all uses of the same protein", () => {
  expect(
    planPackLeftovers([
      recipe(line("beef mince", "400")),
      recipe(line("minced beef", "538")),
    ]),
  ).toEqual([]);
  expect(
    planPackLeftovers([
      recipe(line("beef mince", "400")),
      recipe(line("minced beef", "450")),
    ])[0],
  ).toMatchObject({ requiredGrams: 850, spareGrams: 150, packs: 2 });
});
