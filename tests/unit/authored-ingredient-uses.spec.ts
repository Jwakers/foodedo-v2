import { expect, test } from "@playwright/test";
import { prepareRecipeContent } from "../../src/lib/domain/recipes";
import { recipeServingModel } from "../../src/lib/domain/ingredient-scaling";
import {
  hasCurrentIngredientMappings,
  withStepIngredientMappings,
} from "../../src/lib/domain/step-ingredients";
import {
  authoredIngredientReferences,
  invalidateEditedIngredientUses,
} from "../../src/lib/domain/authored-ingredient-uses";
import { validStepIngredientReferences } from "../../src/lib/domain/step-ingredient-references";
import {
  authoredIngredientRecipe,
  ingredientUse,
} from "../fixtures/authored-ingredient-recipe";

test("exact occurrences include a quote inside a longer ingredient phrase", () => {
  const text =
    "Pat the salmon dry, lay the salmon fillets down, then cook until the salmon flakes.";
  const references = authoredIngredientReferences(
    text,
    [{ ...ingredientUse("salmon", "the salmon"), occurrence: 3 }],
    new Set(["salmon"]),
  );
  expect(references[0].start).toBe(text.lastIndexOf("the salmon"));
});

test("peri-peri lime juice, lettuce and separate yoghurt/mayo mentions have unambiguous links", () => {
  const recipe = prepareRecipeContent({
    ...authoredIngredientRecipe,
    ingredients: [
      {
        id: "ing08",
        name: "limes",
        quantity: "2",
        shoppingCategory: "fruit_and_veg",
      },
      {
        id: "ing10",
        name: "little gem lettuce",
        quantity: "2",
        unit: "hearts",
        shoppingCategory: "fruit_and_veg",
      },
      {
        id: "ing06",
        name: "Greek yoghurt",
        quantity: "100",
        unit: "g",
        shoppingCategory: "dairy_and_eggs",
      },
      {
        id: "ing07",
        name: "mayonnaise",
        quantity: "80",
        unit: "g",
        shoppingCategory: "pantry",
      },
    ],
    steps: [
      {
        id: "step02",
        text: "Mix in 2 tsp lime juice. Shred the lettuce and set aside.",
        ingredientUses: [
          ingredientUse("ing08", "lime juice"),
          ingredientUse("ing10", "lettuce"),
        ],
      },
      {
        id: "step07",
        text: "Spread with a spoonful or two of the yoghurt mayo.",
        ingredientUses: [
          ingredientUse("ing06", "yoghurt"),
          ingredientUse("ing07", "mayo"),
        ],
      },
    ],
  });
  expect(
    recipe.steps.map((step) =>
      step.ingredientMapping?.references.map((ref) => ({
        text: step.text.slice(ref.start, ref.end),
        ids: ref.ingredientIds,
      })),
    ),
  ).toEqual([
    [
      { text: "lime juice", ids: ["ing08"] },
      { text: "lettuce", ids: ["ing10"] },
    ],
    [
      { text: "yoghurt", ids: ["ing06"] },
      { text: "mayo", ids: ["ing07"] },
    ],
  ]);
});

test("authored tray oil survives verb exclusions while process water stays unlinked", () => {
  const recipe = prepareRecipeContent({
    ...authoredIngredientRecipe,
    ingredients: [
      {
        id: "tray-oil",
        name: "sunflower oil",
        quantity: "10",
        unit: "ml",
        note: "for the tray",
        shoppingCategory: "pantry",
      },
      {
        id: "dressing-water",
        name: "warm water",
        quantity: "60",
        unit: "ml",
        note: "for the dressing",
        shoppingCategory: "pantry",
      },
    ],
    steps: [
      {
        id: "tray",
        text: "Lightly oil a large baking tray.",
        ingredientUses: [ingredientUse("tray-oil", "oil")],
      },
      {
        id: "noodles",
        text: "Cover with just-boiled water, then rinse under cold water.",
        ingredientUses: [],
      },
    ],
  });
  expect(
    recipe.steps.map((step) =>
      step.ingredientMapping?.references.map((ref) => ref.ingredientIds),
    ),
  ).toEqual([[["tray-oil"]], []]);
});

test("reported sugar, panko, fish sauce and lime uses retain their exact component IDs", () => {
  const recipe = prepareRecipeContent(authoredIngredientRecipe);
  expect(
    recipe.steps.map((step) =>
      step.ingredientMapping?.references.map((ref) => ref.ingredientIds),
    ),
  ).toEqual([
    [["pickle-sugar"]],
    [["panko"], ["meatball-fish-sauce"], ["meatball-sugar"]],
    [
      ["dressing-fish-sauce"],
      ["limes"],
      ["dressing-sugar"],
      ["dressing-sugar"],
    ],
  ]);
  expect(
    recipe.steps.every((step) => step.ingredientMapping?.origin === "authored"),
  ).toBe(true);
  expect(hasCurrentIngredientMappings(recipe)).toBe(true);
  expect(withStepIngredientMappings(recipe)).toBe(recipe);
  expect(prepareRecipeContent(JSON.parse(JSON.stringify(recipe)))).toEqual(
    recipe,
  );
});

test("serving changes scale prose and preserve authored highlight offsets and quantities", () => {
  const prepared = prepareRecipeContent(authoredIngredientRecipe);
  const model = recipeServingModel(prepared, 8);
  expect(model.canScale).toBe(true);
  expect(model.steps!.map((step) => step.text)).toEqual([
    "Toss with 10 g of the sugar.",
    "Mix the panko, 30 ml fish sauce and 20 g sugar.",
    "Stir 60 ml fish sauce, the lime juice and 40 g sugar until the sugar dissolves.",
  ]);
  for (const step of model.steps!) {
    expect(
      validStepIngredientReferences(
        step.ingredientMapping,
        step.text,
        new Set(model.ingredients.map((line) => line.id)),
      ),
    ).toBe(true);
  }
  expect(
    model.steps![2].ingredientMapping!.references.map((ref) =>
      model.steps![2].text.slice(ref.start, ref.end),
    ),
  ).toEqual(["fish sauce", "lime juice", "sugar", "sugar"]);
  expect(
    model.ingredients.find((line) => line.id === "pickle-sugar")?.quantity,
  ).toBe("10");
  expect(authoredIngredientRecipe.steps[0].text).toBe(
    "Toss with 5 g of the sugar.",
  );
});

test("authored empty lists are authoritative and historical recipes retain the fallback", () => {
  const recipe = {
    ...authoredIngredientRecipe,
    steps: [{ id: "step", text: "Use fish sauce.", ingredientUses: [] }],
  };
  expect(
    prepareRecipeContent(recipe).steps[0].ingredientMapping?.references,
  ).toEqual([]);
  const historical = {
    ...recipe,
    steps: [{ id: "step", text: "Use fish sauce." }],
  };
  expect(
    prepareRecipeContent(historical).steps[0].ingredientMapping?.references[0],
  ).toMatchObject({
    status: "ambiguous",
    ingredientIds: ["meatball-fish-sauce", "dressing-fish-sauce"],
  });
});

test("exact Unicode occurrences are located without substring or fuzzy matching", () => {
  expect(
    authoredIngredientReferences(
      "🍋 Lime juice, lime juice.",
      [ingredientUse("lime", "lime juice")],
      new Set(["lime"]),
    )[0],
  ).toMatchObject({ start: 15, end: 25 });
  expect(() =>
    authoredIngredientReferences(
      "Sugarcoat it.",
      [ingredientUse("sugar", "Sugar")],
      new Set(["sugar"]),
    ),
  ).toThrow();
});

for (const [name, uses] of [
  ["missing ID", [ingredientUse("unknown", "sugar")]],
  ["missing quote", [ingredientUse("pickle-sugar", "salt")]],
  ["missing occurrence", [ingredientUse("pickle-sugar", "sugar", 2)]],
  ["fractional occurrence", [ingredientUse("pickle-sugar", "sugar", 1.5)]],
  [
    "overlap",
    [
      ingredientUse("pickle-sugar", "sugar"),
      ingredientUse("meatball-sugar", "sugar"),
    ],
  ],
  [
    "reference cap",
    Array.from({ length: 33 }, () => ingredientUse("pickle-sugar", "sugar")),
  ],
] as const)
  test(`rejects ${name} instead of silently falling back or truncating`, () => {
    expect(() =>
      prepareRecipeContent({
        ...authoredIngredientRecipe,
        steps: [{ id: "step", text: "Add sugar.", ingredientUses: [...uses] }],
      }),
    ).toThrow();
  });

test("changed authored links invalidate caches and cannot reuse forged derived metadata", () => {
  const recipe = prepareRecipeContent(authoredIngredientRecipe);
  recipe.steps[0].ingredientUses![0].ingredientId = "meatball-sugar";
  expect(hasCurrentIngredientMappings(recipe)).toBe(false);
  expect(
    withStepIngredientMappings(recipe).steps[0].ingredientMapping?.references[0]
      .ingredientIds,
  ).toEqual(["meatball-sugar"]);
  recipe.steps[0].text = "Leave to rest.";
  expect(() => withStepIngredientMappings(recipe)).toThrow();
});

test("manual edits invalidate only affected authored links; cosmetic and amount edits preserve them", () => {
  const previous = prepareRecipeContent(authoredIngredientRecipe);
  const edited = structuredClone(previous);
  edited.steps[0].text = "Leave the pickle to rest.";
  const next = prepareRecipeContent(
    invalidateEditedIngredientUses(previous, edited),
  );
  expect(next.steps[0].ingredientUses).toBeUndefined();
  expect(next.steps[1].ingredientUses).toEqual(
    previous.steps[1].ingredientUses,
  );
  const renamed = structuredClone(previous);
  renamed.ingredients[0].name = "caster sugar";
  expect(
    invalidateEditedIngredientUses(previous, renamed).steps[0].ingredientUses,
  ).toBeUndefined();
  const cosmetic = structuredClone(previous);
  cosmetic.title = "New title";
  cosmetic.ingredients[0].quantity = "7";
  expect(
    invalidateEditedIngredientUses(previous, cosmetic).steps.map(
      (step) => step.ingredientUses,
    ),
  ).toEqual(previous.steps.map((step) => step.ingredientUses));
});

test("adding an ingredient invalidates unchanged authored coverage, including empty lists", () => {
  const previous = prepareRecipeContent({
    ...authoredIngredientRecipe,
    steps: [{ id: "step", text: "Add the salt.", ingredientUses: [] }],
  });
  const edited = structuredClone(previous);
  edited.ingredients.push({
    id: "salt",
    name: "salt",
    quantity: "to taste",
    shoppingCategory: "pantry",
  });
  const updated = prepareRecipeContent(
    invalidateEditedIngredientUses(previous, edited),
  );
  expect(updated.steps[0].ingredientUses).toBeUndefined();
  expect(
    updated.steps[0].ingredientMapping?.references[0].ingredientIds,
  ).toEqual(["salt"]);
});

test("removing an ingredient invalidates empty coverage when a mention becomes unambiguous", () => {
  const previous = prepareRecipeContent({
    title: "Coriander",
    proteinCategory: "meat-free",
    ingredients: [
      {
        id: "fresh",
        name: "fresh coriander",
        shoppingCategory: "fruit_and_veg",
      },
      { id: "ground", name: "ground coriander", shoppingCategory: "pantry" },
    ],
    steps: [{ id: "step", text: "Add coriander.", ingredientUses: [] }],
  });
  const edited = structuredClone(previous);
  edited.ingredients = edited.ingredients.filter(
    (line) => line.id !== "ground",
  );
  const updated = prepareRecipeContent(
    invalidateEditedIngredientUses(previous, edited),
  );
  expect(updated.steps[0].ingredientUses).toBeUndefined();
  expect(
    updated.steps[0].ingredientMapping?.references[0].ingredientIds,
  ).toEqual(["fresh"]);
});
