// @vitest-environment node
import { expect, test } from "vitest";
import { matchRecipeIngredients } from "./ingredientMatching";
import type { GenerationClient } from "./models";
import type { RecipeContent } from "../../../src/lib/domain/recipes";
const recipe: RecipeContent = {
  title: "Butter beans",
  proteinCategory: "meat-free",
  servings: 2,
  ingredients: [
    {
      id: "potato-butter",
      name: "unsalted butter",
      note: "for potatoes",
      quantity: "20",
      unit: "g",
      shoppingCategory: "dairy_and_eggs",
    },
    {
      id: "sauce-butter",
      name: "unsalted butter",
      note: "for sauce",
      quantity: "30",
      unit: "g",
      shoppingCategory: "dairy_and_eggs",
    },
    {
      id: "soy",
      name: "light soy sauce",
      quantity: "1",
      unit: "tbsp",
      shoppingCategory: "pantry",
    },
    {
      id: "potatoes",
      name: "potatoes",
      quantity: "400",
      unit: "g",
      shoppingCategory: "fruit_and_veg",
    },
  ],
  steps: [
    { id: "one", text: "Add butter for the potatoes to the potatoes." },
    {
      id: "two",
      text: "Whisk cold butter for the sauce. Stir in soy sauce, then taste the soy sauce.",
    },
    { id: "three", text: "Serve with the ginger-lime soy sauce." },
    { id: "four", text: "Turn the potatoes." },
  ],
};
function client(
  output: unknown,
  inspect?: (input: unknown) => void,
): GenerationClient {
  return {
    async text(role, schema, _policy, input) {
      expect(role).toBe("ingredient_matching");
      inspect?.(input);
      return schema.parse(output);
    },
    async image() {
      throw new Error("Unexpected image call");
    },
  };
}
test("purpose qualifiers preserve duplicate component identities and prepared sauce names are omitted", async () => {
  const result = await matchRecipeIngredients(
    client({
      steps: [
        {
          step: 0,
          matches: [
            { ingredient: 0, quote: "butter for the potatoes" },
            { ingredient: 3, quote: "potatoes" },
          ],
        },
        {
          step: 1,
          matches: [
            { ingredient: 1, quote: "cold butter for the sauce" },
            { ingredient: 2, quote: "soy sauce" },
          ],
        },
        { step: 2, matches: [{ ingredient: 2, quote: "soy sauce" }] },
      ],
    }),
    recipe,
  );
  expect(result.content.steps[0].ingredientUses?.[0]).toMatchObject({
    ingredientId: "potato-butter",
    usage: "recipe_total",
  });
  expect(result.content.steps[1].ingredientUses?.[0]).toMatchObject({
    ingredientId: "sauce-butter",
  });
  expect(
    result.content.steps[1].ingredientUses
      ?.filter((u) => u.ingredientId === "soy")
      .map((u) => u.occurrence),
  ).toEqual([1, 2]);
  expect(result.content.steps[2].ingredientUses).toEqual([]);
  expect(result.content.steps[3].ingredientUses).toEqual([
    expect.objectContaining({ ingredientId: "potatoes", quote: "potatoes" }),
  ]);
  expect(result.content.steps.map((s) => s.text)).toEqual(
    recipe.steps.map((s) => s.text),
  );
});
test("invalid, conflicting and overlapping proposals are discarded individually", async () => {
  const result = await matchRecipeIngredients(
    client({
      steps: [
        {
          step: 1,
          matches: [
            { ingredient: 0, quote: "cold butter for the sauce" },
            { ingredient: 1, quote: "cold butter for the sauce" },
            { ingredient: 99, quote: "cold butter" },
            { ingredient: 2, quote: "absent quote" },
            { ingredient: 2, quote: "soy sauce" },
            { ingredient: 2, quote: "sauce" },
          ],
        },
      ],
    }),
    recipe,
  );
  expect(result.content.steps[1].ingredientUses).toEqual([
    expect.objectContaining({
      ingredientId: "soy",
      quote: "soy sauce",
      occurrence: 1,
    }),
    expect.objectContaining({
      ingredientId: "soy",
      quote: "soy sauce",
      occurrence: 2,
    }),
  ]);
  expect(result.findings).toEqual([
    expect.objectContaining({ blocking: false }),
  ]);
});
test("only ingredient context and method text are sent, without existing annotations", async () => {
  await matchRecipeIngredients(
    client(
      { steps: [{ step: 0, matches: [{ ingredient: 3, quote: "potatoes" }] }] },
      (input) => {
        expect(input).toEqual({
          ingredients: expect.any(Array),
          steps: expect.any(Array),
        });
        expect(JSON.stringify(input)).not.toContain("ingredientUses");
        expect(JSON.stringify(input)).not.toContain("ingredientMapping");
        expect(JSON.stringify(input)).not.toContain(recipe.title);
      },
    ),
    recipe,
  );
});
test("provider failure preserves source content with compatibility highlighting and a safe note", async () => {
  const failed: GenerationClient = {
    async text() {
      throw new Error("secret provider response");
    },
    async image() {
      throw new Error("unused");
    },
  };
  const result = await matchRecipeIngredients(failed, recipe);
  expect(result.content.steps.map((s) => s.text)).toEqual(
    recipe.steps.map((s) => s.text),
  );
  expect(result.content.ingredients).toEqual(recipe.ingredients);
  expect(
    result.content.steps[3].ingredientMapping?.references.length,
  ).toBeGreaterThan(0);
  expect(result.content.steps[3]).not.toHaveProperty("ingredientUses");
  expect(result.findings[0]).toMatchObject({ blocking: false });
  expect(JSON.stringify(result)).not.toContain("secret provider response");
});
test("empty extraction uses compatibility highlighting rather than suppressing all references", async () => {
  const result = await matchRecipeIngredients(client({ steps: [] }), recipe);
  expect(result.findings[0].message).toContain("No confident");
  expect(result.content.steps[3]).not.toHaveProperty("ingredientUses");
});
test("omitted steps never reuse a quote across duplicate ingredient lines", async () => {
  const source = {
    ...recipe,
    steps: [
      { id: "a", text: "Melt butter." },
      { id: "b", text: "Melt butter." },
    ],
  };
  const result = await matchRecipeIngredients(
    client({
      steps: [{ step: 0, matches: [{ ingredient: 0, quote: "butter" }] }],
    }),
    source,
  );
  expect(result.content.steps[1].ingredientUses).toEqual([]);
});
