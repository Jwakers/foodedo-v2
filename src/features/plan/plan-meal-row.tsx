"use client";

import {
  PlanMealServings,
  type MealServingsControlProps,
} from "./plan-meal-servings";
import { matchingPlanIngredients } from "@/lib/domain/ingredient-helpers";
import { usePlanIngredients } from "./plan-ingredient-reuse";
import { PlanIngredientTags } from "./plan-ingredients";
import { useAllergies } from "@/features/allergies/allergy-context";
import { allergyWarningText } from "@/features/allergies/allergy-warning";
import { TriangleAlert } from "lucide-react";
import { formatRecipeHeading } from "@/lib/domain/recipe-headings";
import { minimumServingsNotice } from "@/lib/domain/ingredient-scaling";

import { ChevronRight, Ellipsis, Minus, Plus } from "lucide-react";
import Image from "next/image";
import { useCallback, useId, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DrawerStackHeader } from "@/components/ui/drawer-stack-header";
import {
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerTrigger,
} from "@/components/ui/drawer";
import {
  DrawerStack,
  DrawerStackView,
  useDrawerStack,
} from "@/components/ui/drawer-stack";
import {
  RecipePreviewDrawer,
  type RecipePreviewTarget,
} from "@/features/recipes/recipe-preview-stack";
import { usePersonalRecipe } from "@/features/recipes/use-personal-recipe";
import { PlanMealActions } from "@/features/plan/plan-meal-actions";
import { planMealDrawerViews } from "@/features/plan/plan-meal-drawer";
import { PlanMealFilters } from "@/features/plan/plan-meal-filters";
import { PlanMealRecipePreview } from "@/features/plan/plan-meal-recipe-preview";
import { PlanMealSwap } from "@/features/plan/plan-meal-swap";
import { RecipeSortStackPane } from "@/features/recipes/recipe-sort-stack-pane";
import {
  useCatalogueMeal,
  useCurrentCatalogue,
} from "@/features/recipes/use-catalogue";
import type { GuestPlanMealRow } from "@/lib/domain/plan-display";
import { useRecipeFilters } from "@/features/recipes/use-recipe-filters";
import {
  type RecipeFilters,
  type RecipeSort,
} from "@/lib/domain/recipe-filtering";
export function PlanMealRow({
  row,
  onRemoveMeal,
  onReplaceMeal,
  onReplaceImportedMeal,
  onChooseMeal,
  readOnly = false,
  recipePreview,
  ...servingsControl
}: {
  row: GuestPlanMealRow;
  onRemoveMeal?: (date: string) => Promise<unknown> | void;
  onReplaceMeal?: (
    date: string,
    catalogueMealId: string,
  ) => Promise<unknown> | void;
  onReplaceImportedMeal?: (
    date: string,
    recipeId: string,
  ) => Promise<unknown> | void;
  onChooseMeal?: (date: string) => Promise<unknown> | void;
  readOnly?: boolean;
  recipePreview?: RecipePreviewTarget | null;
} & MealServingsControlProps) {
  if (row.kind === "empty") {
    return (
      <div className="flex min-h-21.5 items-center gap-2.5 border-b border-border py-2.5">
        <div className="flex h-16.5 w-20.5 shrink-0 items-center justify-center rounded-sm bg-leaf-soft text-leaf">
          {readOnly ? (
            <Minus aria-hidden="true" className="size-6" strokeWidth={1.7} />
          ) : (
            <Plus aria-hidden="true" className="size-6" strokeWidth={1.7} />
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="font-display text-16 font-semibold tracking-card text-ink">
            {readOnly ? "Empty slot" : "Add a meal"}
          </p>
          <p className="text-11 text-graphite">
            {readOnly ? "Empty slot" : "Choose a meal whenever you’re ready"}
          </p>
        </div>

        {readOnly || !onReplaceMeal ? null : (
          <PlanMealActionsDrawer
            date={row.date}
            mealTitle="Add a meal"
            onReplaceMeal={onReplaceMeal}
            onReplaceImportedMeal={onReplaceImportedMeal}
            onChooseMeal={onChooseMeal}
            trigger={
              <Button type="button" variant="leaf" size="chip">
                Add meal
              </Button>
            }
          />
        )}
      </div>
    );
  }

  return (
    <PlannedMealRow
      row={row}
      onRemoveMeal={onRemoveMeal}
      onReplaceMeal={onReplaceMeal}
      onReplaceImportedMeal={onReplaceImportedMeal}
      onChooseMeal={onChooseMeal}
      readOnly={readOnly}
      recipePreview={recipePreview}
      {...servingsControl}
    />
  );
}

function PlannedMealRow({
  row,
  onRemoveMeal,
  onReplaceMeal,
  onReplaceImportedMeal,
  onChooseMeal,
  readOnly,
  recipePreview,
  ...servingsControl
}: {
  row: Extract<GuestPlanMealRow, { kind: "planned" }>;
  onRemoveMeal?: (date: string) => Promise<unknown> | void;
  onReplaceMeal?: (
    date: string,
    catalogueMealId: string,
  ) => Promise<unknown> | void;
  onReplaceImportedMeal?: (
    date: string,
    recipeId: string,
  ) => Promise<unknown> | void;
  onChooseMeal?: (date: string) => Promise<unknown> | void;
  readOnly: boolean;
  recipePreview?: RecipePreviewTarget | null;
} & MealServingsControlProps) {
  const ingredientDescriptionId = useId();
  const hasIngredients =
    matchingPlanIngredients(row.meal, usePlanIngredients()).length > 0;
  const { effectiveIds } = useAllergies();
  const allergyLabel = allergyWarningText(row.meal, effectiveIds);
  const servingNotice =
    row.requestedServings === undefined
      ? null
      : minimumServingsNotice(row.meal, row.requestedServings);
  const target =
    recipePreview === undefined
      ? {
          type: "catalogue" as const,
          catalogueMealId: row.meal.id,
          catalogueVersion: row.meal.version,
          requestedServings: row.requestedServings,
        }
      : recipePreview;
  const summary = (
    <>
      <span
        className={`absolute top-2.5 left-0 w-20.5 overflow-hidden rounded-sm bg-mist ${servingsControl.servingsOpen ? "h-16.5" : "bottom-2.5"}`}
      >
        {row.meal.imageSrc ? (
          <Image
            src={row.meal.imageSrc}
            alt=""
            fill
            sizes="82px"
            className="object-cover"
          />
        ) : null}
      </span>

      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="truncate font-display text-18 font-semibold tracking-card text-ink">
          {formatRecipeHeading(row.meal.title)}
        </span>
        {allergyLabel ? (
          <span className="flex items-start gap-1 text-12 font-semibold text-cadmium">
            <TriangleAlert
              aria-hidden="true"
              className="mt-0.5 size-3 shrink-0"
            />
            {allergyLabel}
          </span>
        ) : null}
        {servingNotice ? (
          <span className="text-12 text-graphite">{servingNotice}</span>
        ) : null}
        {row.durationLabel ? (
          <span className="flex items-center gap-1 text-12 text-graphite">
            {row.durationLabel}
            {target ? (
              <ChevronRight
                aria-hidden="true"
                className="size-4 shrink-0"
                strokeWidth={1.8}
              />
            ) : null}
          </span>
        ) : target ? (
          <span className="flex items-center gap-1 text-12 text-graphite">
            View recipe
            <ChevronRight
              aria-hidden="true"
              className="size-4 shrink-0"
              strokeWidth={1.8}
            />
          </span>
        ) : null}
        <PlanIngredientTags id={ingredientDescriptionId} meal={row.meal} />
      </span>
    </>
  );

  return (
    <div className="relative border-b border-border py-2.5">
      <div
        className={`flex items-center gap-2.5 ${servingsControl.servingsOpen ? "min-h-16.5" : "min-h-11"}`}
      >
        {target ? (
          <RecipePreviewDrawer
            target={target}
            trigger={
              <button
                type="button"
                aria-label={`View ${formatRecipeHeading(row.meal.title)} recipe`}
                aria-describedby={
                  hasIngredients ? ingredientDescriptionId : undefined
                }
                className="flex min-h-11 min-w-0 flex-1 items-center pl-23 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cadmium"
              >
                {summary}
              </button>
            }
          />
        ) : (
          <div className="flex min-h-11 min-w-0 flex-1 items-center pl-23">
            {summary}
          </div>
        )}

        {readOnly ? null : (
          <PlanMealActionsDrawer
            date={row.date}
            mealTitle={formatRecipeHeading(row.meal.title)}
            currentMeal={row.meal}
            requestedServings={row.requestedServings}
            onRemoveMeal={onRemoveMeal}
            onReplaceMeal={onReplaceMeal}
            onReplaceImportedMeal={onReplaceImportedMeal}
            onChooseMeal={onChooseMeal}
            trigger={
              <Button
                type="button"
                variant="quiet"
                size="icon"
                aria-label={`Actions for ${formatRecipeHeading(row.meal.title)}`}
              >
                <Ellipsis
                  aria-hidden="true"
                  className="size-4"
                  strokeWidth={2}
                />
              </Button>
            }
          />
        )}
      </div>
      {row.requestedServings !== undefined ? (
        <PlanMealServings
          {...servingsControl}
          date={row.date}
          title={formatRecipeHeading(row.meal.title)}
          requestedServings={row.requestedServings}
          servingsOverride={row.servingsOverride}
          quantityNotice={
            row.meal.servings === undefined
              ? "This recipe has no confirmed yield. Recipe and Shopping quantities stay as written."
              : row.meal.servingScaling === "source_only"
                ? `This recipe keeps its original quantities (${row.meal.servings} servings). It can’t be safely scaled.`
                : servingNotice
          }
          onSetMealServings={
            readOnly ? undefined : servingsControl.onSetMealServings
          }
          servingsDisabled={
            readOnly ||
            servingsControl.servingsDisabled ||
            !servingsControl.onSetMealServings
          }
        />
      ) : null}
    </div>
  );
}

function PlanMealActionsDrawer({
  requestedServings,
  date,
  mealTitle,
  currentMeal,
  onRemoveMeal,
  onReplaceMeal,
  onReplaceImportedMeal,
  onChooseMeal,
  trigger,
}: {
  date: string;
  mealTitle: string;
  currentMeal?: Extract<GuestPlanMealRow, { kind: "planned" }>["meal"];
  requestedServings?: number;
  onRemoveMeal?: (date: string) => Promise<unknown> | void;
  onReplaceMeal?: (
    date: string,
    catalogueMealId: string,
  ) => Promise<unknown> | void;
  onReplaceImportedMeal?: (
    date: string,
    recipeId: string,
  ) => Promise<unknown> | void;
  onChooseMeal?: (date: string) => Promise<unknown> | void;
  trigger: ReactNode;
}) {
  const catalogue = useCurrentCatalogue();
  const [open, setOpen] = useState(false);
  const [stackKey, setStackKey] = useState(0);
  const [isRemoving, setIsRemoving] = useState(false);
  const [isSwapping, setIsSwapping] = useState(false);
  const [isChoosing, setIsChoosing] = useState(false);
  const [recipeSource, setRecipeSource] = useState<"Foodedo" | "Your imports">(
    "Foodedo",
  );
  const [previewImportedId, setPreviewImportedId] = useState<string | null>(
    null,
  );
  const importedPreview = usePersonalRecipe(previewImportedId);
  const [previewMealId, setPreviewMealId] = useState<string | null>(null);
  const {
    filters: recipeFilters,
    sort: recipeSort,
    setFilters: setRecipeFilters,
    setSort: setRecipeSort,
  } = useRecipeFilters();

  const handleOpenChange = useCallback((nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      setStackKey((value) => value + 1);
      setPreviewMealId(null);
      setPreviewImportedId(null);
      setRecipeSource("Foodedo");
    }
  }, []);

  const previewMeal = useCatalogueMeal(
    previewMealId,
    catalogue?.meals.find((meal) => meal.id === previewMealId)?.version ?? null,
  );
  const candidates = (catalogue?.meals ?? []).filter(
    (meal) => meal.id !== currentMeal?.id,
  );

  const runSwap = useCallback(
    (catalogueMealId: string, imported = false) => {
      const replace = imported ? onReplaceImportedMeal : onReplaceMeal;
      if (!replace || isSwapping) return;
      void (async () => {
        setIsSwapping(true);
        try {
          await replace(date, catalogueMealId);
          setOpen(false);
        } catch (error) {
          console.error("Failed to swap plan meal.", error);
          toast.error("Foodedo couldn’t update that meal. Please try again.");
        } finally {
          setIsSwapping(false);
        }
      })();
    },
    [date, isSwapping, onReplaceMeal, onReplaceImportedMeal],
  );

  return (
    <Drawer open={open} onOpenChange={handleOpenChange}>
      <DrawerTrigger asChild>{trigger}</DrawerTrigger>
      <DrawerContent className="max-h-[min(92dvh,52rem)]">
        <DrawerStack key={stackKey} rootId={planMealDrawerViews.actions}>
          <DrawerStackView id={planMealDrawerViews.actions} layout="hug">
            <MealActionsPane
              mealTitle={mealTitle}
              isRemoving={isRemoving}
              isChoosing={isChoosing}
              onChooseForMe={
                onChooseMeal
                  ? () => {
                      if (isChoosing) return;
                      void (async () => {
                        setIsChoosing(true);
                        try {
                          await onChooseMeal(date);
                          setOpen(false);
                        } catch (error) {
                          console.error(
                            "Failed to choose a guest plan meal.",
                            error,
                          );
                          toast.error(
                            "Foodedo couldn’t choose a meal. Check storage access and try again.",
                          );
                        } finally {
                          setIsChoosing(false);
                        }
                      })();
                    }
                  : undefined
              }
              onRemove={
                onRemoveMeal
                  ? () => {
                      if (isRemoving) return;
                      void (async () => {
                        setIsRemoving(true);
                        setOpen(false);
                        try {
                          await onRemoveMeal(date);
                        } catch (error) {
                          console.error(
                            "Failed to remove guest plan meal.",
                            error,
                          );
                          toast.error(
                            "Foodedo couldn’t remove that meal. Check storage access and try again.",
                          );
                        } finally {
                          setIsRemoving(false);
                        }
                      })();
                    }
                  : undefined
              }
            />
          </DrawerStackView>

          <DrawerStackView id={planMealDrawerViews.swap} layout="fill">
            <SwapPane
              date={date}
              currentMeal={currentMeal}
              isSwapping={isSwapping}
              filters={recipeFilters}
              sort={recipeSort}
              onFiltersChange={setRecipeFilters}
              onSwap={runSwap}
              onOpenPreview={(id) => {
                setPreviewImportedId(null);
                setPreviewMealId(id);
              }}
              onSwapImported={
                onReplaceImportedMeal ? (id) => runSwap(id, true) : undefined
              }
              source={recipeSource}
              onSourceChange={setRecipeSource}
              onOpenImportedPreview={(id) => {
                setPreviewMealId(null);
                setPreviewImportedId(id);
              }}
            />
          </DrawerStackView>

          <DrawerStackView id={planMealDrawerViews.filters} layout="hug">
            <PlanMealFilters
              date={date}
              meals={recipeSource === "Your imports" ? undefined : candidates}
              filters={recipeFilters}
              sort={recipeSort}
              onApply={(filters, sort) => {
                setRecipeFilters(filters);
                setRecipeSort(sort);
              }}
            />
          </DrawerStackView>

          <DrawerStackView id={planMealDrawerViews.sort} layout="hug">
            <RecipeSortStackPane sort={recipeSort} onChange={setRecipeSort} />
          </DrawerStackView>

          <DrawerStackView id={planMealDrawerViews.preview} layout="fill">
            {importedPreview || previewMeal ? (
              <PlanMealRecipePreview
                requestedServings={requestedServings}
                meal={(importedPreview ?? previewMeal)!}
                source={importedPreview?.source}
                isSwapping={isSwapping}
                onSwap={() =>
                  importedPreview
                    ? runSwap(importedPreview.id, true)
                    : runSwap(previewMeal!.id)
                }
              />
            ) : (
              <>
                <DrawerStackHeader
                  title="Recipe details"
                  closeLabel="Close recipe details"
                />
                <DrawerBody>
                  <p
                    className="py-12 text-center text-14 text-graphite"
                    role="status"
                  >
                    {importedPreview === null
                      ? "This recipe is no longer available. Choose another recipe."
                      : "Loading recipe…"}
                  </p>
                </DrawerBody>
              </>
            )}
          </DrawerStackView>
        </DrawerStack>
      </DrawerContent>
    </Drawer>
  );
}

function MealActionsPane({
  mealTitle,
  isRemoving,
  isChoosing,
  onChooseForMe,
  onRemove,
}: {
  mealTitle: string;
  isRemoving: boolean;
  isChoosing: boolean;
  onChooseForMe?: () => void;
  onRemove?: () => void;
}) {
  const { push } = useDrawerStack();

  return (
    <PlanMealActions
      mealTitle={mealTitle}
      isRemoving={isRemoving}
      isChoosing={isChoosing}
      onChooseRecipe={() => push(planMealDrawerViews.swap)}
      onChooseForMe={onChooseForMe}
      onRemove={onRemove}
    />
  );
}

function SwapPane({
  date,
  currentMeal,
  isSwapping,
  filters,
  sort,
  onFiltersChange,
  onSwap,
  onOpenPreview,
  onSwapImported,
  onOpenImportedPreview,
  onSourceChange,
  source,
}: {
  date: string;
  currentMeal?: Extract<GuestPlanMealRow, { kind: "planned" }>["meal"];
  requestedServings?: number;
  isSwapping: boolean;
  filters: RecipeFilters;
  sort: RecipeSort;
  onFiltersChange: (filters: RecipeFilters) => void;
  onSwap: (catalogueMealId: string) => void;
  onOpenPreview: (catalogueMealId: string) => void;
  source: "Foodedo" | "Your imports";
  onSourceChange: (source: "Foodedo" | "Your imports") => void;
  onSwapImported?: (recipeId: string) => void;
  onOpenImportedPreview: (recipeId: string) => void;
}) {
  const { push } = useDrawerStack();

  return (
    <PlanMealSwap
      date={date}
      currentMeal={currentMeal}
      isSwapping={isSwapping}
      filters={filters}
      sort={sort}
      onFiltersChange={onFiltersChange}
      onSwap={onSwap}
      onSwapImported={onSwapImported}
      source={source}
      onSourceChange={onSourceChange}
      onOpenImportedPreview={(id) => {
        onOpenImportedPreview(id);
        push(planMealDrawerViews.preview);
      }}
      onOpenPreview={(catalogueMealId) => {
        onOpenPreview(catalogueMealId);
        push(planMealDrawerViews.preview);
      }}
    />
  );
}
