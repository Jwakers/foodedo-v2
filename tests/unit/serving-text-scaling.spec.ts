import { expect, test } from "@playwright/test";
import prawns from "../fixtures/prawn-serving-regression.json";
import {
  prepareRecipeContent,
  type CatalogueMeal,
} from "../../src/lib/domain/recipes";
import {
  enrichStepIngredients,
  withStepIngredientMappings,
} from "../../src/lib/domain/step-ingredients";
import { recipeServingModel } from "../../src/lib/domain/ingredient-scaling";
import { validStepIngredientReferences } from "../../src/lib/domain/step-ingredient-references";

const meal = prawns as CatalogueMeal;
test("the reported prawns recipe scales 400g to 600g, including method and lemon note amounts", () => {
  const prepared = withStepIngredientMappings(meal);
  const scaled = recipeServingModel(prepared, 6);
  expect(scaled.canScale).toBe(true);
  expect(scaled.cookingServings).toBe(6);
  expect(
    scaled.ingredients.find((i) => i.name === "raw king prawns")?.quantity,
  ).toBe("600");
  expect(scaled.steps?.[1].text).toContain("Reserve about 360 ml");
  expect(scaled.steps?.[1].text).toContain("al dente");
  expect(scaled.steps?.[4].text).toContain("3 tablespoons of the lemon juice");
  expect(scaled.steps?.[4].text).toContain(
    "180 ml of the reserved pasta water",
  );
  expect(scaled.notes?.[1].text).toContain("3 tablespoons");
  for (const step of scaled.steps ?? [])
    expect(
      validStepIngredientReferences(
        step.ingredientMapping,
        step.text,
        new Set(meal.ingredients.map((i) => i.id)),
      ),
    ).toBe(true);
  expect(scaled.steps?.[2].text).toContain("28–30 cm");
  expect(scaled.steps?.[3].text).toContain("1–2 minutes");
  expect(scaled.steps?.[3].text).toContain("2 batches");
  expect(
    meal.ingredients.find((i) => i.name === "raw king prawns")?.quantity,
  ).toBe("400");
});

test("uncertain ranges and explicit source-only recipes retain original quantities", () => {
  for (const text of [
    "Add 120–150 ml of water.",
    "Use 2 x 400 g tins of tomatoes.",
    "Add between 1 and 2 tbsp of oil.",
    "Add two to three tablespoons of oil.",
    "Add half–one tablespoon of oil.",
  ]) {
    const recipe = enrichStepIngredients({
      ...meal,
      steps: [{ id: "s", text }],
    });
    expect(recipeServingModel(recipe, 6).canScale).toBe(false);
  }
  const fixed = enrichStepIngredients({
    ...meal,
    servingScaling: "source_only" as const,
  });
  expect(recipeServingModel(fixed, 6).ingredients[1].quantity).toBe("400");
});

test("operational amounts, temperatures and timers remain unchanged; re-preparation regenerates amount metadata", () => {
  const recipe = prepareRecipeContent({
    ...meal,
    steps: [
      {
        id: "s",
        text: "Heat oven to 180°C. Use a 2 litre jug. Add 2 tbsp oil per batch. Cook for 20 minutes. Add 40 g butter.",
      },
    ],
  });
  const model = recipeServingModel(recipe, 6);
  expect(model.steps?.[0].text).toBe(
    "Heat oven to 180°C. Use a 2 litre jug. Add 2 tbsp oil per batch. Cook for 20 minutes. Add 60 g butter.",
  );
  const forged = {
    ...recipe,
    steps: recipe.steps.map((s) => ({
      ...s,
      ingredientMapping: {
        ...s.ingredientMapping!,
        servingAmounts: [{ start: 13, end: 16, quantity: 180 }],
      },
    })),
  };
  expect(prepareRecipeContent(forged).steps).toEqual(recipe.steps);
});

test("an article is scaled as a complete quantity token", () => {
  const recipe = enrichStepIngredients({
    ...meal,
    steps: [{ id: "s", text: "Add an ounce of butter." }],
  });
  expect(recipeServingModel(recipe, 8).steps?.[0].text).toBe(
    "Add 2 ounce of butter.",
  );
});

test("count ranges are not partially scaled when their ingredients are matched", () => {
  for (const text of [
    "Add 2–3 onions.",
    "Add 2 or 3 onions.",
    "Add two to three onions.",
  ]) {
    const recipe = enrichStepIngredients({
      ...meal,
      ingredients: [
        {
          id: "onion",
          name: "onions",
          quantity: "3",
          shoppingCategory: "fruit_and_veg" as const,
        },
      ],
      steps: [{ id: "s", text }],
    });
    const model = recipeServingModel(recipe, 8);
    expect(model.canScale).toBe(false);
    expect(model.steps?.[0].text).toBe(text);
  }
});
