"use client";

import {
  useIngredientReusePlan,
  usePlanIngredients,
} from "./plan-ingredient-reuse";
import {
  matchingPlanIngredients,
  mealPlanningKey,
  matchesSharedIngredientKeys,
  planIngredientLabel,
  plannedMealKeys,
  retainedPlanIngredientKeys,
} from "@/lib/domain/ingredient-helpers";
import { useDrawerStack } from "@/components/ui/drawer-stack";
import { DrawerStackHeader } from "@/components/ui/drawer-stack-header";
import { RecipeFilterPanel } from "@/features/recipes/recipe-filter-panel";
import { planMealDrawerViews } from "@/features/plan/plan-meal-drawer";
import {
  filterRecipes,
  type RecipeFilters,
  type RecipeSort,
} from "@/lib/domain/recipe-filtering";
import type { CatalogueMealSummary } from "@/lib/domain/recipes";

export function PlanMealFilters({
  date,
  meals,
  filters,
  sort,
  onApply,
}: {
  date?: string;
  meals?: ReadonlyArray<CatalogueMealSummary>;
  filters: RecipeFilters;
  sort: RecipeSort;
  onApply: (filters: RecipeFilters, sort: RecipeSort) => void;
}) {
  const ingredients = usePlanIngredients();
  const rows = useIngredientReusePlan();
  const sharedKeys = retainedPlanIngredientKeys(rows, date);
  const excluded = new Set(plannedMealKeys(rows));
  const { pop, push } = useDrawerStack();

  return (
    <>
      <DrawerStackHeader
        title="Filter recipes"
        closeLabel="Close recipe filters"
      />

      <RecipeFilterPanel
        planningIngredients={{
          names: ingredients.map(planIngredientLabel),
          canShare: sharedKeys.length > 0,
        }}
        filters={filters}
        sort={sort}
        onOpenSort={() => push(planMealDrawerViews.sort)}
        getMatchCount={
          meals
            ? (draftFilters) =>
                filterRecipes(
                  meals.filter((meal) => !excluded.has(mealPlanningKey(meal))),
                  draftFilters,
                ).filter(
                  (meal) =>
                    (!draftFilters.usesWhatYouHave ||
                      ingredients.length === 0 ||
                      matchingPlanIngredients(meal, ingredients).length > 0) &&
                    (!draftFilters.sharesWithPlan ||
                      sharedKeys.length === 0 ||
                      matchesSharedIngredientKeys(meal, sharedKeys)),
                ).length
            : undefined
        }
        description="Only choose what would make this meal a better fit."
        onApply={(nextFilters) => {
          onApply(nextFilters, sort);
          pop();
        }}
      />
    </>
  );
}
