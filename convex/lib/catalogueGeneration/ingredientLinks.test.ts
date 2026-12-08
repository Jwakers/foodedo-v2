// @vitest-environment node
import { expect, test } from "vitest";
import { authoredIngredientRecipe } from "../../../tests/fixtures/authored-ingredient-recipe";
import {
  authorIngredientLinks,
  acceptIngredientLinks,
} from "./ingredientLinks";
import type { GenerationClient } from "./models";

const output = {
  steps: authoredIngredientRecipe.steps.map((step) => ({
    id: step.id,
    ingredientUses: step.ingredientUses!,
  })),
};
const original = {
  ...authoredIngredientRecipe,
  steps: authoredIngredientRecipe.steps.map((step) => {
    const result = { ...step };
    delete result.ingredientUses;
    return result;
  }),
};
function client(responses: unknown[], roles: string[]): GenerationClient {
  return {
    text: async (role, schema) => {
      roles.push(role);
      if (!responses.length) throw new Error("Unexpected model call");
      return schema.parse(responses.shift());
    },
    image: async () => {
      throw new Error("No images in link backfill");
    },
  };
}

test("metadata-only authoring keeps every original field and independently reviews links", async () => {
  const roles: string[] = [];
  const model = client([output, { findings: [] }], roles);
  const text = model.text;
  const inputs: unknown[] = [];
  model.text = async (role, schema, system, input) => {
    inputs.push(input);
    return text(role, schema, system, input);
  };
  const linked = await authorIngredientLinks(
    model,
    acceptIngredientLinks(original, output),
  );
  for (const input of inputs) {
    const source = (input as { recipe: typeof original }).recipe;
    expect(
      source.steps.every(
        (step) =>
          step.ingredientMapping === undefined &&
          step.ingredientUses === undefined,
      ),
    ).toBe(true);
  }
  expect(roles).toEqual([
    "ingredient_link_authoring",
    "ingredient_link_review",
  ]);
  expect(
    linked.steps.map((step) => {
      const result = { ...step };
      delete result.ingredientMapping;
      delete result.ingredientUses;
      return result;
    }),
  ).toEqual(original.steps);
  expect(linked.ingredients).toEqual(original.ingredients);
  expect(
    linked.steps[0].ingredientMapping?.references[0].ingredientIds,
  ).toEqual(["pickle-sugar"]);
});

test("structural repair is bounded and cannot drop or invent steps", async () => {
  expect(() =>
    acceptIngredientLinks(original, { steps: output.steps.slice(1) }),
  ).toThrow();
  expect(() =>
    acceptIngredientLinks(original, {
      steps: [output.steps[0], output.steps[0], output.steps[2]],
    }),
  ).toThrow();
  const invalid = {
    steps: output.steps.map((step, index) =>
      index
        ? step
        : {
            ...step,
            ingredientUses: [
              { ...step.ingredientUses[0], quote: "absent phrase" },
            ],
          },
    ),
  };
  expect(() => acceptIngredientLinks(original, invalid)).toThrow(
    `Step ${original.steps[0].id}: Authored ingredient quote occurrence was not found`,
  );
  const roles: string[] = [];
  await authorIngredientLinks(
    client([invalid, output, { findings: [] }], roles),
    original,
  );
  expect(roles).toEqual([
    "ingredient_link_authoring",
    "ingredient_link_repair",
    "ingredient_link_review",
  ]);
});

test("semantic review blocks acceptance after one failed repair", async () => {
  const roles: string[] = [];
  const blocked = {
    findings: [
      {
        area: "ingredient_uses",
        message: "Wrong component-specific sugar line.",
        blocking: true,
      },
    ],
  };
  await expect(
    authorIngredientLinks(
      client([output, blocked, output, blocked], roles),
      original,
    ),
  ).rejects.toThrow("failed independent review");
  expect(roles).toHaveLength(4);
});
