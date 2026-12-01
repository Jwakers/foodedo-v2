"use client";

import { useHouseholdSpace } from "@/features/household/household-context";

import { useConvex, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRouter } from "next/navigation";
import type { Id } from "../../../convex/_generated/dataModel";
import { useState } from "react";

import { api } from "../../../convex/_generated/api";
import { AccountConnectionError } from "@/components/account-connection-error";
import { Button } from "@/components/ui/button";
import {
  ActiveWeek,
  type ActiveWeekPlanSummary,
} from "@/features/plan/active-week";
import { PlanReview } from "@/features/plan/plan-review";
import { PlanReviewLoading } from "@/features/plan/plan-review-loading";
import { useCurrentCatalogue } from "@/features/recipes/use-catalogue";
import { useFoodedoAuth } from "@/features/auth/use-foodedo-auth";

/**
 * Week tab: guest/temporary review vs signed-in active week. Archived plan
 * metadata stays cheap; a previous week's slots load only when selected.
 */
export function WeekPage() {
  const { spaceArgs, spaceKey, ready: spaceReady } = useHouseholdSpace();
  const router = useRouter();
  const convex = useConvex();
  const { status, isAuthenticated } = useFoodedoAuth();
  const currentPlan = useQuery(
    api.mealPlans.getCurrent,
    isAuthenticated && spaceReady ? spaceArgs : "skip",
  );
  const archivedPlanSummaries = useQuery(
    api.mealPlans.getRecentArchivedSummaries,
    isAuthenticated && spaceReady ? spaceArgs : "skip",
  );
  const planningPreferences = useQuery(
    api.planningPreferences.getCurrent,
    isAuthenticated ? {} : "skip",
  );
  const savedCatalogueMeals = useQuery(
    api.mealPlans.getCatalogueSelectionSignals,
    isAuthenticated && spaceReady ? spaceArgs : "skip",
  );
  const recentSelectionHistory = useQuery(
    api.mealPlans.getRecentCatalogueSelectionHistory,
    isAuthenticated && spaceReady ? spaceArgs : "skip",
  );
  const catalogue = useCurrentCatalogue();
  const [selection, setSelection] = useState<{
    spaceKey: string;
    plan: NonNullable<FunctionReturnType<typeof api.mealPlans.getArchived>>;
  } | null>(null);
  const selectedPlanId =
    selection?.spaceKey === spaceKey ? selection.plan._id : null;
  const selectedArchivedPlan = useQuery(
    api.mealPlans.getArchived,
    isAuthenticated && selectedPlanId !== null
      ? { ...spaceArgs, mealPlanId: selectedPlanId }
      : "skip",
  );

  const isCheckingPlan =
    status === "loading" ||
    !spaceReady ||
    catalogue === undefined ||
    (isAuthenticated &&
      (currentPlan === undefined ||
        planningPreferences === undefined ||
        savedCatalogueMeals === undefined ||
        recentSelectionHistory === undefined));

  if (isCheckingPlan) {
    return <PlanReviewLoading />;
  }

  if (status === "connection_error") {
    return <AccountConnectionError />;
  }

  if (catalogue === null) {
    return (
      <main className="mx-auto flex min-h-[45vh] w-full max-w-175 flex-col items-start justify-center px-page-inline py-10">
        <h1 className="font-display text-30 font-semibold tracking-title text-ink">
          Recipes are temporarily unavailable
        </h1>
        <p className="mt-2 text-15 text-graphite">
          Try again before planning another week.
        </p>
        <Button className="mt-5" onClick={() => window.location.reload()}>
          Try again
        </Button>
      </main>
    );
  }

  if (currentPlan) {
    const activePlan = currentPlan;

    if (selectedPlanId !== null && selectedArchivedPlan === null) {
      return (
        <main className="mx-auto flex min-h-[45vh] w-full max-w-175 flex-col items-start justify-center px-page-inline py-10">
          <h1 className="font-display text-30 font-semibold tracking-title text-ink">
            That previous week is no longer available
          </h1>
          <p className="mt-2 text-15 text-graphite">
            Your active week is unchanged.
          </p>
          <Button
            className="mt-5"
            onClick={() => {
              setSelection(null);
            }}
          >
            Return to this week
          </Button>
        </main>
      );
    }

    const plans: ActiveWeekPlanSummary[] = [
      {
        ...activePlan,
        mealCount: activePlan.mealSlots.filter(
          (slot) => slot.status !== "skipped",
        ).length,
      },
      ...(archivedPlanSummaries ?? []),
    ];

    function handleReplan() {
      const search = new URLSearchParams({
        plan: activePlan._id,
        revision: String(activePlan.updatedAt),
        space: spaceKey,
      });
      router.push(`/week/replan?${search}`);
    }

    function handleStartNextPlan() {
      router.push("/week/setup?mode=next");
    }

    const viewedPlan =
      selectedPlanId !== null
        ? (selectedArchivedPlan ?? selection!.plan)
        : activePlan;

    return (
      <ActiveWeek
        plan={{
          ...viewedPlan,
          mealSlots: viewedPlan.mealSlots.map((slot) => ({
            ...slot,
            slotId: slot._id,
          })),
        }}
        plans={plans}
        historyLoading={archivedPlanSummaries === undefined}
        isReplanning={false}
        isStartingNextPlan={false}
        onReplan={handleReplan}
        onStartNextPlan={handleStartNextPlan}
        onSelectPlan={async (mealPlanId, signal) => {
          if (mealPlanId === activePlan._id) {
            setSelection(null);
            return;
          }
          const archived = await convex.query(api.mealPlans.getArchived, {
            ...spaceArgs,
            mealPlanId: mealPlanId as Id<"mealPlans">,
          });
          if (signal?.aborted) return;
          if (!archived) throw new Error("Previous plan unavailable");
          setSelection({ spaceKey, plan: archived });
        }}
      />
    );
  }

  return <PlanReview />;
}
