"use client";

import { useOnboarding } from "@/features/onboarding/use-onboarding";
import { useHouseholdSpace } from "@/features/household/household-context";
import { Show, useAuth } from "@clerk/react";
import { ArrowRight, Clock, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  useGuestPlanReviewDockEffect,
  useGuestPlanReviewDockHidden,
} from "@/features/plan/guest-plan-review-chrome";
import { PlanPackGuidance } from "@/features/plan/plan-pack-guidance";
import { PlanMealRow } from "@/features/plan/plan-meal-row";
import { PlanIngredientReuse } from "@/features/plan/plan-ingredient-reuse";
import { SavePlanDrawer } from "@/features/plan/save-plan-drawer";
import { type GuestPlanMealRow } from "@/lib/domain/plan-display";
import { cn } from "@/lib/utils/cn";

export function PlanReviewReady({
  mode,
  summary,
  ingredientsToUse,
  onEditIngredients,
  rows,
  defaultServings,
  onSetMealServings,
  isSaving,
  isShuffling,
  isAddingDay,
  onSavePlan,
  onPrepareGuestSaveSignIn,
  onTryAnotherWeek,
  onRemoveMeal,
  onReplaceMeal,
  onChooseMeal,
  onAddDay,
}: {
  mode: "standard" | "replan";
  summary: string;
  rows: GuestPlanMealRow[];
  defaultServings: number;
  onSetMealServings: (
    date: string,
    servingsOverride: number | null,
  ) => Promise<void>;
  ingredientsToUse?: import("@/lib/domain/ingredient-helpers").PlanIngredient[];
  onEditIngredients?: () => void;
  isSaving: boolean;
  isShuffling: boolean;
  isAddingDay: boolean;
  onSavePlan: () => void | Promise<void>;
  onPrepareGuestSaveSignIn: () => Promise<void>;
  onTryAnotherWeek: () => void | Promise<void>;
  onRemoveMeal: (date: string) => Promise<unknown> | void;
  onReplaceMeal: (
    date: string,
    catalogueMealId: string,
  ) => Promise<unknown> | void;
  onChooseMeal: (date: string) => Promise<unknown> | void;
  onAddDay: () => Promise<void>;
}) {
  const { isLoaded, isSignedIn } = useAuth();
  const { retire } = useOnboarding();
  useEffect(() => {
    retire("home");
  }, [retire]);
  const { household, isHousehold } = useHouseholdSpace();
  const [servingsEditor, setServingsEditor] = useState<string | null>(null);
  const [savingServings, setSavingServings] = useState(false);
  const [saveDrawerOpen, setSaveDrawerOpen] = useState(false);
  const [isPreparingSignIn, setIsPreparingSignIn] = useState(false);
  // Closing the drawer for Clerk must not clear the pending claim key.
  const preserveClaimOnCloseRef = useRef(false);
  const canAddDay = mode === "standard" && rows.length < 7;

  useGuestPlanReviewDockEffect(isLoaded && !isSignedIn);
  const dockHidden = useGuestPlanReviewDockHidden();

  function handleSaveDrawerOpenChange(nextOpen: boolean) {
    if (!nextOpen && preserveClaimOnCloseRef.current) {
      preserveClaimOnCloseRef.current = false;
      setSaveDrawerOpen(false);
      return;
    }
    setSaveDrawerOpen(nextOpen);
  }

  async function handleSignInToSave() {
    if (isPreparingSignIn) return;
    setIsPreparingSignIn(true);
    try {
      await onPrepareGuestSaveSignIn();
      preserveClaimOnCloseRef.current = true;
      setSaveDrawerOpen(false);
    } catch (error) {
      console.error("Failed to prepare guest plan save.", error);
      toast.error(
        error instanceof Error && error.message.startsWith("Save at least")
          ? error.message
          : "Foodedo couldn’t save your place. Check storage access and try again.",
      );
    } finally {
      setIsPreparingSignIn(false);
    }
  }

  function handlePrimarySave() {
    if (!isLoaded) {
      toast.info("Foodedo is still checking your account. Try again.");
      return;
    }

    if (!isSignedIn) {
      setSaveDrawerOpen(true);
      return;
    }

    void onSavePlan();
  }

  return (
    <main
      aria-labelledby="plan-review-heading"
      className="mx-auto flex w-full max-w-175 flex-col px-page-inline pt-4.5 pb-[calc(9rem+env(safe-area-inset-bottom,0px))]"
    >
      {household ? (
        <p className="mb-3 text-12 font-bold tracking-label text-leaf uppercase">
          {isHousehold ? "Household plan" : "Private plan"}
        </p>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <h1
          id="plan-review-heading"
          className="font-display text-30 font-semibold tracking-title text-ink"
        >
          {mode === "replan"
            ? "Review your replanned week"
            : "Your week is ready"}
        </h1>
        <p className="text-14 font-medium text-graphite">{summary}</p>
        <p className="text-13 text-graphite">Cook these meals in any order.</p>
      </div>

      <p className="mt-2 text-13 text-graphite">
        Default: {defaultServings} servings per meal
      </p>

      {mode === "replan" ? (
        <p className="mt-4 rounded-sm bg-mist px-3 py-2.5 text-13 leading-5 text-graphite">
          Your date range, servings and empty slots stay the same. Saving
          replaces the planned meals and updates the linked shopping list.
          Extras and checks on ingredients still needed stay.
        </p>
      ) : null}

      <Show when="signed-out">
        <div className="mt-5 flex items-center gap-2.5 rounded-md border border-mist bg-mist p-3">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-leaf-soft text-leaf">
            <Clock aria-hidden="true" className="size-3.5" strokeWidth={1.8} />
          </div>
          <p className="text-14 text-graphite">
            Keep planning. Sign in when you&apos;re ready to save this week.
          </p>
        </div>
      </Show>

      <PlanIngredientReuse
        rows={rows}
        ingredientsToUse={ingredientsToUse}
        onEditIngredients={onEditIngredients}
      >
        <ul className="mt-5">
          {rows.map((row) => (
            <li key={row.date}>
              <PlanMealRow
                row={row}
                defaultServings={defaultServings}
                servingsOpen={servingsEditor === row.date}
                onServingsOpenChange={(open) =>
                  setServingsEditor(open ? row.date : null)
                }
                servingsDisabled={
                  isSaving ||
                  isShuffling ||
                  isAddingDay ||
                  (savingServings && servingsEditor !== row.date)
                }
                onSetMealServings={async (date, value) => {
                  setSavingServings(true);
                  try {
                    await onSetMealServings(date, value);
                  } finally {
                    setSavingServings(false);
                  }
                }}
                onRemoveMeal={onRemoveMeal}
                onReplaceMeal={onReplaceMeal}
                onChooseMeal={onChooseMeal}
              />
            </li>
          ))}
        </ul>
        <PlanPackGuidance />
      </PlanIngredientReuse>

      {canAddDay ? (
        <div className="flex flex-col items-center gap-1.5 border-b border-border py-4">
          <Button
            variant="secondary"
            disabled={isAddingDay || isSaving || isShuffling || savingServings}
            aria-busy={isAddingDay}
            className="h-11 w-full rounded-full border-leaf text-13 font-semibold text-leaf hover:border-leaf hover:bg-leaf-soft disabled:border-border"
            onClick={() => {
              void (async () => {
                try {
                  await onAddDay();
                } catch (error) {
                  console.error(
                    "Failed to add a day to the plan draft.",
                    error,
                  );
                  toast.error(
                    "Foodedo couldn’t add another meal. Check storage access and try again.",
                  );
                }
              })();
            }}
          >
            {isAddingDay ? (
              "Adding another meal…"
            ) : (
              <>
                <Plus aria-hidden="true" className="size-4" />
                Add another meal
              </>
            )}
          </Button>
          <p className="max-w-80 text-center text-11 leading-4 text-graphite">
            Adds a meal chosen for you and extends your plan by one day.
          </p>
        </div>
      ) : null}

      <div
        className={cn(
          "fixed inset-x-0 z-30 border-t border-border bg-paper",
          dockHidden
            ? "bottom-0 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]"
            : "bottom-(--app-nav-height) pb-3",
        )}
      >
        <div className="mx-auto flex w-full max-w-175 flex-col gap-2 px-page-inline pt-3">
          <Button
            className="w-full"
            disabled={isSaving || isAddingDay || savingServings}
            aria-busy={isSaving}
            onClick={handlePrimarySave}
          >
            {isSaving
              ? "Saving…"
              : mode === "replan"
                ? "Replace this week"
                : isHousehold
                  ? "Save household plan"
                  : "Save my plan"}
            <ArrowRight aria-hidden="true" className="size-4.5" />
          </Button>
          <Button
            variant="inline"
            size="block"
            disabled={isShuffling || isSaving || isAddingDay || savingServings}
            aria-busy={isShuffling}
            onClick={() => {
              void (async () => {
                try {
                  await onTryAnotherWeek();
                } catch (error) {
                  console.error("Failed to shuffle guest plan draft.", error);
                  toast.error(
                    "Foodedo couldn’t refresh this week. Check storage access and try again.",
                  );
                }
              })();
            }}
          >
            {isShuffling ? "Finding another week…" : "Try another week"}
          </Button>
        </div>
      </div>

      <Show when="signed-out">
        <SavePlanDrawer
          open={saveDrawerOpen}
          onOpenChange={handleSaveDrawerOpenChange}
          onSignInToSave={handleSignInToSave}
          isPreparing={isPreparingSignIn}
        />
      </Show>
    </main>
  );
}
