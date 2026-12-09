"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/react";
import { rememberPlanVisit, track } from "@/lib/analytics";

import { useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useMemo } from "react";

import { ContextSelector } from "@/features/household/context-selector";
import { SpaceHeader } from "@/components/space-header";
import { useHouseholdSpace } from "@/features/household/household-context";
import { ButtonLink } from "@/components/ui/button";
import { Button } from "@/components/ui/button";
import { ActivePlanAdjustDrawer } from "@/features/plan/active-plan-adjust-drawer";
import { PlanPackGuidance } from "@/features/plan/plan-pack-guidance";
import { createServingSaveQueue } from "./serving-save-queue";
import { PlanMealRow } from "@/features/plan/plan-meal-row";
import type { RecipePreviewTarget } from "@/features/recipes/recipe-preview-stack";
import { PlanIngredientReuse } from "@/features/plan/plan-ingredient-reuse";
import {
  nextPlanTiming,
  resolveActivePlanWeekRows,
  type ActivePlanWeekSlot,
} from "@/lib/domain/plan-display";
import {
  useCatalogueMeals,
  useCurrentCatalogue,
} from "@/features/recipes/use-catalogue";
import { catalogueMealReferenceKey } from "@/lib/domain/recipes";
import { NextPlanPrompt } from "@/features/plan/next-plan-prompt";
import { PlanHistoryPicker } from "@/features/plan/plan-history-picker";

export type ActiveWeekPlan = {
  ingredientsToUse?: import("@/lib/domain/ingredient-helpers").PlanIngredient[];
  _id: string;
  startDate: string;
  endDate: string;
  servings: number;
  updatedAt: number;
  status: "active" | "archived";
  mealSlots: ReadonlyArray<
    ActivePlanWeekSlot & {
      recipeId?: string;
      slotId?: string;
      isAvailable?: boolean;
    }
  >;
};

export type ActiveWeekPlanSummary = Pick<
  ActiveWeekPlan,
  "_id" | "startDate" | "endDate" | "status"
> & { mealCount?: number };

export function ActiveWeek({
  plan,
  plans,
  onSelectPlan,
  onReplan,
  isReplanning,
  onStartNextPlan,
  isStartingNextPlan,
  historyLoading = false,
}: {
  plan: ActiveWeekPlan;
  plans: ReadonlyArray<ActiveWeekPlanSummary>;
  onSelectPlan: (
    mealPlanId: string,
    signal?: AbortSignal,
  ) => void | Promise<void>;
  onReplan: () => void | Promise<void>;
  isReplanning: boolean;
  onStartNextPlan: () => void | Promise<void>;
  isStartingNextPlan: boolean;
  historyLoading?: boolean;
}) {
  const { userId } = useAuth();
  useEffect(() => {
    rememberPlanVisit(plan._id, userId);
  }, [plan._id, userId]);
  const { isHousehold, household, spaceArgs } = useHouseholdSpace();
  const catalogue = useCurrentCatalogue();
  const [servingsEditor, setServingsEditor] = useState<string | null>(null);
  const [savingServings, setSavingServings] = useState(false);
  const [queueServingSave] = useState(createServingSaveQueue);
  const setMealServings = useMutation(api.mealPlans.setMealServings);
  const servingRevision = useRef({
    planId: plan._id,
    updatedAt: plan.updatedAt,
  });
  useEffect(() => {
    if (
      servingRevision.current.planId !== plan._id ||
      plan.updatedAt > servingRevision.current.updatedAt
    ) {
      servingRevision.current = { planId: plan._id, updatedAt: plan.updatedAt };
    }
  }, [plan._id, plan.updatedAt]);
  const putMeal = useMutation(api.mealPlans.planMeal);
  const removeMeal = useMutation(api.mealPlans.removeMeal);
  const swapMeal = useMutation(api.mealPlans.swapMeal);
  const undoMealChange = useMutation(api.mealPlans.undoMealChange);
  function showMealChange(
    date: string,
    undo?: { previousRecipeId: Id<"recipes">; updatedAt: number },
  ) {
    toast.success("Meal changed. Your other meals are unchanged.", {
      duration: 8_000,
      ...(undo
        ? {
            action: {
              label: "Undo",
              onClick: () => {
                void undoMealChange({
                  ...spaceArgs,
                  mealPlanId: plan._id as Id<"mealPlans">,
                  date,
                  expectedUpdatedAt: undo.updatedAt,
                  previousRecipeId: undo.previousRecipeId,
                })
                  .then((result) => {
                    if (result.status === "restored")
                      toast.success("Previous meal restored.");
                    else
                      toast.error(
                        "This week changed. Review the latest week before editing it.",
                      );
                  })
                  .catch(() =>
                    toast.error(
                      "Foodedo couldn’t undo that change. Please try again.",
                    ),
                  );
              },
            },
          }
        : {}),
    });
  }
  const pinnedReferences = useMemo(() => {
    const references = new Map<
      string,
      { catalogueMealId: string; catalogueVersion: number }
    >();
    for (const slot of plan.mealSlots) {
      if (
        slot.catalogueMealId === null ||
        slot.catalogueVersion === null ||
        !Number.isInteger(slot.catalogueVersion) ||
        slot.catalogueVersion < 1
      ) {
        continue;
      }
      references.set(
        catalogueMealReferenceKey({
          catalogueMealId: slot.catalogueMealId,
          catalogueVersion: slot.catalogueVersion,
        }),
        {
          catalogueMealId: slot.catalogueMealId,
          catalogueVersion: slot.catalogueVersion,
        },
      );
    }
    return [...references.values()];
  }, [plan.mealSlots]);
  const pinnedMeals = useCatalogueMeals(
    pinnedReferences.length > 0 ? pinnedReferences : null,
  );
  const mealsById = useMemo(
    () =>
      new Map(catalogue?.meals.map((meal) => [meal.id, meal] as const) ?? []),
    [catalogue],
  );
  const mealsByReference = useMemo(() => {
    const byReference = new Map(
      catalogue?.meals.map(
        (meal) =>
          [
            catalogueMealReferenceKey({
              catalogueMealId: meal.id,
              catalogueVersion: meal.version,
            }),
            meal,
          ] as const,
      ) ?? [],
    );
    for (const meal of pinnedMeals ?? []) {
      byReference.set(
        catalogueMealReferenceKey({
          catalogueMealId: meal.id,
          catalogueVersion: meal.version,
        }),
        meal,
      );
    }
    return byReference;
  }, [catalogue, pinnedMeals]);
  const isArchived = plan.status === "archived";
  const rows = resolveActivePlanWeekRows({
    servings: plan.servings,
    startDate: plan.startDate,
    endDate: plan.endDate,
    mealSlots: plan.mealSlots,
    mealsByReference,
    mealsById,
  });
  const hasPendingAction = isReplanning || isStartingNextPlan || savingServings;
  const recipePreviewByDate = new Map<string, RecipePreviewTarget>(
    plan.mealSlots.flatMap((slot) => {
      const target: RecipePreviewTarget | null = slot.recipeId
        ? {
            type: "personal",
            recipeId: slot.recipeId,
            requestedServings: slot.servingsOverride ?? plan.servings,
          }
        : slot.catalogueMealId && slot.catalogueVersion != null
          ? {
              type: "catalogue",
              catalogueMealId: slot.catalogueMealId,
              catalogueVersion: slot.catalogueVersion,
              requestedServings: slot.servingsOverride ?? plan.servings,
            }
          : null;
      return target ? [[slot.date, target] as const] : [];
    }),
  );
  const plannedCount = plan.mealSlots.filter(
    (slot) => slot.status !== "skipped",
  ).length;
  const nextTiming = isArchived ? null : nextPlanTiming(plan);
  const currentPlan = plans.find((option) => option.status === "active");

  return (
    <main
      aria-labelledby="active-week-heading"
      className="mx-auto flex w-full max-w-175 flex-col px-page-inline pt-4.5 pb-8"
    >
      <SpaceHeader
        headingId="active-week-heading"
        title={
          isArchived
            ? "Previous plan"
            : isHousehold
              ? "Our week"
              : household
                ? "My week"
                : "This week"
        }
        summary={
          <div className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1">
            <PlanHistoryPicker
              plan={plan}
              plans={plans.map((option) =>
                option._id === plan._id
                  ? { ...option, mealCount: plannedCount }
                  : option,
              )}
              historyLoading={historyLoading}
              onSelectPlan={onSelectPlan}
              disabled={hasPendingAction}
            />
            <span className="text-13 font-medium leading-5 text-graphite">
              {isArchived
                ? "View only"
                : `${plannedCount} ${plannedCount === 1 ? "dinner" : "dinners"}`}
            </span>
          </div>
        }
        context={household ? <ContextSelector /> : null}
        action={
          !isArchived ? (
            <ActivePlanAdjustDrawer
              plan={plan}
              disabled={hasPendingAction}
              ingredientOptions={catalogue?.meals.flatMap(
                (meal) => meal.ingredientNames ?? [],
              )}
            />
          ) : null
        }
      />

      <p className="mt-2 text-13 text-graphite">
        Default: {plan.servings} servings per meal
      </p>

      {!household ? (
        <ButtonLink
          href="/household"
          variant="inline"
          className="mt-2 self-start text-leaf"
        >
          Share your week
        </ButtonLink>
      ) : null}

      {isArchived && currentPlan ? (
        <Button
          variant="inline"
          className="mt-2 min-h-11 self-start text-14 font-semibold text-leaf"
          onClick={() => void onSelectPlan(currentPlan._id)}
        >
          <ArrowLeft aria-hidden="true" className="size-4.5" />
          Back to current plan
        </Button>
      ) : null}

      {nextTiming ? (
        <NextPlanPrompt plan={plan} timing={nextTiming} className="mt-5">
          <Button
            className="w-full"
            disabled={hasPendingAction}
            aria-busy={isStartingNextPlan}
            onClick={() => {
              void onStartNextPlan();
            }}
          >
            {isStartingNextPlan ? "Starting next plan…" : "Start next week"}
            <ArrowRight aria-hidden="true" className="size-4.5" />
          </Button>
        </NextPlanPrompt>
      ) : null}

      <PlanIngredientReuse
        rows={rows}
        ingredientsToUse={plan.ingredientsToUse}
        recipePreviewByDate={recipePreviewByDate}
      >
        <ul className="mt-5">
          {rows.map((row) => (
            <li key={row.date}>
              <PlanMealRow
                key={`${plan._id}:${row.date}`}
                row={row}
                defaultServings={plan.servings}
                servingsOpen={servingsEditor === `${plan._id}:${row.date}`}
                onServingsOpenChange={(open) =>
                  setServingsEditor(open ? `${plan._id}:${row.date}` : null)
                }
                servingsDisabled={
                  isReplanning ||
                  isStartingNextPlan ||
                  (savingServings &&
                    servingsEditor !== `${plan._id}:${row.date}`) ||
                  plan.mealSlots.find((slot) => slot.date === row.date)
                    ?.status !== "planned"
                }
                onSetMealServings={async (date, servingsOverride) => {
                  await queueServingSave(async () => {
                    setSavingServings(true);
                    try {
                      const result = await setMealServings({
                        ...spaceArgs,
                        mealPlanId: plan._id as Id<"mealPlans">,
                        expectedUpdatedAt:
                          servingRevision.current.planId === plan._id
                            ? servingRevision.current.updatedAt
                            : plan.updatedAt,
                        date,
                        servingsOverride,
                      });
                      if (result.status !== "updated")
                        throw new Error(
                          "This week changed. Review the latest week.",
                        );
                      servingRevision.current = {
                        planId: plan._id,
                        updatedAt: result.updatedAt,
                      };
                      toast.success(
                        servingsOverride === null
                          ? `Meal follows the plan default · ${plan.servings} servings`
                          : `Meal updated to ${servingsOverride} servings`,
                        {
                          action: {
                            label: "Undo",
                            onClick: () => {
                              void queueServingSave(async () => {
                                const undo = await setMealServings({
                                  ...spaceArgs,
                                  mealPlanId: plan._id as Id<"mealPlans">,
                                  expectedUpdatedAt: result.updatedAt,
                                  date,
                                  servingsOverride: result.previousOverride,
                                });
                                if (undo.status !== "updated") {
                                  toast.error(
                                    "This week changed. Review the latest week before undoing.",
                                  );
                                } else {
                                  servingRevision.current = {
                                    planId: plan._id,
                                    updatedAt: undo.updatedAt,
                                  };
                                  toast.success("Previous servings restored.");
                                }
                              }).catch(() =>
                                toast.error(
                                  "Foodedo couldn’t restore those servings. Please try again.",
                                ),
                              );
                            },
                          },
                        },
                      );
                    } finally {
                      setSavingServings(false);
                    }
                  });
                }}
                readOnly={isArchived}
                onRemoveMeal={
                  plan.mealSlots.length > 1
                    ? async (date) => {
                        const result = await removeMeal({
                          ...spaceArgs,
                          mealPlanId: plan._id as Id<"mealPlans">,
                          expectedUpdatedAt: plan.updatedAt,
                          date,
                        });
                        if (result.status !== "removed") {
                          toast.error(
                            "This week changed. Review the latest week.",
                          );
                          throw new Error("Plan changed");
                        }
                      }
                    : undefined
                }
                onReplaceImportedMeal={async (date, recipeId) => {
                  const result = await putMeal({
                    ...spaceArgs,
                    mealPlanId: plan._id as Id<"mealPlans">,
                    expectedUpdatedAt: plan.updatedAt,
                    date,
                    importedRecipeId: recipeId as Id<"recipes">,
                    includeUndo: true,
                  });
                  if (result.status !== "planned") {
                    toast.error("This week changed. Review the latest week.");
                    throw new Error("Plan changed");
                  }
                  showMealChange(date, result.undo);
                  track("recipe_planned", {
                    action: "fill_or_replace",
                    plan_state: "saved",
                    recipe_type: "personal",
                    is_guest: false,
                  });
                }}
                onReplaceMeal={async (date, catalogueMealId) => {
                  const selected = catalogue?.meals.find(
                    (meal) => meal.id === catalogueMealId,
                  );
                  if (!selected) throw new Error("Recipe unavailable");
                  const result = await putMeal({
                    ...spaceArgs,
                    mealPlanId: plan._id as Id<"mealPlans">,
                    expectedUpdatedAt: plan.updatedAt,
                    date,
                    catalogueMealId,
                    catalogueVersion: selected.version,
                    includeUndo: true,
                  });
                  if (result.status !== "planned") {
                    toast.error("This week changed. Review the latest week.");
                    throw new Error("Plan changed");
                  }
                  showMealChange(date, result.undo);
                  track("recipe_planned", {
                    action: "fill_or_replace",
                    plan_state: "saved",
                    recipe_type: "catalogue",
                    is_guest: false,
                  });
                }}
                onChooseMeal={async (date) => {
                  const slot = plan.mealSlots.find(
                    (slot) => slot.date === date,
                  );
                  if (slot?.slotId) {
                    const result = await swapMeal({
                      ...spaceArgs,
                      mealSlotId: slot.slotId as Id<"mealSlots">,
                      expectedUpdatedAt: plan.updatedAt,
                      includeUndo: true,
                    });
                    if (result.status !== "swapped")
                      throw new Error(
                        "Review the latest week before choosing again.",
                      );
                    showMealChange(date, result.undo);
                  } else {
                    const candidate = catalogue?.meals.find(
                      (meal) =>
                        !plan.mealSlots.some(
                          (slot) => slot.catalogueMealId === meal.id,
                        ),
                    );
                    if (!candidate)
                      throw new Error("No matching meal available.");
                    const result = await putMeal({
                      ...spaceArgs,
                      mealPlanId: plan._id as Id<"mealPlans">,
                      expectedUpdatedAt: plan.updatedAt,
                      date,
                      catalogueMealId: candidate.id,
                      catalogueVersion: candidate.version,
                    });
                    if (result.status !== "planned")
                      throw new Error(
                        "Review the latest week before choosing again.",
                      );
                  }
                }}
                recipePreview={recipePreviewByDate.get(row.date) ?? null}
              />
            </li>
          ))}
        </ul>
        {!isArchived &&
        plan.mealSlots.every((slot) => slot.isAvailable !== false) ? (
          <PlanPackGuidance />
        ) : null}
      </PlanIngredientReuse>

      {isArchived ? null : (
        <div className="mt-4 flex items-center justify-between gap-3 pt-2">
          <Button
            variant="inline"
            disabled={hasPendingAction}
            aria-busy={isReplanning}
            className="min-h-11 px-0 text-14 font-medium text-graphite"
            onClick={() => {
              void onReplan();
            }}
          >
            {isReplanning ? "Replanning this week…" : "Replan this week"}
          </Button>
          {!nextTiming ? (
            <Button
              variant="inline"
              disabled={hasPendingAction}
              aria-busy={isStartingNextPlan}
              className="min-h-11 px-0 text-14 font-medium text-graphite"
              onClick={() => {
                void onStartNextPlan();
              }}
            >
              {isStartingNextPlan ? "Starting next plan…" : "Start next week"}
            </Button>
          ) : null}
        </div>
      )}
    </main>
  );
}
