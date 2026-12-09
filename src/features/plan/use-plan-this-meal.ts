"use client";

import type { Id } from "../../../convex/_generated/dataModel";
import { useHouseholdSpace } from "@/features/household/household-context";

import { useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { track } from "@/lib/analytics";

import { api } from "../../../convex/_generated/api";
import { useFoodedoAuth } from "@/features/auth/use-foodedo-auth";
import {
  createGuestPlanDraftWithMeal,
  extendCurrentGuestPlanDraft,
  readCurrentGuestPlanDraft,
  replaceGuestPlanMeal,
} from "@/features/plan/guest-plan-draft";
import {
  guestCatalogueMealsByReference,
  toGuestCatalogueContract,
  useGuestDraftCatalogue,
} from "@/features/plan/use-guest-plan-draft";
import { addDaysToPlanDate, type GuestDraft } from "@/lib/domain/guest-draft";
import {
  nextPlanDay,
  planMealOptions,
  type PlanThisMealDay,
} from "@/lib/domain/plan-this-meal";
import {
  catalogueMealReferenceKey,
  type CatalogueMealSummary,
} from "@/lib/domain/recipes";

import { createIndexedDbGuestDraftStore } from "@/lib/platform/guest-draft-store";
import { getDraftSpaceKey } from "@/lib/platform/draft-space";
import { fallbackPrePlanSetup, usePrePlanSetup } from "./use-pre-plan-setup";
import { bindReviewSource } from "./review-source";

type PlannerTarget = { spaceKey: string } & (
  | {
      kind: "saved";
      mealPlanId: Id<"mealPlans">;
      expectedUpdatedAt: number;
    }
  | {
      kind: "draft";
      draft: GuestDraft;
      reviewPath: "/week" | "/week/new";
    }
);

/** Add directly; ask only when there are two destinations or a full plan. */
export function usePlanThisMeal({
  catalogueMealId,
  catalogueVersion,
}: {
  catalogueMealId: string;
  catalogueVersion: number;
}) {
  const { spaceArgs, spaceKey, ready: spaceReady } = useHouseholdSpace();
  const store = useMemo(
    () =>
      createIndexedDbGuestDraftStore(
        spaceKey === "guest" ? "current" : spaceKey,
      ),
    [spaceKey],
  );
  const router = useRouter();
  const { status, isAuthenticated } = useFoodedoAuth();
  const currentPlan = useQuery(
    api.mealPlans.getCurrent,
    isAuthenticated && spaceReady ? spaceArgs : "skip",
  );
  const preferences = useQuery(
    api.planningPreferences.getCurrent,
    isAuthenticated ? {} : "skip",
  );
  const { setup } = usePrePlanSetup(fallbackPrePlanSetup(preferences));
  const planSavedMeal = useMutation(api.mealPlans.planMeal);
  const addSavedPlanDay = useMutation(api.mealPlans.addPlanDay);
  const { catalogue: draftCatalogue, refreshStoredReferences } =
    useGuestDraftCatalogue();
  const [selectedTarget, setTarget] = useState<PlannerTarget | null>(null);
  const [destinations, setDestinations] = useState<{
    spaceKey: string;
    draft: GuestDraft | null;
  } | null>(null);
  // Discard the previous context, including when the user later switches back.
  if (destinations && destinations.spaceKey !== spaceKey) {
    setDestinations(null);
    setTarget(null);
  }
  const choices = destinations?.spaceKey === spaceKey ? destinations : null;
  const target =
    choices && selectedTarget?.spaceKey === spaceKey ? selectedTarget : null;
  const [pending, setPending] = useState<
    | { kind: "opening" }
    | { kind: "planning"; date: string }
    | { kind: "adding" }
    | { kind: "creating" }
    | null
  >(null);
  const mealsByReference = useMemo(
    () => guestCatalogueMealsByReference(draftCatalogue),
    [draftCatalogue],
  );
  const guestCatalogue = useMemo(
    () => (draftCatalogue ? toGuestCatalogueContract(draftCatalogue) : null),
    [draftCatalogue],
  );

  const isReady =
    (status === "guest" || status === "authenticated") &&
    guestCatalogue !== null &&
    (!isAuthenticated ||
      (currentPlan !== undefined && preferences !== undefined));

  let days: PlanThisMealDay[] = [];
  if (target?.kind === "saved" && currentPlan?._id === target.mealPlanId) {
    days = savedPlanDays(currentPlan);
  } else if (target?.kind === "draft") {
    days = draftPlanDays(target.draft, mealsByReference);
  }

  function handleSavedPlanFailure(
    status:
      | "plan_changed"
      | "no_active_plan"
      | "plan_full"
      | "plan_unavailable"
      | "catalogue_unsupported",
  ) {
    switch (status) {
      case "plan_changed":
        setTarget(null);
        toast.info("Your plan just changed.", {
          description: "Check the meals and try again.",
        });
        return;
      case "no_active_plan":
        toast.info("You no longer have an active plan.");
        setTarget(null);
        return;
      case "plan_full":
        toast.info("This plan already has seven meal slots.");
        return;
      case "plan_unavailable":
        toast.error("This plan can’t be updated right now.", {
          description: "Open Week to review your active plan.",
        });
        return;
      case "catalogue_unsupported":
        toast.error("This recipe can’t be planned right now.");
    }
  }

  async function createPlan() {
    if (
      !choices ||
      choices.draft ||
      currentPlan ||
      !guestCatalogue ||
      pending !== null
    )
      return;
    setPending({ kind: "creating" });
    try {
      await createGuestPlanDraftWithMeal({
        catalogue: guestCatalogue,
        catalogueMealId,
        catalogueVersion,
        planStartDate: setup.startDate,
        planDays: setup.planDays,
        servings: setup.servings,
        reviewSource: isAuthenticated ? bindReviewSource(null) : undefined,
        store,
      });
      if (getDraftSpaceKey() !== store.key) return;
      setDestinations(null);
      router.push("/week");
      track("recipe_planned", {
        action: "create_plan",
        plan_state: "draft",
        recipe_type: "catalogue",
        is_guest: !isAuthenticated,
      });
      toast.success("Plan created with this meal");
    } catch (error) {
      console.error("Failed to create a plan with this meal.", error);
      const draftChanged =
        error instanceof Error &&
        error.message.startsWith("This draft changed.");
      if (draftChanged) await refreshStoredReferences();
      if (getDraftSpaceKey() !== store.key) return;
      setDestinations(null);
      toast.error(
        draftChanged
          ? "A draft was created elsewhere. Reopen Plan this meal to add to it."
          : "Foodedo couldn’t create your plan. Check storage access and try again.",
      );
    } finally {
      setPending(null);
    }
  }

  function savedTarget(): PlannerTarget | null {
    if (!currentPlan) return null;
    if (currentPlan.hasActivePlanConflict) {
      toast.info("Resolve your active plan conflict first.", {
        description: "Open Week and choose which plan to keep.",
      });
      return null;
    }
    return {
      kind: "saved",
      spaceKey,
      mealPlanId: currentPlan._id,
      expectedUpdatedAt: currentPlan.updatedAt,
    };
  }

  function draftTarget(draft: GuestDraft): PlannerTarget {
    return {
      kind: "draft",
      spaceKey,
      draft,
      reviewPath: currentPlan ? "/week/new" : "/week",
    };
  }

  async function addToTarget(selected: PlannerTarget) {
    const options =
      selected.kind === "saved" && currentPlan?._id === selected.mealPlanId
        ? savedPlanDays(currentPlan)
        : selected.kind === "draft"
          ? draftPlanDays(selected.draft, mealsByReference)
          : [];
    if (
      options.some((day) => day.planned?.catalogueMealId === catalogueMealId)
    ) {
      setDestinations(null);
      toast.info("This meal is already in your plan.");
      return;
    }
    const empty = options.find((day) => day.planned === null);
    if (empty) {
      await planOnDate(empty.date, selected);
      return;
    }
    const next =
      selected.kind === "draft"
        ? nextPlanDay({
            startDate: selected.draft.planStartDate,
            endDate: addDaysToPlanDate(
              selected.draft.planStartDate,
              selected.draft.planDays - 1,
            ),
          })
        : currentPlan
          ? nextPlanDay(currentPlan)
          : null;
    if (next) {
      await addDay(selected);
      return;
    }
    setTarget(selected);
  }

  async function openPlanner() {
    if (!isReady || pending !== null) return;
    if (guestCatalogue === null) {
      toast.error("This recipe can’t be planned right now.");
      return;
    }

    setPending({ kind: "opening" });
    try {
      const draft = await readCurrentGuestPlanDraft(guestCatalogue, store);
      if (getDraftSpaceKey() !== store.key) return;
      setTarget(null);
      const unfinished = draft?.claim?.completedAt === undefined ? draft : null;
      setDestinations({ spaceKey, draft: unfinished });
      if (currentPlan && unfinished) return;
      const selected = unfinished ? draftTarget(unfinished) : savedTarget();
      if (selected) await addToTarget(selected);
    } catch (error) {
      console.error("Failed to open Plan this meal.", error);
      toast.error(
        "Foodedo couldn’t open your plan. Check storage access and try again.",
      );
    } finally {
      setPending(null);
    }
  }

  async function chooseCurrentPlan() {
    if (!choices || pending !== null) return;
    const selected = savedTarget();
    if (selected) await addToTarget(selected);
  }

  async function chooseDraft() {
    if (!choices?.draft || pending !== null) return;
    await addToTarget(draftTarget(choices.draft));
  }

  async function planOnDate(date: string, selected = target) {
    const target = selected;
    if (target === null || pending !== null) {
      return;
    }

    setPending({ kind: "planning", date });
    try {
      let viewPath: "/week" | "/week/new" = "/week";
      if (target.kind === "saved") {
        if (!currentPlan || currentPlan._id !== target.mealPlanId) {
          toast.info("You no longer have an active plan.");
          setTarget(null);
          return;
        }
        const result = await planSavedMeal({
          ...spaceArgs,
          mealPlanId: target.mealPlanId,
          expectedUpdatedAt: target.expectedUpdatedAt,
          date,
          catalogueMealId,
          catalogueVersion,
        });
        if (result.status !== "planned") {
          handleSavedPlanFailure(result.status);
          return;
        }
      } else {
        if (guestCatalogue === null) {
          throw new Error("The catalogue is unavailable.");
        }
        await replaceGuestPlanMeal({
          catalogue: guestCatalogue,
          expectedDraft: target.draft,
          store,
          date,
          catalogueMealId,
          catalogueVersion,
        });
        await refreshStoredReferences();
        viewPath = target.reviewPath;
      }

      if (getDraftSpaceKey() !== store.key) return;
      setTarget(null);
      setDestinations(null);
      toast.success("Meal added to your plan", {
        action: { label: "View plan", onClick: () => router.push(viewPath) },
      });
      track("recipe_planned", {
        action: "fill_or_replace",
        plan_state: target.kind,
        recipe_type: "catalogue",
        is_guest: !isAuthenticated,
      });
    } catch (error) {
      console.error("Failed to plan this meal.", error);
      if (
        target.kind === "draft" &&
        error instanceof Error &&
        error.message.startsWith("This draft changed.")
      ) {
        setTarget(null);
        setDestinations(null);
        toast.info(
          "Your draft just changed. Reopen Plan this meal to review it.",
        );
        return;
      }
      toast.error(
        target.kind === "saved"
          ? "Foodedo couldn’t update your plan. Try again."
          : "Foodedo couldn’t update your plan. Check storage access and try again.",
      );
    } finally {
      setPending(null);
    }
  }

  async function addDay(selected = target) {
    const target = selected;
    if (target === null || pending !== null) {
      return;
    }

    setPending({ kind: "adding" });
    try {
      let viewPath: "/week" | "/week/new" = "/week";
      if (target.kind === "saved") {
        if (!currentPlan || currentPlan._id !== target.mealPlanId) {
          toast.info("You no longer have an active plan.");
          setTarget(null);
          return;
        }
        const result = await addSavedPlanDay({
          ...spaceArgs,
          mealPlanId: target.mealPlanId,
          expectedUpdatedAt: target.expectedUpdatedAt,
          catalogueMealId,
          catalogueVersion,
        });
        if (result.status !== "planned") {
          handleSavedPlanFailure(result.status);
          return;
        }
      } else {
        if (guestCatalogue === null) {
          throw new Error("The catalogue is unavailable.");
        }
        await extendCurrentGuestPlanDraft({
          catalogue: guestCatalogue,
          expectedDraft: target.draft,
          store,
          catalogueMealId,
          catalogueVersion,
        });
        await refreshStoredReferences();
        viewPath = target.reviewPath;
      }

      if (getDraftSpaceKey() !== store.key) return;
      setTarget(null);
      setDestinations(null);
      toast.success("Meal added to your plan", {
        action: { label: "View plan", onClick: () => router.push(viewPath) },
      });
      track("recipe_planned", {
        action: "add_day",
        plan_state: target.kind,
        recipe_type: "catalogue",
        is_guest: !isAuthenticated,
      });
    } catch (error) {
      console.error("Failed to add a day for this meal.", error);
      if (
        target.kind === "draft" &&
        error instanceof Error &&
        error.message.startsWith("This draft changed.")
      ) {
        setTarget(null);
        setDestinations(null);
        toast.info(
          "Your draft just changed. Reopen Plan this meal to review it.",
        );
        return;
      }
      toast.error(
        target.kind === "saved"
          ? "Foodedo couldn’t update your plan. Try again."
          : "Foodedo couldn’t update your plan. Check storage access and try again.",
      );
    } finally {
      setPending(null);
    }
  }

  return {
    isReady,
    isOpening: pending?.kind === "opening",
    planningDate: pending?.kind === "planning" ? pending.date : null,
    isOpen: choices !== null,
    view:
      pending?.kind === "planning" || pending?.kind === "adding"
        ? "adding"
        : target
          ? "slots"
          : !choices?.draft && !currentPlan
            ? "create"
            : "destinations",
    canChooseDestination: Boolean(currentPlan && choices?.draft),
    targetLabel: target?.kind === "saved" ? "Current plan" : "Draft plan",
    hasCurrentPlan: Boolean(currentPlan),
    hasDraft: Boolean(choices?.draft),
    chooseCurrentPlan,
    chooseDraft,
    createPlan,
    isCreating: pending?.kind === "creating",
    back: () => {
      if (pending !== null || !choices) return;
      setTarget(null);
      setDestinations({ ...choices });
    },
    days,
    isAddingDay: pending?.kind === "adding",
    openPlanner,
    planOnDate,
    closePlanner: () => {
      if (pending === null || pending.kind === "opening") {
        setTarget(null);
        setDestinations(null);
      }
    },
  };
}

function savedPlanDays(plan: {
  startDate: string;
  endDate: string;
  mealSlots: ReadonlyArray<{
    date: string;
    catalogueMealId: string | null;
    title: string;
  }>;
}) {
  return planMealOptions({
    startDate: plan.startDate,
    endDate: plan.endDate,
    slots: plan.mealSlots,
  });
}

function draftPlanDays(
  draft: GuestDraft,
  mealsByReference: ReadonlyMap<string, CatalogueMealSummary>,
) {
  return planMealOptions({
    startDate: draft.planStartDate,
    endDate: addDaysToPlanDate(draft.planStartDate, draft.planDays - 1),
    slots: draft.mealChoices.flatMap((choice) =>
      choice.catalogueMealId === null || choice.catalogueVersion === null
        ? []
        : [
            {
              date: choice.date,
              catalogueMealId: choice.catalogueMealId,
              title:
                mealsByReference.get(
                  catalogueMealReferenceKey({
                    catalogueMealId: choice.catalogueMealId,
                    catalogueVersion: choice.catalogueVersion,
                  }),
                )?.title ?? "Planned meal",
            },
          ],
    ),
  });
}
