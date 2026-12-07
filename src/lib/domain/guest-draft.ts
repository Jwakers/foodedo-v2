import {
  prepareIngredientsToUse,
  planIngredientKey,
  type PlanIngredient,
} from "./ingredient-helpers";
import {
  catalogueMealReferenceKey,
  RECIPE_LIMITS,
  type CatalogueMealReference,
  type ProteinCategory,
} from "./recipes";
import type { MealPreferenceSignals } from "./meal-selection-signals";
import { selectMealPlanCandidates } from "./meal-plan-selection";

export const GUEST_DRAFT_SCHEMA_VERSION = 3 as const;
export const GUEST_PLAN_DAYS = 7 as const;
export const PLAN_DAY_OPTIONS = [3, 5, 7] as const;
export const MINIMUM_PLAN_SERVINGS = 1 as const;
export const MAXIMUM_PLAN_SERVINGS = 20 as const;
export type PlanDayOption = (typeof PLAN_DAY_OPTIONS)[number];
export type PlanDays = 3 | 4 | 5 | 6 | 7;

const minimumClaimKeyLength = 16;
const maximumClaimKeyLength = 100;
const claimKeyPattern = /^[A-Za-z0-9_-]+$/;
const planDatePattern = /^(\d{4})-(\d{2})-(\d{2})$/;

export type GuestMealChoice = {
  servingsOverride?: number;
  date: string;
  catalogueMealId: string | null;
  catalogueVersion: number | null;
};

export type GuestSelectionMeal = CatalogueMealReference &
  MealPreferenceSignals & {
    proteinCategory?: ProteinCategory;
    isSaved?: boolean;
    reuseIngredientKeys?: readonly string[];
    ingredientKeys?: readonly string[];
  };

export type GuestPlanClaim = {
  requestedAsGuest?: boolean;
  key: string;
  requestedAt: number;
  completedAt?: number;
};

/** Current in-memory shape; persisted schema versions are an implementation detail. */
export type GuestDraft = {
  ingredientsToUse?: PlanIngredient[];
  reviewSource?: {
    spaceKey: string;
    planId: string | null;
    updatedAt?: number;
  };
  schemaVersion: typeof GUEST_DRAFT_SCHEMA_VERSION;
  planStartDate: string;
  planDays: PlanDays;
  servings: number;
  mealChoices: GuestMealChoice[];
  dismissedMeals?: Array<{ date: string; catalogueMealId: string }>;
  acceptedAt?: number;
  claim?: GuestPlanClaim;
  createdAt: number;
  updatedAt: number;
};

/** @deprecated Prefer the unversioned domain name; this alias reads schema v2/v3. */
export type GuestDraftV1 = GuestDraft;
/** @deprecated Prefer the unversioned domain name. */
export type GuestMealChoiceV1 = GuestMealChoice;
/** @deprecated Prefer the unversioned domain name. */
export type GuestPlanClaimV1 = GuestPlanClaim;

export function createGuestDraft({
  ingredientsToUse,
  planStartDate,
  catalogueMeals,
  now,
  planDays = GUEST_PLAN_DAYS,
  servings = 4,
  emptySlotIndexes = [],
  recentPlanMealIds = [],
  firstCatalogueMealId,
}: {
  ingredientsToUse?: PlanIngredient[];
  planStartDate: string;
  catalogueMeals: readonly GuestSelectionMeal[];
  now: number;
  planDays?: PlanDays;
  servings?: number;
  emptySlotIndexes?: readonly number[];
  recentPlanMealIds?: readonly (readonly string[])[];
  firstCatalogueMealId?: string;
}): GuestDraft {
  const selectedIngredients = prepareIngredientsToUse(ingredientsToUse ?? []);
  requirePlanDate(planStartDate);
  const catalogueVersions = requireCatalogueMeals(catalogueMeals);
  const catalogueMealIds = [...catalogueVersions.keys()];
  requireCatalogueMealIds(catalogueMealIds);
  requireTimestamp(now, "Creation time");
  requirePlanDays(planDays);
  requireServings(servings);
  const emptySlots = requireEmptySlotIndexes(emptySlotIndexes, planDays);

  if (
    firstCatalogueMealId !== undefined &&
    !catalogueVersions.has(firstCatalogueMealId)
  ) {
    throw new Error("That meal is not in this catalogue.");
  }
  const generatedMealCount =
    planDays - emptySlots.size - (firstCatalogueMealId === undefined ? 0 : 1);
  const generatedMealIds =
    generatedMealCount <= 0
      ? []
      : selectGuestMeals({
          catalogueMeals,
          ingredientsToUse: selectedIngredients,
          numberOfMeals: generatedMealCount,
          retainedMealIds:
            firstCatalogueMealId === undefined ? [] : [firstCatalogueMealId],
          excludedMealIds:
            firstCatalogueMealId === undefined ? [] : [firstCatalogueMealId],
          variationKey: `initial:${planStartDate}:${planDays}:${servings}:${now}`,
          recentPlanMealIds,
        });
  const selectedMealIds =
    firstCatalogueMealId === undefined
      ? generatedMealIds
      : [firstCatalogueMealId, ...generatedMealIds];
  let mealCursor = 0;
  return {
    schemaVersion: GUEST_DRAFT_SCHEMA_VERSION,
    ...(selectedIngredients.length
      ? { ingredientsToUse: selectedIngredients }
      : {}),
    planStartDate,
    planDays,
    servings,
    mealChoices: Array.from({ length: planDays }, (_, index) => {
      const date = addDaysToPlanDate(planStartDate, index);
      if (emptySlots.has(index)) {
        return { date, catalogueMealId: null, catalogueVersion: null };
      }

      const catalogueMealId = selectedMealIds[mealCursor++]!;
      return {
        date,
        catalogueMealId,
        catalogueVersion: catalogueVersions.get(catalogueMealId)!,
      };
    }),
    createdAt: now,
    updatedAt: now,
  };
}

/** Clears the given days. Editing clears acceptance/claim like other plan edits. */
export function applyGuestPlanEmptySlots(
  draft: GuestDraft,
  emptySlotIndexes: readonly number[],
  now: number,
): GuestDraft {
  requireTimestamp(now, "Update time");
  const emptySlots = requireEmptySlotIndexes(emptySlotIndexes, draft.planDays);
  const mealChoices = draft.mealChoices.map((choice, index) =>
    emptySlots.has(index)
      ? { date: choice.date, catalogueMealId: null, catalogueVersion: null }
      : choice,
  );

  if (
    mealChoices.every(
      (choice, index) =>
        choice.catalogueMealId === draft.mealChoices[index]?.catalogueMealId,
    )
  ) {
    return draft;
  }

  return editableDraft(draft, mealChoices, now);
}

export function countPlannedGuestMeals(draft: GuestDraft) {
  return draft.mealChoices.filter((choice) => choice.catalogueMealId !== null)
    .length;
}

/** Adds one meal to the end of an editable plan, up to seven days. */
export function extendGuestPlanByOneDay(
  draft: GuestDraft,
  catalogueMeals: readonly GuestSelectionMeal[],
  now: number,
  selectedCatalogueMealId?: string,
): GuestDraft {
  const catalogueVersions = requireCatalogueMeals(catalogueMeals);
  const catalogueMealIds = [...catalogueVersions.keys()];
  requireCatalogueMealIds(catalogueMealIds);
  requireTimestamp(now, "Update time");
  if (draft.planDays >= GUEST_PLAN_DAYS) {
    throw new Error("This plan already has seven days.");
  }

  if (
    selectedCatalogueMealId !== undefined &&
    !catalogueVersions.has(selectedCatalogueMealId)
  ) {
    throw new Error("That meal is not in this catalogue.");
  }

  const catalogueMealId =
    selectedCatalogueMealId ??
    (() => {
      const plannedMealIds = new Set(
        draft.mealChoices.flatMap((choice) =>
          choice.catalogueMealId === null ? [] : [choice.catalogueMealId],
        ),
      );
      return selectGuestMeals({
        ingredientsToUse: draft.ingredientsToUse,
        catalogueMeals,
        numberOfMeals: 1,
        excludedMealIds: [...plannedMealIds],
        retainedMealIds: draft.mealChoices.flatMap((choice) =>
          choice.catalogueMealId === null ? [] : [choice.catalogueMealId],
        ),
        variationKey: `extend:${draft.updatedAt}:${draft.planDays}`,
        retainedMealChoices: draft.mealChoices,
      })[0]!;
    })();
  const planDays = (draft.planDays + 1) as PlanDays;

  return {
    schemaVersion: draft.schemaVersion,
    ...(draft.ingredientsToUse
      ? { ingredientsToUse: draft.ingredientsToUse }
      : {}),
    planStartDate: draft.planStartDate,
    planDays,
    servings: draft.servings,
    ...(draft.dismissedMeals ? { dismissedMeals: draft.dismissedMeals } : {}),
    mealChoices: [
      ...draft.mealChoices,
      {
        date: addDaysToPlanDate(draft.planStartDate, draft.planDays),
        catalogueMealId,
        catalogueVersion: catalogueVersions.get(catalogueMealId)!,
      },
    ],
    ...(draft.reviewSource ? { reviewSource: draft.reviewSource } : {}),
    createdAt: draft.createdAt,
    updatedAt: now,
  };
}

/** Moves an editable plan window without changing its selected meals. */
export function rebaseGuestPlanStartDate(
  draft: GuestDraft,
  planStartDate: string,
  now: number,
): GuestDraft {
  requirePlanDate(planStartDate);
  requireTimestamp(now, "Update time");
  if (draft.planStartDate === planStartDate) return draft;

  return {
    schemaVersion: draft.schemaVersion,
    ...(draft.ingredientsToUse
      ? { ingredientsToUse: draft.ingredientsToUse }
      : {}),
    planStartDate,
    planDays: draft.planDays,
    servings: draft.servings,
    ...(draft.dismissedMeals
      ? {
          dismissedMeals: draft.dismissedMeals.map((entry) => ({
            ...entry,
            date: addDaysToPlanDate(
              planStartDate,
              draft.mealChoices.findIndex(
                (choice) => choice.date === entry.date,
              ),
            ),
          })),
        }
      : {}),
    mealChoices: draft.mealChoices.map((choice, index) => ({
      date: addDaysToPlanDate(planStartDate, index),
      catalogueMealId: choice.catalogueMealId,
      catalogueVersion: choice.catalogueVersion,
      ...(choice.servingsOverride === undefined
        ? {}
        : { servingsOverride: choice.servingsOverride }),
    })),
    ...(draft.reviewSource ? { reviewSource: draft.reviewSource } : {}),
    createdAt: draft.createdAt,
    updatedAt: now,
  };
}

/** Reads and upgrades any supported persisted guest draft schema. */
export function readGuestDraft(
  input: unknown,
  { catalogueMeals }: { catalogueMeals: readonly CatalogueMealReference[] },
): GuestDraft | null {
  if (!isRecord(input)) return null;
  const isLegacyDraft = input.schemaVersion === 2;
  if (!isLegacyDraft && input.schemaVersion !== GUEST_DRAFT_SCHEMA_VERSION) {
    return null;
  }
  if (typeof input.planStartDate !== "string") return null;
  if (!isPlanDate(input.planStartDate)) return null;
  if (!isPlanDays(input.planDays) || !isServings(input.servings)) return null;

  const validMeals = requireCatalogueMealReferences(catalogueMeals);
  const mealChoices = readMealChoices(
    input.mealChoices,
    input.planStartDate,
    input.planDays,
    validMeals,
    isLegacyDraft && typeof input.catalogueVersion === "number"
      ? input.catalogueVersion
      : undefined,
  );
  if (mealChoices === null) return null;
  let dismissedMeals: GuestDraft["dismissedMeals"];
  if (input.dismissedMeals !== undefined) {
    if (
      !Array.isArray(input.dismissedMeals) ||
      input.dismissedMeals.length > 100
    )
      return null;
    dismissedMeals = [];
    for (const entry of input.dismissedMeals) {
      if (
        !isRecord(entry) ||
        typeof entry.date !== "string" ||
        !mealChoices.some((choice) => choice.date === entry.date) ||
        typeof entry.catalogueMealId !== "string" ||
        entry.catalogueMealId.length < 1 ||
        entry.catalogueMealId.length > 200
      )
        return null;
      if (
        !dismissedMeals.some(
          (existing) =>
            existing.date === entry.date &&
            existing.catalogueMealId === entry.catalogueMealId,
        )
      )
        dismissedMeals.push({
          date: entry.date,
          catalogueMealId: entry.catalogueMealId,
        });
    }
  }

  if (
    !isTimestamp(input.createdAt) ||
    !isTimestamp(input.updatedAt) ||
    input.updatedAt < input.createdAt
  ) {
    return null;
  }

  const acceptedAt = readOptionalTimestamp(input.acceptedAt);
  if (acceptedAt === null || (acceptedAt ?? 0) > input.updatedAt) return null;

  const claim = readClaim(input.claim, acceptedAt, input.updatedAt);
  if (claim === null) return null;

  let reviewSource: GuestDraft["reviewSource"];
  if (input.reviewSource !== undefined) {
    const value = input.reviewSource;
    if (
      !isRecord(value) ||
      typeof value.spaceKey !== "string" ||
      value.spaceKey.length > 200 ||
      (value.planId !== null && typeof value.planId !== "string") ||
      (value.planId !== null && !isTimestamp(value.updatedAt))
    )
      return null;
    reviewSource = {
      spaceKey: value.spaceKey,
      planId: value.planId,
      ...(typeof value.updatedAt === "number"
        ? { updatedAt: value.updatedAt }
        : {}),
    };
  }

  let ingredientsToUse: PlanIngredient[];
  try {
    ingredientsToUse = prepareIngredientsToUse(input.ingredientsToUse ?? []);
  } catch {
    return null;
  }

  return {
    ...(ingredientsToUse.length ? { ingredientsToUse } : {}),
    schemaVersion: GUEST_DRAFT_SCHEMA_VERSION,
    ...(reviewSource ? { reviewSource } : {}),
    planStartDate: input.planStartDate,
    planDays: input.planDays,
    servings: input.servings,
    mealChoices,
    ...(dismissedMeals ? { dismissedMeals } : {}),
    ...(acceptedAt === undefined ? {} : { acceptedAt }),
    ...(claim === undefined ? {} : { claim }),
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
  };
}

/** @deprecated Prefer `readGuestDraft`; persisted schema versions are internal. */
export const readGuestDraftV1 = readGuestDraft;

export function swapGuestPlanMeal(
  draft: GuestDraft,
  date: string,
  catalogueMeals: readonly GuestSelectionMeal[],
  now: number,
): GuestDraft {
  const catalogueVersions = requireCatalogueMeals(catalogueMeals);
  const catalogueMealIds = [...catalogueVersions.keys()];
  requireCatalogueMealIds(catalogueMealIds);
  requireTimestamp(now, "Update time");

  const choiceIndex = draft.mealChoices.findIndex(
    (choice) => choice.date === date,
  );
  if (choiceIndex === -1) throw new Error("That date is not in this plan.");

  const currentMealId = draft.mealChoices[choiceIndex]!.catalogueMealId;
  if (currentMealId === null) {
    throw new Error("That day has no meal to swap.");
  }

  const nextMealId = selectGuestMeals({
    ingredientsToUse: draft.ingredientsToUse,
    catalogueMeals,
    numberOfMeals: 1,
    excludedMealIds: draft.mealChoices.flatMap((choice) =>
      choice.catalogueMealId === null ? [] : [choice.catalogueMealId],
    ),
    retainedMealIds: draft.mealChoices.flatMap((choice) =>
      choice.date === date || choice.catalogueMealId === null
        ? []
        : [choice.catalogueMealId],
    ),
    variationKey: `swap:${draft.updatedAt}:${date}:${currentMealId}`,
    retainedMealChoices: draft.mealChoices,
  })[0]!;
  const mealChoices = draft.mealChoices.map((choice, index) =>
    index === choiceIndex
      ? {
          ...choice,
          catalogueMealId: nextMealId,
          catalogueVersion: catalogueVersions.get(nextMealId)!,
        }
      : choice,
  );

  return withDismissedMeal(draft, editableDraft(draft, mealChoices, now), date);
}

/**
 * "Choose for me": swaps a planned day, or fills a free day with a meal not
 * already in the plan. Clears acceptance/claim like other plan edits.
 */
export function chooseGuestPlanMeal(
  draft: GuestDraft,
  date: string,
  catalogueMeals: readonly GuestSelectionMeal[],
  now: number,
): GuestDraft {
  const choiceIndex = draft.mealChoices.findIndex(
    (choice) => choice.date === date,
  );
  if (choiceIndex === -1) throw new Error("That date is not in this plan.");
  if (draft.mealChoices[choiceIndex]!.catalogueMealId !== null) {
    return swapGuestPlanMeal(draft, date, catalogueMeals, now);
  }

  const catalogueVersions = requireCatalogueMeals(catalogueMeals);
  const catalogueMealIds = [...catalogueVersions.keys()];
  requireCatalogueMealIds(catalogueMealIds);
  requireTimestamp(now, "Update time");

  const catalogueMealId = selectGuestMeals({
    ingredientsToUse: draft.ingredientsToUse,
    catalogueMeals,
    numberOfMeals: 1,
    excludedMealIds: draft.mealChoices.flatMap((choice) =>
      choice.catalogueMealId === null ? [] : [choice.catalogueMealId],
    ),
    retainedMealIds: draft.mealChoices.flatMap((choice) =>
      choice.date === date || choice.catalogueMealId === null
        ? []
        : [choice.catalogueMealId],
    ),
    variationKey: `choose:${draft.updatedAt}:${date}`,
    retainedMealChoices: draft.mealChoices,
  })[0]!;
  const mealChoices = draft.mealChoices.map((choice, index) =>
    index === choiceIndex
      ? {
          ...choice,
          catalogueMealId,
          catalogueVersion: catalogueVersions.get(catalogueMealId)!,
        }
      : choice,
  );

  return editableDraft(draft, mealChoices, now);
}

/** Sets only one occurrence; null restores inheritance from the plan default. */
export function setGuestMealServings(
  draft: GuestDraft,
  date: string,
  servingsOverride: number | null,
  now: number,
): GuestDraft {
  requireTimestamp(now, "Update time");
  if (servingsOverride !== null) requireServings(servingsOverride);
  const choice = draft.mealChoices.find((choice) => choice.date === date);
  if (!choice || choice.catalogueMealId === null)
    throw new Error("That day has no meal to adjust.");
  if ((choice.servingsOverride ?? null) === servingsOverride) return draft;
  return editableDraft(
    draft,
    draft.mealChoices.map((choice) => {
      if (choice.date !== date) return choice;
      const rest = { ...choice };
      delete rest.servingsOverride;
      return servingsOverride === null ? rest : { ...rest, servingsOverride };
    }),
    now,
  );
}

/** Sets or replaces one day with a chosen catalogue meal. Clears acceptance/claim. */
export function setGuestPlanMeal(
  draft: GuestDraft,
  date: string,
  catalogueMealId: string,
  catalogueMeals: readonly GuestSelectionMeal[],
  now: number,
): GuestDraft {
  const catalogueVersions = requireCatalogueMeals(catalogueMeals);
  const catalogueMealIds = [...catalogueVersions.keys()];
  requireCatalogueMealIds(catalogueMealIds);
  requireMealId(catalogueMealId);
  requireTimestamp(now, "Update time");

  if (!catalogueMealIds.includes(catalogueMealId)) {
    throw new Error("That meal is not in this catalogue.");
  }

  const choiceIndex = draft.mealChoices.findIndex(
    (choice) => choice.date === date,
  );
  if (choiceIndex === -1) throw new Error("That date is not in this plan.");

  const currentChoice = draft.mealChoices[choiceIndex]!;
  if (
    currentChoice.catalogueMealId === catalogueMealId &&
    currentChoice.catalogueVersion === catalogueVersions.get(catalogueMealId)
  )
    return draft;

  const mealChoices = draft.mealChoices.map((choice, index) =>
    index === choiceIndex
      ? {
          ...choice,
          catalogueMealId,
          catalogueVersion: catalogueVersions.get(catalogueMealId)!,
        }
      : choice,
  );

  return withDismissedMeal(draft, editableDraft(draft, mealChoices, now), date);
}

/** Clears one planned day. Editing clears acceptance/claim like other plan edits. */
export function clearGuestPlanMeal(
  draft: GuestDraft,
  date: string,
  now: number,
): GuestDraft {
  requireTimestamp(now, "Update time");

  const choiceIndex = draft.mealChoices.findIndex(
    (choice) => choice.date === date,
  );
  if (choiceIndex === -1) throw new Error("That date is not in this plan.");

  if (draft.mealChoices[choiceIndex]!.catalogueMealId === null) {
    throw new Error("That day has no meal to remove.");
  }

  return withDismissedMeal(
    draft,
    applyGuestPlanEmptySlots(draft, [choiceIndex], now),
    date,
  );
}

export function shuffleGuestPlan(
  draft: GuestDraft,
  catalogueMeals: readonly GuestSelectionMeal[],
  now: number,
  recentPlanMealIds: readonly (readonly string[])[] = [],
): GuestDraft {
  const catalogueVersions = requireCatalogueMeals(catalogueMeals);
  const catalogueMealIds = [...catalogueVersions.keys()];
  requireCatalogueMealIds(catalogueMealIds);
  requireTimestamp(now, "Update time");

  const filledMealIds = draft.mealChoices
    .map((choice) => choice.catalogueMealId)
    .filter((mealId): mealId is string => mealId !== null);
  if (filledMealIds.length === 0) {
    return editableDraft(draft, draft.mealChoices, now);
  }

  const selectedMealIds = selectGuestMeals({
    ingredientsToUse: draft.ingredientsToUse,
    catalogueMeals,
    numberOfMeals: filledMealIds.length,
    variationKey: `shuffle:${draft.updatedAt}:${filledMealIds.join(",")}`,
    recentPlanMealIds,
  });

  let filledCursor = 0;
  const mealChoices = draft.mealChoices.map((choice) => {
    if (choice.catalogueMealId === null) return choice;
    const catalogueMealId = selectedMealIds[filledCursor]!;
    filledCursor += 1;
    return {
      ...choice,
      catalogueMealId,
      catalogueVersion: catalogueVersions.get(catalogueMealId)!,
    };
  });

  return editableDraft(draft, mealChoices, now);
}

export function acceptGuestPlan(draft: GuestDraft, now: number): GuestDraft {
  requireTimestamp(now, "Acceptance time");

  return {
    ...draft,
    acceptedAt: now,
    claim: undefined,
    updatedAt: now,
  };
}

export function requestGuestPlanClaim(
  draft: GuestDraft,
  claimKey: string,
  now: number,
  requestedAsGuest?: boolean,
): GuestDraft {
  if (draft.acceptedAt === undefined) {
    throw new Error("Accept the plan before saving it.");
  }
  requireClaimKey(claimKey);
  requireTimestamp(now, "Claim request time");

  if (draft.claim !== undefined) return draft;

  return {
    ...draft,
    claim: {
      key: claimKey,
      requestedAt: now,
      ...(requestedAsGuest === undefined ? {} : { requestedAsGuest }),
    },
    updatedAt: now,
  };
}

/**
 * Stops retrying an unsuccessful save without changing the reviewed week.
 * A later explicit Save creates a fresh idempotency key.
 */
export function cancelGuestPlanClaim(
  draft: GuestDraft,
  now: number,
): GuestDraft {
  requireTimestamp(now, "Claim cancellation time");
  if (draft.claim === undefined) return draft;

  return {
    ...draft,
    claim: undefined,
    updatedAt: now,
  };
}

export function completeGuestPlanClaim(
  draft: GuestDraft,
  now: number,
): GuestDraft {
  if (draft.claim === undefined) {
    throw new Error("There is no plan claim to complete.");
  }
  requireTimestamp(now, "Claim completion time");

  return {
    ...draft,
    claim: { ...draft.claim, completedAt: now },
    updatedAt: now,
  };
}

export function guestDraftMatchesSavedPlan(
  draft: GuestDraft,
  mealChoices: ReadonlyArray<{
    date: string;
    catalogueMealId: string | null;
    servingsOverride?: number;
  }>,
) {
  if (draft.mealChoices.length !== mealChoices.length) return false;

  return draft.mealChoices.every((choice, index) => {
    const savedChoice = mealChoices[index];
    return (
      savedChoice !== undefined &&
      choice.date === savedChoice.date &&
      choice.catalogueMealId === savedChoice.catalogueMealId &&
      choice.servingsOverride === savedChoice.servingsOverride
    );
  });
}

export function addDaysToPlanDate(date: string, days: number) {
  requirePlanDate(date);
  if (!Number.isInteger(days))
    throw new Error("Day offset must be an integer.");

  const [year, month, day] = date.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return formatPlanDate(next);
}

/** Dates removed when a plan is shortened; rebasing alone removes nothing. */
export function planDatesRemovedByShortening({
  startDate,
  currentPlanDays,
  nextPlanDays,
}: {
  startDate: string;
  currentPlanDays: number;
  nextPlanDays: number;
}): string[] {
  requirePlanDate(startDate);
  if (
    !Number.isInteger(currentPlanDays) ||
    currentPlanDays < 1 ||
    !Number.isInteger(nextPlanDays) ||
    nextPlanDays < 1
  ) {
    throw new Error("Plan lengths must be positive whole numbers.");
  }
  if (nextPlanDays >= currentPlanDays) return [];

  return Array.from({ length: currentPlanDays - nextPlanDays }, (_, index) =>
    addDaysToPlanDate(startDate, nextPlanDays + index),
  );
}

export function isPlanDate(value: string) {
  const match = planDatePattern.exec(value);
  if (match === null) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function isPlanDays(value: unknown): value is PlanDays {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 3 &&
    value <= GUEST_PLAN_DAYS
  );
}

export function isPlanDayOption(value: unknown): value is PlanDayOption {
  return PLAN_DAY_OPTIONS.some((option) => option === value);
}

function requirePlanDays(value: unknown): asserts value is PlanDays {
  if (!isPlanDays(value)) {
    throw new Error("Plan days must be a whole number between 3 and 7.");
  }
}

export function isServings(value: unknown): value is number {
  return (
    Number.isInteger(value) &&
    Number(value) >= MINIMUM_PLAN_SERVINGS &&
    Number(value) <= MAXIMUM_PLAN_SERVINGS
  );
}

function requireServings(value: unknown): asserts value is number {
  if (!isServings(value)) {
    throw new Error(
      `Servings must be a whole number between ${MINIMUM_PLAN_SERVINGS} and ${MAXIMUM_PLAN_SERVINGS}.`,
    );
  }
}

function editableDraft(
  draft: GuestDraft,
  mealChoices: GuestMealChoice[],
  now: number,
): GuestDraft {
  return {
    schemaVersion: draft.schemaVersion,
    ...(draft.ingredientsToUse
      ? { ingredientsToUse: draft.ingredientsToUse }
      : {}),
    planStartDate: draft.planStartDate,
    planDays: draft.planDays,
    servings: draft.servings,
    mealChoices,
    ...(draft.dismissedMeals
      ? {
          dismissedMeals: draft.dismissedMeals.filter(
            (entry) =>
              !mealChoices.some(
                (choice) =>
                  choice.date === entry.date &&
                  choice.catalogueMealId === entry.catalogueMealId,
              ),
          ),
        }
      : {}),
    ...(draft.reviewSource ? { reviewSource: draft.reviewSource } : {}),
    createdAt: draft.createdAt,
    updatedAt: now,
  };
}

function readMealChoices(
  input: unknown,
  planStartDate: string,
  planDays: PlanDays,
  validMeals: ReadonlySet<string>,
  legacyCatalogueVersion?: number,
): GuestMealChoice[] | null {
  if (!Array.isArray(input) || input.length !== planDays) return null;

  const choices: GuestMealChoice[] = [];
  for (let index = 0; index < input.length; index += 1) {
    const choice = input[index];
    if (
      !isRecord(choice) ||
      choice.date !== addDaysToPlanDate(planStartDate, index)
    ) {
      return null;
    }

    if (
      choice.servingsOverride !== undefined &&
      !isServings(choice.servingsOverride)
    )
      return null;
    if (choice.catalogueMealId === null) {
      if (choice.servingsOverride !== undefined) return null;
      if (
        choice.catalogueVersion !== null &&
        choice.catalogueVersion !== undefined
      ) {
        return null;
      }
      choices.push({
        date: choice.date,
        catalogueMealId: null,
        catalogueVersion: null,
      });
      continue;
    }

    const catalogueVersion =
      typeof choice.catalogueVersion === "number"
        ? choice.catalogueVersion
        : legacyCatalogueVersion;
    if (
      typeof choice.catalogueMealId !== "string" ||
      typeof catalogueVersion !== "number" ||
      !validMeals.has(
        catalogueMealReferenceKey({
          catalogueMealId: choice.catalogueMealId,
          catalogueVersion,
        }),
      )
    ) {
      return null;
    }

    choices.push({
      date: choice.date,
      catalogueMealId: choice.catalogueMealId,
      catalogueVersion,
      ...(choice.servingsOverride === undefined
        ? {}
        : { servingsOverride: choice.servingsOverride }),
    });
  }
  return choices;
}

function requireCatalogueMealReferences(
  meals: readonly CatalogueMealReference[],
): ReadonlySet<string> {
  const references = new Set<string>();
  for (const meal of meals) {
    requireMealId(meal.catalogueMealId);
    requirePositiveWholeNumber(meal.catalogueVersion, "Catalogue meal version");
    const key = catalogueMealReferenceKey(meal);
    if (references.has(key)) {
      throw new Error("Catalogue meal references must be unique.");
    }
    references.add(key);
  }
  if (references.size === 0)
    throw new Error("The catalogue must not be empty.");
  return references;
}

function selectGuestMeals({
  ingredientsToUse = [],
  catalogueMeals,
  numberOfMeals,
  excludedMealIds = [],
  retainedMealIds = [],
  retainedMealChoices = [],
  variationKey,
  recentPlanMealIds = [],
}: {
  ingredientsToUse?: readonly PlanIngredient[];
  catalogueMeals: readonly GuestSelectionMeal[];
  numberOfMeals: number;
  excludedMealIds?: readonly string[];
  retainedMealIds?: readonly string[];
  retainedMealChoices?: readonly GuestMealChoice[];
  variationKey: string;
  recentPlanMealIds?: readonly (readonly string[])[];
}): string[] {
  const candidates = catalogueMeals.map((meal) => ({
    key: meal.catalogueMealId,
    proteinCategory: meal.proteinCategory ?? "meat-free",
    isSaved: meal.isSaved ?? false,
    reuseIngredientKeys: meal.reuseIngredientKeys,
    ingredientKeys: meal.ingredientKeys,
    savedByMemberKeys: meal.savedByMemberKeys,
    dismissalCount: meal.dismissalCount,
  }));
  const candidatesByKey = new Map(
    candidates.map((candidate) => [candidate.key, candidate]),
  );
  const versionsByKey = new Map(
    catalogueMeals.map((meal) => [meal.catalogueMealId, meal.catalogueVersion]),
  );
  const proteinCategoriesByKey = new Map(
    candidates.map((candidate) => [candidate.key, candidate.proteinCategory]),
  );
  return selectMealPlanCandidates(candidates, {
    numberOfMeals,
    ingredientsToUse: ingredientsToUse.map(planIngredientKey),
    retainedCandidates: retainedMealIds.flatMap((id) => {
      const candidate = candidatesByKey.get(id);
      if (!candidate) return [];
      // A current revision cannot prove ingredient facts about a pinned older one.
      const revisionChanged = retainedMealChoices.some(
        (choice) =>
          choice.catalogueMealId === id &&
          choice.catalogueVersion !== versionsByKey.get(id),
      );
      return [
        {
          ...candidate,
          ingredientKeys: revisionChanged ? [] : candidate.ingredientKeys,
          reuseIngredientKeys: revisionChanged
            ? []
            : candidate.reuseIngredientKeys,
        },
      ];
    }),
    excludedCandidateKeys: excludedMealIds,
    recentPlans: recentPlanMealIds.map((candidateKeys) => ({
      candidateKeys,
      proteinCategories: candidateKeys.flatMap((candidateKey) => {
        const proteinCategory = proteinCategoriesByKey.get(candidateKey);
        return proteinCategory === undefined ? [] : [proteinCategory];
      }),
    })),
    prioritiseSavedRecipes: catalogueMeals.some((meal) => meal.isSaved),
    variationKey,
  }).map((decision) => decision.candidateKey);
}

function requireCatalogueMeals(
  meals: readonly CatalogueMealReference[],
): ReadonlyMap<string, number> {
  const versions = new Map<string, number>();
  for (const meal of meals) {
    requireMealId(meal.catalogueMealId);
    requirePositiveWholeNumber(meal.catalogueVersion, "Catalogue meal version");
    if (versions.has(meal.catalogueMealId)) {
      throw new Error("Catalogue meal IDs must be unique.");
    }
    versions.set(meal.catalogueMealId, meal.catalogueVersion);
  }
  if (versions.size === 0) throw new Error("The catalogue must not be empty.");
  return versions;
}

function requireEmptySlotIndexes(indexes: readonly number[], planDays: number) {
  const emptySlots = new Set<number>();
  for (const index of indexes) {
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= planDays ||
      emptySlots.has(index)
    ) {
      throw new Error("Empty slot indexes must be unique days in the plan.");
    }
    emptySlots.add(index);
  }
  return emptySlots;
}

function readClaim(
  input: unknown,
  acceptedAt: number | undefined,
  updatedAt: number,
): GuestPlanClaim | undefined | null {
  if (input === undefined) return undefined;
  if (acceptedAt === undefined || !isRecord(input)) return null;
  if (typeof input.key !== "string" || !isGuestClaimKey(input.key)) return null;
  if (!isTimestamp(input.requestedAt) || input.requestedAt > updatedAt) {
    return null;
  }

  const completedAt = readOptionalTimestamp(input.completedAt);
  if (
    completedAt === null ||
    (completedAt !== undefined &&
      (completedAt < input.requestedAt || completedAt > updatedAt))
  ) {
    return null;
  }

  return {
    key: input.key,
    requestedAt: input.requestedAt,
    ...(typeof input.requestedAsGuest === "boolean"
      ? { requestedAsGuest: input.requestedAsGuest }
      : {}),
    ...(completedAt === undefined ? {} : { completedAt }),
  };
}

function readOptionalTimestamp(value: unknown) {
  if (value === undefined) return undefined;
  return isTimestamp(value) ? value : null;
}

function requireCatalogueMealIds(catalogueMealIds: readonly string[]) {
  if (catalogueMealIds.length === 0) {
    throw new Error("At least one catalogue meal is required.");
  }
  for (const id of catalogueMealIds) requireMealId(id);
  if (new Set(catalogueMealIds).size !== catalogueMealIds.length) {
    throw new Error("Catalogue meal IDs must be unique.");
  }
}

function requireMealId(value: string) {
  const length = value.trim().length;
  if (length === 0 || length > RECIPE_LIMITS.catalogueMealId) {
    throw new Error("Catalogue meal ID is invalid.");
  }
}

function requireClaimKey(value: string) {
  if (!isGuestClaimKey(value)) throw new Error("Claim key is invalid.");
}

export function isGuestClaimKey(value: string) {
  return (
    value.length >= minimumClaimKeyLength &&
    value.length <= maximumClaimKeyLength &&
    claimKeyPattern.test(value)
  );
}

function requirePlanDate(value: string) {
  if (!isPlanDate(value)) throw new Error("Plan date must use YYYY-MM-DD.");
}

function formatPlanDate(date: Date) {
  return [
    date.getUTCFullYear().toString().padStart(4, "0"),
    (date.getUTCMonth() + 1).toString().padStart(2, "0"),
    date.getUTCDate().toString().padStart(2, "0"),
  ].join("-");
}

function requirePositiveWholeNumber(value: number, label: string) {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${label} must be a positive whole number.`);
  }
}

function requireTimestamp(value: number, label: string) {
  if (!isTimestamp(value)) {
    throw new Error(`${label} must be a non-negative timestamp.`);
  }
}

function isTimestamp(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Record individual rejection only; bulk alternatives and free-day setup are not dislikes. */
function withDismissedMeal(
  previous: GuestDraft,
  next: GuestDraft,
  date: string,
): GuestDraft {
  const oldMeal = previous.mealChoices.find(
    (choice) => choice.date === date,
  )?.catalogueMealId;
  const nextMeal = next.mealChoices.find(
    (choice) => choice.date === date,
  )?.catalogueMealId;
  if (!oldMeal || oldMeal === nextMeal) return next;
  const entries = next.dismissedMeals ?? [];
  return {
    ...next,
    dismissedMeals: [
      ...entries.filter(
        (entry) => entry.date !== date || entry.catalogueMealId !== oldMeal,
      ),
      { date, catalogueMealId: oldMeal },
    ].slice(-100),
  };
}
