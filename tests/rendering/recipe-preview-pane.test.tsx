// @vitest-environment node
import { expect, test, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/ui/drawer-stack-header", () => ({
  DrawerStackHeader: () => <h2>Recipe details</h2>,
}));
import { RecipePreviewPane } from "@/features/recipes/recipe-preview-pane";
import { PlanMealRecipePreview } from "@/features/plan/plan-meal-recipe-preview";
import type { CatalogueMeal } from "@/lib/domain/recipes";
const meal: CatalogueMeal = {
  id: "curry",
  slug: "curry",
  version: 2,
  position: 0,
  title: "Chickpea curry",
  proteinCategory: "meat-free",
  servings: 4,
  ingredients: [
    {
      id: "spinach",
      name: "spinach",
      quantity: "500",
      unit: "g",
      shoppingCategory: "fruit_and_veg",
    },
  ],
  steps: [{ id: "cook", text: "Use the saved recipe ingredients." }],
};

test("inspection previews use plan servings without cooking, editing or replacement actions", () => {
  const html = renderToStaticMarkup(
    <RecipePreviewPane meal={meal} requestedServings={2} householdSnapshot />,
  );
  expect(html).toContain("250 g");
  expect(html).toContain("Use the saved recipe ingredients.");
  expect(html).toContain("From your household week");
  expect(html).not.toContain("Start cooking");
  expect(html).not.toContain("Swap in");
  expect(html).not.toContain("Edit recipe");
});

test("the same preview retains the explicit replacement action in meal planning", () => {
  const html = renderToStaticMarkup(
    <PlanMealRecipePreview
      meal={meal}
      requestedServings={2}
      onSwap={vi.fn()}
    />,
  );
  expect(html).toContain("250 g");
  expect(html).toContain("Swap in Chickpea curry");
  expect(html).not.toContain("Start cooking");
});

test("read-only previews retain authored quantities when scaling is unsafe", () => {
  const html = renderToStaticMarkup(
    <RecipePreviewPane
      meal={{ ...meal, servingScaling: "source_only" }}
      requestedServings={2}
      householdSnapshot
    />,
  );
  expect(html).toContain("500 g");
  expect(html).not.toContain("250 g");
  expect(html).toContain("Quantities are kept as written by the author.");
});
