"use client";

import { useRouter } from "next/navigation";
import { setPendingPrePlanSetup } from "./pre-plan-setup-store";
import { ButtonLink } from "@/components/ui/button";
import { useRef, useState } from "react";

import { useSaveGuestPlan } from "@/features/plan/guest-plan-claim";
import {
  PlanReviewEmpty,
  PlanReviewMissingReplan,
} from "@/features/plan/plan-review-empty";
import { PlanReviewError } from "@/features/plan/plan-review-error";
import { PlanReviewLoading } from "@/features/plan/plan-review-loading";
import { PlanReviewReady } from "@/features/plan/plan-review-ready";
import { useGuestPlanDraft } from "@/features/plan/use-guest-plan-draft";

export function PlanReview({
  mode = "standard",
}: {
  mode?: "standard" | "replan";
}) {
  const router = useRouter();
  const {
    state,
    retry,
    startPlan,
    tryAnotherWeek,
    removeMeal,
    setMealServings,
    replaceMeal,
    chooseMeal,
    addDay,
  } = useGuestPlanDraft();
  const { isSaving, savePlan, prepareGuestSaveSignIn, needsLatestReview } =
    useSaveGuestPlan();
  const pendingActionRef = useRef<"shuffle" | "add-day" | null>(null);
  const [pendingAction, setPendingAction] = useState<
    "shuffle" | "add-day" | null
  >(null);

  async function runDraftAction(
    action: Exclude<typeof pendingAction, null>,
    run: () => Promise<unknown>,
  ) {
    if (pendingActionRef.current !== null) return;
    pendingActionRef.current = action;
    setPendingAction(action);
    try {
      await run();
    } finally {
      pendingActionRef.current = null;
      setPendingAction(null);
    }
  }

  if (needsLatestReview)
    return (
      <main className="mx-auto flex max-w-175 flex-col gap-4 px-page-inline py-7">
        <h1 className="font-display text-30 font-semibold">
          This week has changed
        </h1>
        <p className="text-15 text-graphite">
          Review the latest week before replacing it.
        </p>
        <ButtonLink href="/week">Review latest week</ButtonLink>
      </main>
    );

  if (state.status === "loading") {
    return <PlanReviewLoading />;
  }

  if (state.status === "empty") {
    return mode === "replan" ? (
      <PlanReviewMissingReplan />
    ) : (
      <PlanReviewEmpty onPlanWeek={startPlan} />
    );
  }

  if (state.status === "error") {
    return <PlanReviewError message={state.message} onRetry={retry} />;
  }

  return (
    <PlanReviewReady
      mode={mode}
      summary={state.summary}
      rows={state.rows}
      defaultServings={state.draft.servings}
      onSetMealServings={setMealServings}
      ingredientsToUse={state.draft.ingredientsToUse}
      onEditIngredients={() => {
        setPendingPrePlanSetup({
          planDays: state.draft.planDays,
          startDate: state.draft.planStartDate,
          servings: state.draft.servings,
          prioritiseSavedRecipes: true,
          ingredientsToUse: state.draft.ingredientsToUse,
        });
        router.push("/week/setup");
      }}
      isSaving={isSaving}
      isShuffling={pendingAction === "shuffle"}
      isAddingDay={pendingAction === "add-day"}
      onSavePlan={() => {
        void savePlan(state.draft);
      }}
      onPrepareGuestSaveSignIn={() => prepareGuestSaveSignIn(state.draft)}
      onRemoveMeal={removeMeal}
      onReplaceMeal={replaceMeal}
      onChooseMeal={chooseMeal}
      onAddDay={() => runDraftAction("add-day", addDay)}
      onTryAnotherWeek={() => runDraftAction("shuffle", tryAnotherWeek)}
    />
  );
}
