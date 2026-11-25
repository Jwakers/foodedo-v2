// @vitest-environment node
import { expect, test, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import recipes from "../fixtures/ingredient-display-recipes.json";
import type { CatalogueMeal } from "@/lib/domain/recipes";
import { recipeStructuredData } from "@/features/public-recipes/metadata";
import { RecipeDetailContent } from "@/features/recipes/recipe-detail-content";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/features/allergies/allergy-context", () => ({
  useAllergies: () => ({ effectiveIds: [] }),
}));
vi.mock("@/features/recipes/recipe-servings-control", () => ({
  RecipeServingsControl: () => null,
}));

const expected = [
  [
    "2 cloves garlic",
    "½ tsp ground turmeric",
    "¼ tsp ground cinnamon",
    "½ cucumber",
    "2 tomatoes",
  ],
  [
    "3 cloves garlic",
    "1½ tsp ground cumin",
    "½ tsp ground cinnamon",
    "1 x 400 g can chopped tomatoes",
    "2 x 400 g cans chickpeas",
  ],
  [
    "3 cloves garlic",
    "1½ tsp mild chilli powder",
    "1 x 400g tin chopped tomatoes",
    "1 x 400g tin kidney beans",
  ],
];
for (const [index, data] of recipes.entries()) {
  test(`${data.title}: real catalogue amounts render consistently in page HTML and JSON-LD`, () => {
    const meal = data as CatalogueMeal;
    const original = structuredClone(meal);
    const html = renderToStaticMarkup(
      <RecipeDetailContent meal={meal} presentation="page" />,
    );
    const text = html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
    const structured = recipeStructuredData(meal).recipeIngredient;
    for (const line of expected[index]) {
      expect(text).toContain(line);
      expect(structured.some((ingredient) => ingredient.startsWith(line))).toBe(
        true,
      );
    }
    expect(meal).toEqual(original);
  });
}
