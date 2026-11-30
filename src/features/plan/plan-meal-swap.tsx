"use client";

import { PlanIngredientTags } from "./plan-ingredients";
import {
  matchingPlanIngredients,
  mealPlanningKey,
  planIngredientKey,
  plannedMealKeys,
  retainedPlanIngredientKeys,
  sharedPlanIngredientCount,
} from "@/lib/domain/ingredient-helpers";
import {
  usePlanIngredients,
  useIngredientReusePlan,
} from "./plan-ingredient-reuse";
import { useAllergies } from "@/features/allergies/allergy-context";
import { allergyWarningText } from "@/features/allergies/allergy-warning";
import { ALLERGY_REMINDER, isAllergyEligible } from "@/lib/domain/allergies";
import { formatRecipeHeading } from "@/lib/domain/recipe-headings";
import {
  ArrowRight,
  Check,
  ChevronRight,
  SlidersHorizontal,
  TriangleAlert,
} from "lucide-react";
import Image from "next/image";
import { useId, useState } from "react";

import { toPersonalRecipeMeal } from "@/features/recipes/use-personal-recipe";
import { SearchInput } from "@/components/ui/search-input";
import { Button } from "@/components/ui/button";
import { DrawerBody, DrawerFooter } from "@/components/ui/drawer";
import { useDrawerStack } from "@/components/ui/drawer-stack";
import { DrawerStackHeader } from "@/components/ui/drawer-stack-header";
import { planMealDrawerViews } from "@/features/plan/plan-meal-drawer";
import { usePaginatedQuery } from "convex-helpers/react";
import { api } from "../../../convex/_generated/api";
import { LoadMoreRecipes } from "@/features/recipes/recipe-pagination";
import {
  isQuickFilterActive,
  toggleRecipeQuickFilter,
} from "@/features/recipes/use-recipe-filters";
import {
  formatMealDurationLabel,
  formatProteinCategoryLabel,
} from "@/lib/domain/plan-display";
import type { CatalogueMealSummary } from "@/lib/domain/recipes";
import {
  emptyRecipeFilters,
  type RecipeFilters,
  type RecipeSort,
} from "@/lib/domain/recipe-filtering";
import { cn } from "@/lib/utils/cn";
import {
  newlySharedIngredientKeys,
  reuseIngredientKeys,
} from "@/lib/domain/ingredient-reuse";

const pageSize = 20;

const quickFilterLabels = [
  "All",
  "Under 30 min",
  "Vegetarian",
  "Budget friendly",
] as const;

export function PlanMealSwap({
  date,
  currentMeal,
  isSwapping = false,
  filters = emptyRecipeFilters,
  sort = "recommended",
  onFiltersChange,
  onSwap,
  onOpenPreview,
  onSwapImported,
  onOpenImportedPreview,
  onSourceChange,
  source,
}: {
  date: string;
  currentMeal?: CatalogueMealSummary;
  isSwapping?: boolean;
  filters?: RecipeFilters;
  sort?: RecipeSort;
  onFiltersChange?: (filters: RecipeFilters) => void;
  onSwap: (catalogueMealId: string) => Promise<unknown> | void;
  onOpenPreview: (catalogueMealId: string) => void;
  source?: "Foodedo" | "Your imports";
  onSourceChange?: (source: "Foodedo" | "Your imports") => void;
  onSwapImported?: (recipeId: string) => void;
  onOpenImportedPreview?: (recipeId: string) => void;
}) {
  const { push } = useDrawerStack();
  const planRows = useIngredientReusePlan();
  const ingredientsToUse = usePlanIngredients();
  const sharedKeys = retainedPlanIngredientKeys(planRows, date);
  const excludedPlanningKeys = [
    ...new Set([
      ...plannedMealKeys(planRows),
      ...(currentMeal ? [mealPlanningKey(currentMeal)] : []),
    ]),
  ];
  const usesWhatYouHave =
    !!filters.usesWhatYouHave && ingredientsToUse.length > 0;
  const sharesWithPlan = !!filters.sharesWithPlan && sharedKeys.length > 0;
  const retained = planRows.flatMap((row) =>
    row.kind === "planned" && row.date !== date
      ? [
          {
            key: row.meal.id,
            title: row.meal.title,
            proteinCategory: row.meal.proteinCategory,
            reuseIngredientKeys: reuseIngredientKeys(
              row.meal.reuseIngredients ?? [],
            ),
          },
        ]
      : [],
  );
  const allergies = useAllergies();
  const [localSource, setLocalSource] = useState<"Foodedo" | "Your imports">(
    "Foodedo",
  );
  const scope = onSwapImported ? (source ?? localSource) : "Foodedo";
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const queryArgs = {
    ...(excludedPlanningKeys.length ? { excludedPlanningKeys } : {}),
    under30Minutes: filters.under30Minutes,
    budgetFriendly: filters.budgetFriendly,
    ...(usesWhatYouHave
      ? { ingredientKeys: ingredientsToUse.map(planIngredientKey) }
      : {}),
    ...(sharesWithPlan ? { sharedIngredientKeys: sharedKeys } : {}),
    proteinCategories: [...filters.proteinCategories],
    sort,
    searchQuery,
  };
  const catalogueQuery = usePaginatedQuery(
    api.catalogue.list,
    scope === "Foodedo" ? queryArgs : "skip",
    { initialNumItems: pageSize },
  );
  const importsQuery = usePaginatedQuery(
    api.recipes.listMine,
    scope === "Your imports" && onSwapImported
      ? { ...queryArgs, importsOnly: true }
      : "skip",
    { initialNumItems: pageSize },
  );
  const { status, loadMore } =
    scope === "Foodedo" ? catalogueQuery : importsQuery;
  const results: CatalogueMealSummary[] =
    scope === "Foodedo"
      ? catalogueQuery.results
      : importsQuery.results.map(toPersonalRecipeMeal);
  const candidates = results.filter(
    (meal) => !excludedPlanningKeys.includes(mealPlanningKey(meal)),
  );
  const reuseById = new Map(
    candidates.map((meal) => [
      meal.id,
      newlySharedIngredientKeys(
        {
          key: meal.id,
          reuseIngredientKeys: reuseIngredientKeys(meal.reuseIngredients ?? []),
        },
        retained,
      ),
    ]),
  );
  const fitScore = (meal: CatalogueMealSummary) =>
    !isAllergyEligible(meal, allergies.effectiveIds)
      ? -1
      : (retained.some(
          (other) => other.proteinCategory === meal.proteinCategory,
        )
          ? 0
          : 30) +
        Math.min(reuseById.get(meal.id)?.length ?? 0, 2) * 6;
  const matchingCandidates =
    !sharesWithPlan && sort === "recommended" && retained.length > 0
      ? candidates.toSorted((a, b) => fitScore(b) - fitScore(a))
      : candidates;
  const isLoading = status === "LoadingFirstPage";
  const hasMore = status === "CanLoadMore" || status === "LoadingMore";
  const selectedMeal =
    matchingCandidates.find((meal) => meal.id === selectedId) ?? null;

  function updateSearchQuery(query: string) {
    setSearchQuery(query);
    setSelectedId(null);
  }

  function updateFilters(nextFilters: RecipeFilters) {
    onFiltersChange?.(nextFilters);
    setSelectedId(null);
  }

  return (
    <>
      <DrawerStackHeader
        title={currentMeal ? "Swap this meal" : "Choose a meal"}
        description={
          currentMeal
            ? "Your other meals stay as they are."
            : "Choose a meal for your week."
        }
        closeLabel="Close recipe picker"
      />

      <DrawerBody className="flex min-h-0 flex-1 flex-col gap-0 pb-4">
        {currentMeal ? (
          <div className="flex shrink-0 items-center gap-3 pb-4">
            <div className="relative h-12.5 w-14.5 shrink-0 overflow-hidden rounded-sm bg-mist">
              {currentMeal.imageSrc ? (
                <Image
                  src={currentMeal.imageSrc}
                  alt=""
                  fill
                  sizes="58px"
                  className="object-cover"
                />
              ) : null}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <p className="text-12 font-semibold tracking-label text-cadmium uppercase">
                Replacing
              </p>
              <p className="truncate text-15 font-semibold text-ink">
                {formatRecipeHeading(currentMeal.title)}
              </p>
            </div>
          </div>
        ) : null}

        {onSwapImported ? (
          <div
            className="flex shrink-0 items-center gap-1 pb-3"
            role="group"
            aria-label="Recipe sources"
          >
            {(["Foodedo", "Your imports"] as const).map((label) => (
              <Button
                key={label}
                variant="choice"
                className="shrink-0 px-4.5 whitespace-nowrap"
                aria-pressed={scope === label}
                disabled={isSwapping}
                onClick={() => {
                  setLocalSource(label);
                  onSourceChange?.(label);
                  setSelectedId(null);
                }}
              >
                {label}
              </Button>
            ))}
          </div>
        ) : null}

        <SearchInput
          className="rounded-md"
          value={searchQuery}
          onValueChange={updateSearchQuery}
          placeholder="Search recipes"
          aria-label="Search recipes"
          clearLabel="Clear recipe search"
        />

        <div className="mt-3 mb-1 flex shrink-0 items-center gap-2 py-1">
          <Button
            variant="filter"
            size="filterIcon"
            aria-label="Open filters"
            onClick={() => push(planMealDrawerViews.filters)}
          >
            <SlidersHorizontal
              aria-hidden="true"
              className="size-4.5"
              strokeWidth={2}
            />
          </Button>
          <div className="scrollbar-none -mr-page-inline flex min-w-0 flex-1 gap-2 overflow-x-auto pr-page-inline">
            {ingredientsToUse.length > 0 ? (
              <Button
                variant="filter"
                aria-pressed={usesWhatYouHave}
                onClick={() =>
                  updateFilters({
                    ...filters,
                    usesWhatYouHave: !usesWhatYouHave,
                  })
                }
              >
                Uses what you have
              </Button>
            ) : null}
            {sharesWithPlan ? (
              <Button
                variant="filter"
                aria-pressed
                onClick={() =>
                  updateFilters({ ...filters, sharesWithPlan: false })
                }
              >
                Shares ingredients with your plan
              </Button>
            ) : null}
            {quickFilterLabels.map((label) => {
              const active =
                label === "All"
                  ? !usesWhatYouHave &&
                    !sharesWithPlan &&
                    !filters.under30Minutes &&
                    !filters.budgetFriendly &&
                    filters.proteinCategories.length === 0
                  : isQuickFilterActive(
                      filters,
                      label === "Vegetarian" ? "Meat-free" : label,
                    );
              return (
                <Button
                  key={label}
                  variant="filter"
                  aria-pressed={active}
                  onClick={() => {
                    if (label === "All") {
                      updateFilters(emptyRecipeFilters);
                      return;
                    }
                    updateFilters(
                      toggleRecipeQuickFilter(
                        filters,
                        label === "Vegetarian" ? "Meat-free" : label,
                      ),
                    );
                  }}
                >
                  {label}
                </Button>
              );
            })}
          </div>
        </div>

        {sharesWithPlan || ingredientsToUse.length > 0 ? (
          <p className="pt-2 text-13 text-graphite">
            {sharesWithPlan
              ? "Highest ingredient match first. Cupboard staples don’t count."
              : "Ingredients you have are highlighted below."}
          </p>
        ) : null}
        <div className="flex shrink-0 items-end justify-between pt-3 pb-2">
          <h3 className="font-display text-20 font-semibold tracking-card text-ink">
            {scope === "Your imports"
              ? "Your imported recipes"
              : "Good matches"}
          </h3>
          <p className="text-12 text-graphite">
            {isLoading
              ? "Loading…"
              : `${matchingCandidates.length} ${matchingCandidates.length === 1 ? "recipe" : "recipes"}${hasMore ? " loaded" : ""}`}
          </p>
        </div>

        <ul className="flex shrink-0 flex-col" aria-label="Recipe matches">
          {matchingCandidates.map((meal) => (
            <SwapCandidateRow
              key={meal.id}
              meal={meal}
              sharedCount={
                sharesWithPlan ? sharedPlanIngredientCount(meal, sharedKeys) : 0
              }
              selected={meal.id === selectedId}
              disabled={isSwapping}
              onSelect={() => setSelectedId(meal.id)}
              onOpenPreview={() =>
                scope === "Your imports"
                  ? onOpenImportedPreview?.(meal.id)
                  : onOpenPreview(meal.id)
              }
            />
          ))}
          {isLoading || matchingCandidates.length === 0 ? (
            <li
              className="py-12 text-center text-14 text-graphite"
              role="status"
            >
              {isLoading
                ? "Loading recipes…"
                : hasMore
                  ? "No matches in this batch. Load more to keep looking."
                  : scope === "Your imports" &&
                      !searchQuery &&
                      !filters.under30Minutes &&
                      !filters.budgetFriendly &&
                      filters.proteinCategories.length === 0
                    ? "Your saved imported recipes will appear here."
                    : "No recipes match your search or filters."}
            </li>
          ) : null}
        </ul>
        {!isLoading &&
        matchingCandidates.length === 0 &&
        (usesWhatYouHave || sharesWithPlan) ? (
          <Button
            variant="secondary"
            className="mt-3 w-full"
            onClick={() =>
              updateFilters({
                ...filters,
                usesWhatYouHave: false,
                sharesWithPlan: false,
              })
            }
          >
            Clear ingredient filters
          </Button>
        ) : null}
        <LoadMoreRecipes
          canLoadMore={status === "CanLoadMore" && !isSwapping}
          isLoadingMore={status === "LoadingMore"}
          onLoadMore={() => loadMore(pageSize)}
        />
      </DrawerBody>

      <DrawerFooter>
        <Button
          className="w-full"
          disabled={!selectedMeal || isSwapping || !allergies.ready}
          aria-busy={isSwapping || undefined}
          onClick={() => {
            if (!selectedMeal || isSwapping) return;
            if (scope === "Your imports") onSwapImported?.(selectedMeal.id);
            else void onSwap(selectedMeal.id);
          }}
        >
          <span className="truncate">
            {selectedMeal
              ? `${currentMeal ? "Swap in" : "Add"} ${formatRecipeHeading(selectedMeal.title)}`
              : "Choose a recipe"}
          </span>
          <ArrowRight aria-hidden="true" className="size-4.5 shrink-0" />
        </Button>
        {allergies.effectiveIds.length > 0 ? (
          <p className="mt-2 text-12 text-graphite">{ALLERGY_REMINDER}</p>
        ) : null}
      </DrawerFooter>
    </>
  );
}

function SwapCandidateRow({
  meal,
  selected,
  sharedCount = 0,
  disabled,
  onSelect,
  onOpenPreview,
}: {
  meal: CatalogueMealSummary;
  selected: boolean;
  sharedCount?: number;
  disabled: boolean;
  onSelect: () => void;
  onOpenPreview: () => void;
}) {
  const ingredientDescriptionId = useId();
  const hasIngredients =
    matchingPlanIngredients(meal, usePlanIngredients()).length > 0;
  const { effectiveIds } = useAllergies();
  const warning = allergyWarningText(meal, effectiveIds);
  const durationLabel = formatMealDurationLabel(
    meal.prepMinutes,
    meal.cookMinutes,
  );
  const meta = [durationLabel, formatProteinCategoryLabel(meal.proteinCategory)]
    .filter(Boolean)
    .join(" · ");

  return (
    <li className="flex shrink-0 items-center gap-3 border-b border-border py-2.5">
      <button
        type="button"
        aria-label={`View ${formatRecipeHeading(meal.title)}`}
        aria-describedby={
          hasIngredients || sharedCount > 0
            ? ingredientDescriptionId
            : undefined
        }
        disabled={disabled}
        className="flex min-w-0 flex-1 items-center gap-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cadmium disabled:opacity-55"
        onClick={onOpenPreview}
      >
        <div className="relative h-17 w-20.5 shrink-0 overflow-hidden rounded-sm bg-mist">
          {meal.imageSrc ? (
            <Image
              src={meal.imageSrc}
              alt=""
              fill
              sizes="82px"
              className="object-cover"
            />
          ) : null}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-0.75">
          <p className="text-15 font-semibold leading-5 text-ink">
            {formatRecipeHeading(meal.title)}
          </p>
          {warning ? (
            <span className="flex items-start gap-1 text-12 font-semibold text-cadmium">
              <TriangleAlert
                aria-hidden="true"
                className="mt-0.5 size-3 shrink-0"
              />
              {warning}
            </span>
          ) : null}
          {meta ? (
            <span className="flex w-fit items-center gap-1 text-12 text-graphite">
              {meta}
              <ChevronRight
                aria-hidden="true"
                className="size-4 shrink-0"
                strokeWidth={1.8}
              />
            </span>
          ) : (
            <span className="flex w-fit items-center gap-1 text-12 text-graphite">
              View recipe
              <ChevronRight
                aria-hidden="true"
                className="size-4 shrink-0"
                strokeWidth={1.8}
              />
            </span>
          )}
          <span
            id={ingredientDescriptionId}
            className="flex flex-wrap items-center gap-x-1.5"
          >
            <PlanIngredientTags meal={meal} />
            {sharedCount > 0 ? (
              <span className="mt-1 inline-flex rounded-full bg-mist px-2 py-1 text-13 leading-4.75 font-semibold text-graphite">
                Shares {sharedCount}{" "}
                {sharedCount === 1 ? "ingredient" : "ingredients"}
              </span>
            ) : null}
          </span>
        </div>
      </button>

      <button
        type="button"
        aria-pressed={selected}
        aria-label={`Select ${formatRecipeHeading(meal.title)}`}
        disabled={disabled}
        className="flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cadmium disabled:opacity-55"
        onClick={onSelect}
      >
        <span
          className={cn(
            "box-border flex size-6 items-center justify-center rounded-full border border-solid",
            selected
              ? "border-cadmium bg-cadmium text-paper"
              : "border-control-muted bg-transparent",
          )}
          aria-hidden="true"
        >
          {selected ? <Check className="size-3.5" strokeWidth={3} /> : null}
        </span>
      </button>
    </li>
  );
}
