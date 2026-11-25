import { expect, test } from "@playwright/test";

import {
  formatIngredientAmount,
  formatIngredientName,
  formatIngredientNote,
  formatImportedMetadataNotice,
  formatPersonalRecipeSourceLabel,
} from "../../src/lib/domain/recipe-display";

test("formats ingredient amount and name for recipe detail rows", () => {
  expect(
    formatIngredientAmount({
      id: "1",
      name: "olive oil",
      shoppingCategory: "pantry",
      quantity: "2",
      unit: "tbsp",
    }),
  ).toBe("2 tbsp");
  expect(
    formatIngredientAmount({
      id: "2",
      name: "salt",
      shoppingCategory: "pantry",
    }),
  ).toBe("—");
  expect(
    formatIngredientName({
      id: "3",
      name: "chicken thighs",
      shoppingCategory: "meat_and_fish",
      note: "skinless",
    }),
  ).toBe("chicken thighs");
  expect(
    formatIngredientNote({
      id: "3",
      name: "chicken thighs",
      shoppingCategory: "meat_and_fish",
      note: "skinless",
    }),
  ).toBe("skinless");
  expect(
    formatIngredientName({
      id: "4",
      name: "olive oil",
      shoppingCategory: "pantry",
    }),
  ).toBe("olive oil");
  expect(
    formatIngredientNote({
      id: "4",
      name: "olive oil",
      shoppingCategory: "pantry",
    }),
  ).toBeUndefined();
});

test("keeps imported ingredient source text out of the amount column", () => {
  expect(
    formatIngredientAmount({
      id: "onion",
      name: "yellow onion",
      note: "peeled and finely diced",
      amountText: "1 medium yellow onion, peeled and finely diced",
      shoppingCategory: "fruit_and_veg",
    }),
  ).toBe("1");
  expect(
    formatIngredientAmount({
      id: "pepper",
      name: "green bell pepper",
      note: "seeded and diced small",
      amountText: "1 medium to large green bell pepper, seeded and diced small",
      shoppingCategory: "fruit_and_veg",
    }),
  ).toBe("1");
  expect(
    formatIngredientAmount({
      id: "garlic",
      name: "garlic",
      note: "finely minced",
      amountText: "3 to 4 cloves garlic, finely minced",
      shoppingCategory: "fruit_and_veg",
    }),
  ).toBe("3 to 4 cloves");
  expect(
    formatIngredientAmount({
      id: "butter",
      name: "unsalted butter",
      amountText: "20g / 1½ tbsp",
      shoppingCategory: "dairy_and_eggs",
    }),
  ).toBe("20g / 1½ tbsp");
});

test("credits a personal recipe from a short source name instead of IMPORTED", () => {
  expect(
    formatPersonalRecipeSourceLabel({
      type: "import",
      method: "url",
      importedAt: 1,
      sourceName: "Serious Eats",
      sourceUrl: "https://www.seriouseats.com/recipe",
    }),
  ).toBe("Serious Eats");
  expect(
    formatPersonalRecipeSourceLabel({
      type: "import",
      method: "url",
      importedAt: 1,
      sourceName: "www.bbc.co.uk",
      sourceUrl: "https://www.bbc.co.uk/food/recipes/pasta",
    }),
  ).toBe("bbc.co.uk");
  expect(
    formatPersonalRecipeSourceLabel({
      type: "import",
      method: "url",
      importedAt: 1,
      sourceUrl: "https://www.nytimes.com/2024/01/01/food/recipe.html",
    }),
  ).toBe("nytimes.com");
  expect(
    formatPersonalRecipeSourceLabel({
      type: "import",
      method: "url",
      importedAt: 1,
      sourceName: "The Extraordinarily Long Recipe Blog Of Endless Words",
    }),
  ).toBe("The Extraordinarily Long Re…");
  expect(
    formatPersonalRecipeSourceLabel({
      type: "import",
      method: "text",
      importedAt: 1,
    }),
  ).toBe("Pasted");
  expect(formatPersonalRecipeSourceLabel({ type: "manual" })).toBe(
    "Your recipe",
  );
});

test("explains inferred import metadata without labelling published values", () => {
  expect(
    formatImportedMetadataNotice({
      type: "import",
      method: "url",
      importedAt: 1,
      metadataProvenance: {
        servings: "estimated",
        prepMinutes: "estimated",
        cookMinutes: "derived",
      },
    }),
  ).toBe(
    "Cook time inferred from the recipe. Servings and prep time estimated from the recipe.",
  );
  expect(
    formatImportedMetadataNotice({
      type: "import",
      method: "url",
      importedAt: 1,
      metadataProvenance: {
        servings: "published",
        prepMinutes: "published",
        cookMinutes: "published",
      },
    }),
  ).toBeUndefined();
});

for (const quantity of [
  "2",
  "10",
  "12",
  "100",
  "1.5",
  "1 1/2",
  "1½",
  "1 ½",
  "3/2",
  "1–2",
  "1 to 12",
  "2-3",
]) {
  test(`pluralises counted ingredients for ${quantity}`, () => {
    expect(
      formatIngredientName({
        id: "tomato",
        name: "tomatoes",
        quantity,
        shoppingCategory: "fruit_and_veg",
      }),
    ).toBe("tomatoes");
  });
}

for (const quantity of ["1", "0.5", "1/2", "½"]) {
  test(`uses singular counted ingredients for ${quantity}`, () => {
    expect(
      formatIngredientName({
        id: "tomato",
        name: "tomatoes",
        quantity,
        shoppingCategory: "fruit_and_veg",
      }),
    ).toBe("tomato");
  });
}

for (const quantity of [undefined, "", "to taste", "a few", "1/0", "1 or 2"]) {
  test(`preserves authored names for ambiguous quantity ${quantity}`, () => {
    expect(
      formatIngredientName({
        id: "tomato",
        name: "tomatoes",
        quantity,
        shoppingCategory: "fruit_and_veg",
      }),
    ).toBe("tomatoes");
  });
}

test("measured ingredients preserve their authored names", () => {
  expect(
    formatIngredientName({
      id: "tomato",
      name: "tomatoes",
      quantity: "1",
      unit: "kg",
      shoppingCategory: "fruit_and_veg",
    }),
  ).toBe("tomatoes");
});

test("renders Unicode fractions and retains garlic clove units", () => {
  for (const [amountText, expected] of [
    ["1/2 clove", "½ clove"],
    ["2 1/2 cloves", "2½ cloves"],
    ["1/8–3/8 clove", "⅛–⅜ clove"],
    ["20g / 1 1/2 tbsp", "20g / 1½ tbsp"],
  ]) {
    expect(
      formatIngredientAmount({
        id: "garlic",
        name: "garlic",
        amountText,
        shoppingCategory: "fruit_and_veg",
      }),
    ).toBe(expected);
  }
});

for (const [quantity, unit, expected] of [
  ["2", "clove", "2 cloves"],
  ["1", "clove", "1 clove"],
  ["2", "head", "2 heads"],
  ["2", "bunch", "2 bunches"],
  ["0.25", "tsp", "¼ tsp"],
  ["0.5", "tsp", "½ tsp"],
  ["0.75", "tbsp", "¾ tbsp"],
  ["1.5", "tsp", "1½ tsp"],
  ["0.5", "", "½"],
  ["½", "tsp", "½ tsp"],
  ["1½", "tsp", "1½ tsp"],
  ["1 1/2", "tsp", "1½ tsp"],
  ["0.5", "g", "0.5 g"],
  ["1", "400 g can", "1 x 400 g can"],
  ["2", "400 g can", "2 x 400 g cans"],
  ["1 x 400g", "tin", "1 x 400g tin"],
]) {
  test(`displays ${quantity} ${unit} as ${expected} without changing ingredient data`, () => {
    const ingredient = {
      id: "display-only",
      name: "garlic",
      shoppingCategory: "pantry" as const,
      quantity,
      unit,
      amountText: `${quantity} ${unit}`.trim(),
    };
    const original = structuredClone(ingredient);
    expect(formatIngredientAmount(ingredient)).toBe(expected);
    expect(ingredient).toEqual(original);
  });
}

test("count-unit wording includes the unchanged ingredient name", () => {
  for (const quantity of ["1", "2"]) {
    const line = {
      id: "garlic",
      name: "garlic",
      quantity,
      unit: "clove",
      shoppingCategory: "fruit_and_veg" as const,
    };
    expect(
      `${formatIngredientAmount(line)} ${formatIngredientName(line)}`,
    ).toBe(`${quantity} ${quantity === "1" ? "clove" : "cloves"} garlic`);
  }
});
