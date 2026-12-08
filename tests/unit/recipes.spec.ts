import { expect, test } from "@playwright/test";
import {
  prepareRecipeContent,
  prepareCatalogue,
  RecipeValidationError,
} from "../../src/lib/domain/recipes";
import {
  scaleIngredientLine,
  canScaleIngredientQuantity,
} from "../../src/lib/domain/ingredient-scaling";

test("exact ASCII fractions scale consistently with Unicode fractions", () => {
  for (const [quantity, expected] of [
    ["1/2", "1"],
    ["1 1/2", "3"],
    ["3/4", "1.5"],
    ["⅛", "¼"],
  ]) {
    const line = {
      id: "pepper",
      name: "black pepper",
      quantity,
      unit: "tsp",
      shoppingCategory: "pantry" as const,
    };
    expect(canScaleIngredientQuantity(quantity)).toBe(true);
    expect(scaleIngredientLine(line, 4, 8).quantity).toBe(expected);
    expect(line.quantity).toBe(quantity);
  }
  for (const quantity of ["1/0", "1-2", "1 × 400g", "a pinch", "some"])
    expect(canScaleIngredientQuantity(quantity)).toBe(false);
});

const validRecipe = {
  title: "Tomato pasta",
  description: "A useful weeknight dinner.",
  ingredients: [
    {
      id: "ingredient-1",
      name: "chopped tomatoes",
      shoppingCategory: "pantry" as const,
      quantity: "1 × 400g",
      unit: "tin",
      note: "drained",
    },
  ],
  steps: [{ id: "step-1", text: "Simmer until reduced." }],
  servings: 2,
  prepMinutes: 5,
  cookMinutes: 20,
  proteinCategory: "meat-free" as const,
};

test("preserves authored ingredient quantity text while normalising whitespace", () => {
  const prepared = prepareRecipeContent({
    ...validRecipe,
    title: "  Tomato pasta  ",
    ingredients: [
      {
        id: "ingredient-1",
        name: "  chopped tomatoes  ",
        shoppingCategory: "pantry",
        quantity: "  1 × 400g  ",
        unit: "  tin  ",
        note: "  drained  ",
      },
    ],
  });

  expect(prepared.title).toBe("Tomato pasta");
  expect(prepared.ingredients[0]).toEqual({
    id: "ingredient-1",
    name: "chopped tomatoes",
    shoppingCategory: "pantry",
    quantity: "1 × 400g",
    unit: "tin",
    note: "drained",
  });
});

test("rejects duplicate stable ingredient line IDs", () => {
  expect(() =>
    prepareRecipeContent({
      ...validRecipe,
      ingredients: [
        validRecipe.ingredients[0]!,
        { ...validRecipe.ingredients[0]!, name: "tomato purée" },
      ],
    }),
  ).toThrow(RecipeValidationError);
});

test("requires a valid protein category", () => {
  expect(() =>
    prepareRecipeContent({
      ...validRecipe,
      // @ts-expect-error intentional invalid fixture
      proteinCategory: "duck",
    }),
  ).toThrow(
    "Protein category must be chicken, turkey, beef, pork, lamb, fish, meat-free, or other.",
  );
});

test("requires every ingredient to have a shopping category", () => {
  expect(() =>
    prepareRecipeContent({
      ...validRecipe,
      ingredients: [
        {
          ...validRecipe.ingredients[0]!,
          // @ts-expect-error intentional invalid fixture
          shoppingCategory: "produce",
        },
      ],
    }),
  ).toThrow(RecipeValidationError);
});

test("requires ingredient and step note references to resolve", () => {
  expect(() =>
    prepareRecipeContent({
      ...validRecipe,
      ingredients: [
        { ...validRecipe.ingredients[0]!, noteRefs: ["missing-note"] },
      ],
    }),
  ).toThrow(RecipeValidationError);

  expect(
    prepareRecipeContent({
      ...validRecipe,
      notes: [{ id: "note-1", text: "Drain very well." }],
      steps: [{ ...validRecipe.steps[0]!, noteRefs: ["note-1"] }],
    }).steps[0]?.noteRefs,
  ).toEqual(["note-1"]);
});

test("validates authored Cook Mode preheat and timer cues", () => {
  const prepared = prepareRecipeContent({
    ...validRecipe,
    preheat: { appliance: "oven", temperatureC: 200 },
    steps: [
      {
        id: "step-1",
        text: "Bake.",
        timerCues: [{ id: "bake", label: "Bake", durationSeconds: 900 }],
      },
    ],
  });
  expect(prepared.preheat?.temperatureC).toBe(200);
  expect(prepared.steps[0]?.timerCues?.[0]?.durationSeconds).toBe(900);
});

test("rejects timer cue IDs duplicated across recipe steps", () => {
  expect(() =>
    prepareRecipeContent({
      ...validRecipe,
      steps: [
        {
          id: "step-1",
          text: "Simmer.",
          timerCues: [{ id: "cook", label: "Simmer", durationSeconds: 300 }],
        },
        {
          id: "step-2",
          text: "Rest.",
          timerCues: [{ id: "cook", label: "Rest", durationSeconds: 60 }],
        },
      ],
    }),
  ).toThrow("Recipe timer cue IDs must be unique.");
});

test("scales safe numeric quantities but leaves ambiguous authored amounts intact", () => {
  const ingredient = validRecipe.ingredients[0]!;
  expect(
    scaleIngredientLine({ ...ingredient, quantity: "½" }, 2, 4).quantity,
  ).toBe("1");
  expect(
    scaleIngredientLine({ ...ingredient, quantity: "250" }, 4, 2).quantity,
  ).toBe("125");
  expect(
    scaleIngredientLine({ ...ingredient, quantity: "0.01" }, 100, 1).quantity,
  ).toBe("0.0001");
  expect(
    scaleIngredientLine({ ...ingredient, quantity: "1.234" }, 1, 1).quantity,
  ).toBe("1.23");
  expect(scaleIngredientLine(ingredient, 2, 4).quantity).toBe("1 × 400g");
});

test("rejects catalogue meals that share an ID or slug", () => {
  expect(() =>
    prepareCatalogue({
      meals: [
        {
          id: "same-meal",
          version: 1,
          slug: "first-meal",
          position: 0,
          ...validRecipe,
        },
        {
          id: "same-meal",
          version: 1,
          slug: "second-meal",
          position: 1,
          ...validRecipe,
        },
      ],
    }),
  ).toThrow("Catalogue meal IDs must be unique.");

  expect(() =>
    prepareCatalogue({
      meals: [
        {
          id: "meal-1",
          version: 1,
          slug: "same-meal",
          position: 0,
          ...validRecipe,
        },
        {
          id: "meal-2",
          version: 1,
          slug: "same-meal",
          position: 1,
          ...validRecipe,
        },
      ],
    }),
  ).toThrow("Catalogue meal slugs must be unique.");
});

test("rejects duplicate catalogue positions", () => {
  expect(() =>
    prepareCatalogue({
      meals: [
        {
          id: "meal-1",
          version: 1,
          slug: "meal-one",
          position: 0,
          ...validRecipe,
        },
        {
          id: "meal-2",
          version: 1,
          slug: "meal-two",
          position: 0,
          ...validRecipe,
        },
      ],
    }),
  ).toThrow("Catalogue meal positions must be unique.");
});

test("accepts turkey as a distinct protein category without changing recipe content", () => {
  const turkey = { ...validRecipe, proteinCategory: "turkey" as const };
  expect(prepareRecipeContent(turkey).proteinCategory).toBe("turkey");
});
