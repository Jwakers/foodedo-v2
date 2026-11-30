// @vitest-environment node
import { beforeEach, expect, test, vi } from "vitest";
import { getFunctionName } from "convex/server";
import { renderToStaticMarkup } from "react-dom/server";
import type { CatalogueMealSummary } from "@/lib/domain/recipes";

const query = vi.hoisted(() => vi.fn());
const allergies = vi.hoisted(() => ({
  effectiveIds: [] as string[],
  ready: true,
}));
vi.mock("convex-helpers/react", () => ({ usePaginatedQuery: query }));
vi.mock("@/components/ui/drawer-stack", () => ({
  useDrawerStack: () => ({ push: vi.fn() }),
}));
vi.mock("@/components/ui/drawer-stack-header", () => ({
  DrawerStackHeader: () => null,
}));
vi.mock("@/features/allergies/allergy-context", () => ({
  useAllergies: () => allergies,
}));
import { PlanMealSwap } from "@/features/plan/plan-meal-swap";
import { PlanIngredientReuse } from "@/features/plan/plan-ingredient-reuse";
import { api } from "../../convex/_generated/api";

const meals = Array.from({ length: 20 }, (_, index) => ({
  id: `meal-${index}`,
  title: `Recipe ${index}`,
  proteinCategory: "meat-free",
})) as CatalogueMealSummary[];

test("recommended swaps retain ordering, show named ingredient tags, and omit ambiguous sharing labels", () => {
  const spinach = [
    {
      id: "spinach",
      name: "spinach",
      shoppingCategory: "fruit_and_veg" as const,
      quantity: "100",
      unit: "g",
    },
  ];
  const candidates = [
    { ...meals[0]!, title: "Plain meal", proteinCategory: "fish" as const },
    {
      ...meals[1]!,
      title: "Shared match",
      proteinCategory: "fish" as const,
      reuseIngredients: spinach,
    },
  ];
  query.mockReturnValue({
    results: candidates,
    status: "Exhausted",
    loadMore: vi.fn(),
  });
  const show = (sort: "recommended" | "quickest") =>
    renderToStaticMarkup(
      <PlanIngredientReuse
        ingredientsToUse={[
          { name: "spinach", shoppingCategory: "fruit_and_veg" },
        ]}
        rows={[
          {
            kind: "planned",
            date: "2026-11-11",
            durationLabel: null,
            meal: {
              ...meals[2]!,
              title: "Pasta primavera",
              proteinCategory: "chicken",
              reuseIngredients: spinach,
            },
          },
        ]}
      >
        <PlanMealSwap
          date="2026-11-12"
          sort={sort}
          onSwap={vi.fn()}
          onOpenPreview={vi.fn()}
        />
      </PlanIngredientReuse>,
    );
  const recommended = show("recommended");
  expect(recommended.indexOf("Shared match")).toBeLessThan(
    recommended.indexOf("Plain meal"),
  );
  expect(recommended).toContain("Ingredients you said you have");
  expect(recommended).toContain("lucide-leaf");
  expect(recommended).toContain("Spinach");
  expect(recommended).not.toContain("Shares spinach with Pasta primavera");
  const explicit = show("quickest");
  expect(explicit.indexOf("Plain meal")).toBeLessThan(
    explicit.indexOf("Shared match"),
  );
});
const render = (props: Partial<Parameters<typeof PlanMealSwap>[0]> = {}) =>
  renderToStaticMarkup(
    <PlanMealSwap
      date="2026-11-12"
      onSwap={vi.fn()}
      onOpenPreview={vi.fn()}
      {...props}
    />,
  );
beforeEach(() => {
  allergies.effectiveIds = [];
  query.mockReset();
  query.mockReturnValue({
    results: meals,
    status: "CanLoadMore",
    loadMore: vi.fn(),
  });
});

test("picker requests bounded catalogue pages with server-side filtering and sorting", () => {
  const filters = {
    under30Minutes: true,
    budgetFriendly: true,
    proteinCategories: ["fish" as const],
  };
  const html = render({ filters, sort: "quickest", currentMeal: meals[0] });
  expect(query).toHaveBeenCalledWith(
    api.catalogue.list,
    {
      ...filters,
      excludedPlanningKeys: ["catalogue:meal-0"],
      sort: "quickest",
      searchQuery: "",
    },
    { initialNumItems: 20 },
  );
  expect(html).not.toContain('aria-label="Select Recipe 0"');
  expect(html.match(/aria-label="Select Recipe /g)).toHaveLength(19);
  expect(html).toContain("19 recipes loaded");
  expect(html).toContain("Load more");
});

test("first page loading does not claim the catalogue is empty", () => {
  query.mockReturnValue({ results: [], status: "LoadingFirstPage" });
  const html = render();
  expect(html).toContain("Loading recipes…");
  expect(html).not.toContain("No recipes match");
  expect(html).not.toContain("Load more");
});

test("sparse pages allow continued searching until the query is exhausted", () => {
  query.mockReturnValue({ results: [], status: "CanLoadMore" });
  expect(render()).toContain("No matches in this batch");
  expect(render()).toContain("Load more");
  query.mockReturnValue({ results: [], status: "Exhausted" });
  expect(render()).toContain("No recipes match your search or filters.");
  expect(render()).not.toContain("Load more");
});

test("loading another page keeps existing choices and disables the shared control", () => {
  query.mockReturnValue({ results: meals, status: "LoadingMore" });
  const html = render();
  expect(html.match(/aria-label="Select Recipe /g)).toHaveLength(20);
  expect(html).toMatch(
    /<button[^>]*disabled=""[^>]*aria-busy="true"[^>]*>Loading more…/,
  );
  query.mockReturnValue({ results: meals, status: "Exhausted" });
  expect(render()).not.toContain("Load more");
  expect(render()).not.toContain("recipes loaded");
});

test("a reopened imports picker retains its source, applies filters and derives specific allergy warnings", () => {
  allergies.effectiveIds = ["milk"];
  query.mockImplementation((ref, args) => ({
    results:
      args === "skip"
        ? []
        : getFunctionName(ref) === "recipes:listMine"
          ? [
              {
                _id: "import-1",
                title: "Imported creamy potatoes",
                proteinCategory: "meat-free",
                ingredients: [
                  {
                    id: "cream",
                    name: "cream",
                    shoppingCategory: "dairy_and_eggs",
                  },
                ],
                steps: [{ id: "s", text: "Cook." }],
                source: { type: "import", method: "text", importedAt: 1 },
                reviewIssues: [],
              },
            ]
          : meals,
    status: "Exhausted",
    loadMore: vi.fn(),
  }));
  const props = {
    source: "Your imports" as const,
    onSwapImported: vi.fn(),
    filters: {
      under30Minutes: true,
      budgetFriendly: false,
      proteinCategories: [],
    },
  };
  // Each static render is a fresh mount, as happens when the drawer stack drops a pane.
  for (let i = 0; i < 2; i++) {
    const html = render(props);
    expect(html).toContain('aria-label="Select Imported creamy potatoes"');
    expect(html).toContain("Contains milk");
    expect(html).not.toContain("Check ingredients for your allergies");
    expect(html).not.toContain('aria-label="Select Recipe 0"');
  }
  expect(query).toHaveBeenCalledWith(api.catalogue.list, "skip", {
    initialNumItems: 20,
  });
  expect(query).toHaveBeenCalledWith(
    api.recipes.listMine,
    {
      ...props.filters,
      searchQuery: "",
      sort: "recommended",
      importsOnly: true,
    },
    { initialNumItems: 20 },
  );
});

test("guest picker never requests personal imports even when given an imported source", () => {
  const html = render({ source: "Your imports" });
  expect(query).toHaveBeenCalledWith(api.recipes.listMine, "skip", {
    initialNumItems: 20,
  });
  expect(html).not.toContain('aria-label="Recipe sources"');
  expect(html).toContain('aria-label="Select Recipe 0"');
});

test("shared counts appear only with the sharing filter and combine with named pantry matches", () => {
  const spinach = {
    name: "spinach",
    shoppingCategory: "fruit_and_veg" as const,
  };
  const rice = { name: "rice", shoppingCategory: "pantry" as const };
  const oil = { name: "olive oil", shoppingCategory: "pantry" as const };
  const candidate = {
    ...meals[0]!,
    ingredientNames: [spinach, rice, rice, oil],
  };
  query.mockReturnValue({
    results: [candidate],
    status: "Exhausted",
    loadMore: vi.fn(),
  });
  const show = (enabled: boolean) =>
    renderToStaticMarkup(
      <PlanIngredientReuse
        ingredientsToUse={[spinach]}
        rows={[
          {
            kind: "planned",
            date: "2026-11-11",
            durationLabel: null,
            meal: { ...meals[2]!, ingredientNames: [spinach, rice, oil] },
          },
          {
            kind: "planned",
            date: "2026-11-12",
            durationLabel: null,
            meal: {
              ...meals[3]!,
              ingredientNames: [
                { name: "carrot", shoppingCategory: "fruit_and_veg" },
              ],
            },
          },
        ]}
      >
        <PlanMealSwap
          date="2026-11-12"
          filters={{
            under30Minutes: false,
            budgetFriendly: false,
            proteinCategories: [],
            usesWhatYouHave: true,
            sharesWithPlan: enabled,
          }}
          onSwap={vi.fn()}
          onOpenPreview={vi.fn()}
        />
      </PlanIngredientReuse>,
    );
  expect(show(false)).not.toContain("Shares 2 ingredients");
  const enabled = show(true);
  expect(enabled).toContain("Shares 2 ingredients");
  expect(enabled).not.toContain("% match");
  expect(enabled).toContain("Ingredients you said you have");
  const call = query.mock.calls.findLast(
    ([ref, args]) =>
      getFunctionName(ref) === "catalogue:list" && args.sharedIngredientKeys,
  );
  expect(call?.[1]).toMatchObject({
    ingredientKeys: ["spinach\0fruit_and_veg"],
  });
  expect(call?.[1].sharedIngredientKeys).toHaveLength(2);
  query.mockClear();
  expect(show(false)).not.toContain("Shares 2 ingredients");
  expect(query.mock.calls[0]?.[1]).not.toHaveProperty("sharedIngredientKeys");
});

test("manual replacements exclude every planned recipe and retain global percentage order when sharing is active", () => {
  const spinach = {
    name: "spinach",
    shoppingCategory: "fruit_and_veg" as const,
  };
  query.mockReturnValue({
    results: [
      {
        ...meals[4]!,
        title: "High coverage",
        proteinCategory: "meat-free",
        ingredientNames: [spinach],
      },
      {
        ...meals[5]!,
        title: "Lower coverage",
        proteinCategory: "fish",
        ingredientNames: [spinach],
      },
      meals[0]!,
      meals[1]!,
    ],
    status: "Exhausted",
    loadMore: vi.fn(),
  });
  const html = renderToStaticMarkup(
    <PlanIngredientReuse
      rows={[
        {
          kind: "planned",
          date: "2026-11-11",
          durationLabel: null,
          meal: { ...meals[0]!, ingredientNames: [spinach] },
        },
        {
          kind: "planned",
          date: "2026-11-12",
          durationLabel: null,
          meal: meals[1]!,
        },
      ]}
    >
      <PlanMealSwap
        date="2026-11-12"
        currentMeal={meals[1]}
        filters={{
          under30Minutes: false,
          budgetFriendly: false,
          proteinCategories: [],
          sharesWithPlan: true,
        }}
        onSwap={vi.fn()}
        onOpenPreview={vi.fn()}
      />
    </PlanIngredientReuse>,
  );
  expect(html).not.toContain('aria-label="Select Recipe 0"');
  expect(html).not.toContain('aria-label="Select Recipe 1"');
  expect(html.indexOf("High coverage")).toBeLessThan(
    html.indexOf("Lower coverage"),
  );
  expect(html).toContain("Highest ingredient match first");
  expect(query.mock.calls[0]?.[1].excludedPlanningKeys).toEqual([
    "catalogue:meal-0",
    "catalogue:meal-1",
  ]);
});
