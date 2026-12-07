// @vitest-environment node
import { expect, test, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ActivePlanMealSlot } from "@/lib/domain/plan-display";
vi.mock("embla-carousel-react", () => ({
  default: () => [() => {}, undefined],
}));
import { PlanMealSelector } from "@/features/dashboard/plan-meal-selector";

const meal: ActivePlanMealSlot = {
  recipeId: "private-pasta",
  date: "2026-12-07",
  title: "Pasta",
  description: null,
  imageSrc: null,
  catalogueMealSlug: "pasta",
  prepMinutes: 5,
  cookMinutes: 15,
  status: "planned",
};

test("Home uses a meal override for both recipe and Cook links, including native-compatible routes", () => {
  const html = renderToStaticMarkup(
    <PlanMealSelector
      meals={[{ ...meal, servingsOverride: 2 }]}
      servings={4}
      selectionKey="servings-plan"
    />,
  );
  expect(html).toContain("Serves 2");
  expect(html).toContain(
    "/recipes/view?recipeId=private-pasta&amp;servings=2&amp;planServings=2",
  );
  expect(html).toContain(
    "/recipes/cook?recipeId=private-pasta&amp;servings=2&amp;planServings=2",
  );
  expect(html).not.toContain("servings=4");
});
test("catalogue links and inherited Home meals use the effective requested count", () => {
  const html = renderToStaticMarkup(
    <PlanMealSelector
      meals={[
        {
          ...meal,
          recipeId: undefined,
          catalogueMealId: "pasta",
          catalogueVersion: 1,
          servingsOverride: 2,
        },
      ]}
      servings={4}
      selectionKey="catalogue-servings-plan"
    />,
  );
  expect(html).toContain("/recipes/view?slug=pasta&amp;servings=2");
  expect(html).toContain("/recipes/cook?slug=pasta&amp;servings=2");
  const inherited = renderToStaticMarkup(
    <PlanMealSelector
      meals={[meal]}
      servings={6}
      selectionKey="inherited-servings-plan"
    />,
  );
  expect(inherited).toContain("Serves 6");
  expect(inherited).toContain("servings=6&amp;planServings=6");
});
