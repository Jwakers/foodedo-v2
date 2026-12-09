"use client";

import { createContext, useContext, type ReactNode } from "react";
import { ChevronRight, Link2, X } from "lucide-react";
import { track } from "@/lib/analytics";

import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerBody,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { sharedPlanIngredients } from "@/lib/domain/ingredient-reuse";
import { shoppingIngredientDisplayName } from "@/lib/domain/ingredient-names";
import type { GuestPlanMealRow } from "@/lib/domain/plan-display";
import { formatRecipeHeading } from "@/lib/domain/recipe-headings";
import {
  RecipePreviewStack,
  type RecipePreviewTarget,
} from "@/features/recipes/recipe-preview-stack";

import {
  matchingPlanIngredients,
  planIngredientLabel,
  type PlanIngredient,
} from "@/lib/domain/ingredient-helpers";

const emptyIngredients: PlanIngredient[] = [];
const IngredientsContext =
  createContext<readonly PlanIngredient[]>(emptyIngredients);
export function usePlanIngredients() {
  return useContext(IngredientsContext);
}

const PlanRowsContext = createContext<readonly GuestPlanMealRow[]>([]);

export function useIngredientReusePlan() {
  return useContext(PlanRowsContext);
}

const PlanRecipePreviewsContext = createContext<
  ReadonlyMap<string, RecipePreviewTarget>
>(new Map());

export function usePlanRecipePreviews() {
  return useContext(PlanRecipePreviewsContext);
}

export function PlanIngredientReuse({
  rows,
  ingredientsToUse = emptyIngredients,
  onEditIngredients,
  recipePreviewByDate,
  children,
}: {
  rows: readonly GuestPlanMealRow[];
  ingredientsToUse?: readonly PlanIngredient[];
  onEditIngredients?: () => void;
  recipePreviewByDate?: ReadonlyMap<string, RecipePreviewTarget>;
  children: ReactNode;
}) {
  const ingredients = sharedPlanIngredients(rows);
  const names = ingredients
    .slice(0, 3)
    .map((item) => shoppingIngredientDisplayName(item.name, 1));
  const previews =
    recipePreviewByDate ??
    new Map(
      rows.flatMap((row) =>
        row.kind === "planned"
          ? [
              [
                row.date,
                {
                  type: "catalogue",
                  catalogueMealId: row.meal.id,
                  catalogueVersion: row.meal.version,
                  requestedServings: row.requestedServings,
                } as RecipePreviewTarget,
              ] as const,
            ]
          : [],
      ),
    );

  return (
    <PlanRowsContext.Provider value={rows}>
      <IngredientsContext.Provider value={ingredientsToUse}>
        {onEditIngredients && ingredientsToUse.length ? (
          <PlanIngredientsFeedback
            rows={rows}
            selected={ingredientsToUse}
            onEdit={onEditIngredients}
          />
        ) : null}
        <PlanRecipePreviewsContext.Provider value={previews}>
          {children}
        </PlanRecipePreviewsContext.Provider>
        {ingredients.length > 0 ? (
          <Drawer
            onOpenChange={(open) => {
              if (open)
                track("shared_ingredients_opened", {
                  ingredient_count: ingredients.length,
                });
            }}
          >
            <DrawerTrigger asChild>
              <button
                type="button"
                aria-label="See shared ingredients across your plan"
                className="mt-5 flex min-h-18 w-full items-center gap-3 rounded-md bg-mist p-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cadmium"
              >
                <Link2
                  aria-hidden="true"
                  className="size-5 shrink-0 text-graphite"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-14 font-semibold text-ink">
                    Used in more than one meal
                  </span>
                  <span className="mt-1 block text-13 leading-5 text-graphite">
                    {names.join(" · ")}
                    {ingredients.length > 3
                      ? ` · +${ingredients.length - 3} more`
                      : ""}
                  </span>
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className="size-5 shrink-0 text-graphite"
                />
              </button>
            </DrawerTrigger>
            <DrawerContent className="max-h-[min(92dvh,52rem)]">
              <RecipePreviewStack>
                {(openRecipe) => (
                  <>
                    <DrawerHeader className="items-start pb-5">
                      <div className="min-w-0 flex-1">
                        <DrawerTitle>Shared ingredients</DrawerTitle>
                        <DrawerDescription className="mt-2 text-14">
                          Ingredients used in more than one meal, with the
                          quantities for this plan.
                        </DrawerDescription>
                      </div>
                      <DrawerClose asChild>
                        <Button
                          variant="ghost"
                          size="rowIcon"
                          aria-label="Close shared ingredients"
                        >
                          <X aria-hidden="true" className="size-5" />
                        </Button>
                      </DrawerClose>
                    </DrawerHeader>
                    <DrawerBody>
                      <ul>
                        {ingredients.map((item) => (
                          <li
                            key={`${item.name}:${item.category}`}
                            className="border-b border-border py-4 first:pt-0"
                          >
                            <h3 className="font-display text-20 font-semibold leading-7 text-ink">
                              {item.displayName}
                            </h3>
                            <ul className="mt-2">
                              {item.sources.map((source) => (
                                <li key={source.date}>
                                  <button
                                    type="button"
                                    disabled={!previews.has(source.date)}
                                    onClick={(event) => {
                                      const target = previews.get(source.date);
                                      if (target)
                                        openRecipe(target, event.currentTarget);
                                    }}
                                    className="flex w-full text-left min-h-14 items-center gap-3 py-2 focus-visible:outline-2 focus-visible:outline-cadmium"
                                  >
                                    <span className="min-w-0 flex-1">
                                      <span className="block text-14 leading-5 text-ink">
                                        {formatRecipeHeading(source.title)}
                                      </span>
                                      <span className="mt-1 block text-13 leading-5 text-graphite">
                                        {source.amounts.length > 0
                                          ? source.amounts.join(" + ")
                                          : "See recipe for quantity"}
                                      </span>
                                    </span>
                                    <ChevronRight
                                      aria-hidden="true"
                                      className="size-4 shrink-0 text-graphite"
                                    />
                                  </button>
                                </li>
                              ))}
                            </ul>
                          </li>
                        ))}
                      </ul>
                      <p className="pt-4 text-13 leading-5 text-graphite">
                        Recipe totals, not pack sizes. Shopping includes the
                        full amount needed for every meal.
                      </p>
                    </DrawerBody>
                    <DrawerFooter>
                      <DrawerClose asChild>
                        <Button variant="secondary" className="w-full">
                          Back to my plan
                        </Button>
                      </DrawerClose>
                    </DrawerFooter>
                  </>
                )}
              </RecipePreviewStack>
            </DrawerContent>
          </Drawer>
        ) : null}
      </IngredientsContext.Provider>
    </PlanRowsContext.Provider>
  );
}

function PlanIngredientsFeedback({
  rows,
  selected,
  onEdit,
}: {
  rows: readonly GuestPlanMealRow[];
  selected: readonly PlanIngredient[];
  onEdit: () => void;
}) {
  const meals = rows.flatMap((row) =>
    row.kind === "planned" ? [row.meal] : [],
  );
  const matched = selected.filter((ingredient) =>
    meals.some(
      (meal) => matchingPlanIngredients(meal, [ingredient]).length > 0,
    ),
  );
  const unmatched = selected.filter(
    (ingredient) => !matched.includes(ingredient),
  );
  return (
    <section
      className="mt-5 rounded-md bg-leaf-soft p-4"
      aria-label="Using what you have"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-18 font-semibold">Using what you have</h2>
        <Button
          variant="inline"
          className="min-h-11 text-leaf"
          onClick={onEdit}
        >
          Edit
        </Button>
      </div>
      {matched.length ? (
        <p className="mt-1 text-15">
          {matched.map(planIngredientLabel).join(", ")}{" "}
          {matched.length === 1 ? "fits" : "fit"} this plan.
        </p>
      ) : null}
      {unmatched.length ? (
        <p className="mt-2 text-14 leading-5 text-graphite">
          {unmatched.map(planIngredientLabel).join(", ")} didn’t fit this time.
          You can keep this plan or edit your ingredients and try again.
        </p>
      ) : null}
    </section>
  );
}
