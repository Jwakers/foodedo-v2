import type { PlanIngredient } from "@/lib/domain/ingredient-helpers";
import type { MealPreferenceSignals } from "@/lib/domain/meal-selection-signals";
import type { SavedPlanMealChoice } from "@/features/plan/saved-plan-meal-choices";
import { clearPendingPrePlanSetup } from "@/features/plan/pre-plan-setup-store";
import {
  acceptGuestPlan,
  cancelGuestPlanClaim,
  chooseGuestPlanMeal,
  clearGuestPlanMeal,
  countPlannedGuestMeals,
  createGuestDraft,
  extendGuestPlanByOneDay,
  GUEST_PLAN_DAYS,
  GUEST_DRAFT_SCHEMA_VERSION,
  guestDraftMatchesSavedPlan,
  isPlanDays,
  type PlanDays,
  readGuestDraft,
  rebaseGuestPlanStartDate,
  requestGuestPlanClaim,
  setGuestPlanMeal,
  setGuestMealServings,
  shuffleGuestPlan,
  type GuestDraft,
} from "@/lib/domain/guest-draft";
import { RECIPE_LIMITS, catalogueMealReferenceKey } from "@/lib/domain/recipes";
import type { ProteinCategory } from "@/lib/domain/recipes";
import { tomorrowPlanDate } from "@/lib/domain/plan-display";
import {
  createIndexedDbGuestDraftStore,
  type GuestDraftStore,
} from "@/lib/platform/guest-draft-store";

export type CatalogueSelectionSignal = MealPreferenceSignals & {
  catalogueMealId: string;
  isSaved: boolean;
};

export type GuestCatalogueContract = {
  currentMeals: readonly (MealPreferenceSignals & {
    catalogueMealId: string;
    catalogueVersion: number;
    proteinCategory?: ProteinCategory;
    isSaved?: boolean;
    reuseIngredientKeys?: readonly string[];
    ingredientKeys?: readonly string[];
  })[];
  /** Current public choices for explicit manual selection, including warnings. */
  selectableMeals?: GuestCatalogueContract["currentMeals"];
  readableMeals: readonly {
    catalogueMealId: string;
    catalogueVersion: number;
  }[];
};

function withSelectedCatalogueReference(
  catalogue: GuestCatalogueContract,
  catalogueMealId: string,
  catalogueVersion: number,
): GuestCatalogueContract {
  if (
    !catalogue.currentMeals.some(
      (meal) => meal.catalogueMealId === catalogueMealId,
    )
  ) {
    throw new Error("That meal is not in this catalogue.");
  }
  const selected = catalogue.currentMeals.find(
    (meal) => meal.catalogueMealId === catalogueMealId,
  )!;
  return {
    ...catalogue,
    currentMeals: [
      { ...selected, catalogueVersion },
      ...catalogue.currentMeals.filter(
        (meal) => meal.catalogueMealId !== catalogueMealId,
      ),
    ],
    readableMeals: [
      { ...selected, catalogueVersion },
      ...catalogue.readableMeals.filter(
        (meal) =>
          meal.catalogueMealId !== catalogueMealId ||
          meal.catalogueVersion !== catalogueVersion,
      ),
    ],
  };
}

function catalogueForMealReference(
  catalogue: GuestCatalogueContract,
  catalogueMealId: string,
  catalogueVersion?: number,
  allowManualChoice = false,
): GuestCatalogueContract {
  const choices = allowManualChoice
    ? (catalogue.selectableMeals ?? catalogue.currentMeals)
    : catalogue.currentMeals;
  const currentReference = choices.find(
    (meal) => meal.catalogueMealId === catalogueMealId,
  );
  if (currentReference === undefined) {
    throw new Error("That meal is not in this catalogue.");
  }
  if (
    catalogueVersion === undefined ||
    catalogueVersion === currentReference.catalogueVersion
  ) {
    if (
      catalogue.currentMeals.some(
        (meal) => meal.catalogueMealId === catalogueMealId,
      )
    )
      return catalogue;
  }
  return withSelectedCatalogueReference(
    {
      ...catalogue,
      currentMeals: [
        currentReference,
        ...catalogue.currentMeals.filter(
          (meal) => meal.catalogueMealId !== catalogueMealId,
        ),
      ],
    },
    catalogueMealId,
    catalogueVersion ?? currentReference.catalogueVersion,
  );
}

const missingDraftMessage = "There is no guest plan on this device to update.";

function guestDraftStore(): GuestDraftStore {
  return createIndexedDbGuestDraftStore();
}

function parseGuestDraft(
  raw: unknown,
  catalogue: GuestCatalogueContract,
): GuestDraft | null {
  return readGuestDraft(raw, {
    catalogueMeals: catalogue.readableMeals,
  });
}

export async function readStoredGuestPlanDraftMealReferences(
  store: GuestDraftStore = guestDraftStore(),
): Promise<Array<{
  catalogueMealId: string;
  catalogueVersion: number;
}> | null> {
  return storedGuestPlanDraftMealReferences(await store.read());
}

function storedGuestPlanDraftMealReferences(raw: unknown) {
  if (typeof raw !== "object" || raw === null) return null;
  const legacyVersion = Reflect.get(raw, "catalogueVersion");
  const choices = Reflect.get(raw, "mealChoices");
  if (!Array.isArray(choices) || choices.length > GUEST_PLAN_DAYS) return null;

  const references = new Map<
    string,
    { catalogueMealId: string; catalogueVersion: number }
  >();
  for (const choice of choices) {
    if (typeof choice !== "object" || choice === null) return null;
    const catalogueMealId = Reflect.get(choice, "catalogueMealId");
    if (catalogueMealId === null) continue;
    const ownVersion = Reflect.get(choice, "catalogueVersion");
    const catalogueVersion =
      typeof ownVersion === "number" ? ownVersion : legacyVersion;
    if (
      typeof catalogueMealId !== "string" ||
      catalogueMealId.trim().length === 0 ||
      catalogueMealId.length > RECIPE_LIMITS.catalogueMealId ||
      typeof catalogueVersion !== "number" ||
      !Number.isInteger(catalogueVersion) ||
      catalogueVersion < 1
    ) {
      return null;
    }
    references.set(
      catalogueMealReferenceKey({ catalogueMealId, catalogueVersion }),
      { catalogueMealId, catalogueVersion },
    );
  }
  return [...references.values()];
}

/** Validate one stored snapshot without hydrating its historical recipe images. */
export async function readStoredGuestPlanDraft(
  store: GuestDraftStore = guestDraftStore(),
): Promise<GuestDraft | null> {
  const raw = await store.read();
  const references = storedGuestPlanDraftMealReferences(raw);
  if (!references?.length) return null;
  return readGuestDraft(raw, { catalogueMeals: references });
}

export async function readCurrentGuestPlanDraft(
  catalogue: GuestCatalogueContract,
  store: GuestDraftStore = guestDraftStore(),
): Promise<GuestDraft | null> {
  return parseGuestDraft(await store.read(), catalogue);
}

/** Read-only load for plan review. Does not rewrite storage. */
export async function loadGuestPlanDraftForReview(
  catalogue: GuestCatalogueContract,
  store: GuestDraftStore = guestDraftStore(),
): Promise<GuestDraft | null> {
  return readCurrentGuestPlanDraft(catalogue, store);
}

/**
 * Returns the current local guest draft, creating one when missing or invalid.
 * New plans contain one automatic meal for each requested day.
 */
export async function ensureGuestPlanDraft({
  catalogue,
  now = Date.now(),
  planStartDate = tomorrowPlanDate(),
  planDays = GUEST_PLAN_DAYS,
  servings = 4,
  store = guestDraftStore(),
}: {
  catalogue: GuestCatalogueContract;
  now?: number;
  planStartDate?: string;
  planDays?: PlanDays;
  servings?: number;
  store?: GuestDraftStore;
}): Promise<GuestDraft> {
  const catalogueMeals = catalogue.currentMeals;
  return store.runMutation((raw) => {
    const existing = parseGuestDraft(raw, catalogue);
    if (existing) return { draft: existing, write: false };

    return {
      draft: createGuestDraft({
        planStartDate,
        planDays,
        servings,
        catalogueMeals,
        now,
      }),
      write: true,
    };
  });
}

/** Starts a pre-plan draft from the settings the user just applied. */
export async function beginConfiguredGuestPlanDraft({
  ingredientsToUse,
  reviewSource,
  catalogue,
  planStartDate,
  planDays,
  servings,
  selectionSignals = [],
  preferredCatalogueMealIds = [],
  recentPlanMealIds = [],
  firstCatalogueMealId,
  now = Date.now(),
  store = guestDraftStore(),
}: {
  ingredientsToUse?: PlanIngredient[];
  reviewSource?: GuestDraft["reviewSource"];
  catalogue: GuestCatalogueContract;
  planStartDate: string;
  planDays: PlanDays;
  servings: number;
  selectionSignals?: readonly CatalogueSelectionSignal[];
  preferredCatalogueMealIds?: readonly string[];
  recentPlanMealIds?: readonly (readonly string[])[];
  firstCatalogueMealId?: string;
  now?: number;
  store?: GuestDraftStore;
}): Promise<GuestDraft> {
  const catalogueMeals = applySelectionSignals(
    catalogue.currentMeals,
    selectionSignals,
    preferredCatalogueMealIds,
  );
  return store.runMutation(() => {
    return {
      draft: {
        ...createGuestDraft({
          ingredientsToUse,
          planStartDate,
          planDays,
          servings,
          catalogueMeals,
          recentPlanMealIds,
          firstCatalogueMealId,
          now,
        }),
        ...(reviewSource ? { reviewSource } : {}),
      },
      write: true,
    };
  });
}

/** Explicit recipe-page creation: one chosen meal, remaining slots empty.
 * A draft created in another tab while confirmation was open is preserved. */
export async function createGuestPlanDraftWithMeal({
  catalogue,
  catalogueMealId,
  catalogueVersion,
  planStartDate,
  planDays = GUEST_PLAN_DAYS,
  servings = 4,
  reviewSource,
  now = Date.now(),
  store = guestDraftStore(),
}: {
  catalogue: GuestCatalogueContract;
  catalogueMealId: string;
  catalogueVersion: number;
  planStartDate: string;
  planDays?: PlanDays;
  servings?: number;
  reviewSource?: GuestDraft["reviewSource"];
  now?: number;
  store?: GuestDraftStore;
}): Promise<GuestDraft> {
  const selected = catalogueForMealReference(
    catalogue,
    catalogueMealId,
    catalogueVersion,
    true,
  );
  return store.runMutation((raw) => {
    // Another tab can create a valid draft using a revision absent from this
    // tab's loaded catalogue. Validate its own references before replacing it.
    const references = storedGuestPlanDraftMealReferences(raw);
    const existing =
      references === null
        ? null
        : readGuestDraft(raw, { catalogueMeals: references });
    if (existing && existing.claim?.completedAt === undefined)
      throw new Error(
        "This draft changed. Reopen Plan this meal to review it.",
      );
    const draft = createGuestDraft({
      catalogueMeals: selected.currentMeals,
      planStartDate,
      planDays,
      servings,
      now,
      firstCatalogueMealId: catalogueMealId,
      emptySlotIndexes: Array.from(
        { length: planDays - 1 },
        (_, index) => index + 1,
      ),
    });
    return {
      draft: { ...draft, ...(reviewSource ? { reviewSource } : {}) },
      write: true,
    };
  });
}

/** Starts a fresh configured week with the chosen meal on its first day. */
export async function beginGuestPlanDraftWithMeal({
  catalogueMealId,
  catalogueVersion,
  selectionSignals = [],
  preferredCatalogueMealIds = [],
  ...options
}: Parameters<typeof beginConfiguredGuestPlanDraft>[0] & {
  catalogueMealId: string;
  catalogueVersion?: number;
}): Promise<GuestDraft> {
  const selectedCatalogue = catalogueForMealReference(
    options.catalogue,
    catalogueMealId,
    catalogueVersion,
  );
  return beginConfiguredGuestPlanDraft({
    ...options,
    catalogue: selectedCatalogue,
    selectionSignals,
    preferredCatalogueMealIds: [catalogueMealId, ...preferredCatalogueMealIds],
    firstCatalogueMealId: catalogueMealId,
  });
}

/**
 * Opens the replacement-plan workflow with tomorrow as its fixed start date.
 * An editable draft keeps its meal choices and is moved to tomorrow when the
 * calendar date changes. An accepted draft represents an earlier save attempt
 * and is replaced with a fresh plan.
 */
export async function beginNextGuestPlanDraft({
  ingredientsToUse,
  reviewSource,
  catalogue,
  selectionSignals = [],
  preferredCatalogueMealIds = [],
  recentPlanMealIds = [],
  now = Date.now(),
  planStartDate = tomorrowPlanDate(),
  planDays = GUEST_PLAN_DAYS,
  servings = 4,
  store = guestDraftStore(),
}: {
  ingredientsToUse?: PlanIngredient[];
  reviewSource?: GuestDraft["reviewSource"];
  catalogue: GuestCatalogueContract;
  selectionSignals?: readonly CatalogueSelectionSignal[];
  preferredCatalogueMealIds?: readonly string[];
  recentPlanMealIds?: readonly (readonly string[])[];
  now?: number;
  planStartDate?: string;
  planDays?: PlanDays;
  servings?: number;
  store?: GuestDraftStore;
}): Promise<GuestDraft> {
  const catalogueMeals = applySelectionSignals(
    catalogue.currentMeals,
    selectionSignals,
    preferredCatalogueMealIds,
  );
  return store.runMutation((raw) => {
    const existing = parseGuestDraft(raw, catalogue);
    if (
      existing !== null &&
      existing.acceptedAt === undefined &&
      JSON.stringify(existing.reviewSource) === JSON.stringify(reviewSource) &&
      existing.planDays === planDays &&
      existing.servings === servings &&
      JSON.stringify(existing.ingredientsToUse ?? []) ===
        JSON.stringify(ingredientsToUse ?? [])
    ) {
      const rebased = rebaseGuestPlanStartDate(existing, planStartDate, now);
      const repaired = fillLegacyGeneratedFreeDay(rebased, catalogueMeals, now);
      return { draft: repaired, write: repaired !== existing };
    }

    return {
      draft: {
        ...createGuestDraft({
          ingredientsToUse,
          planStartDate,
          planDays,
          servings,
          catalogueMeals,
          now,
          recentPlanMealIds,
        }),
        ...(reviewSource ? { reviewSource } : {}),
      },
      write: true,
    };
  });
}

/**
 * Repair the one unedited draft shape produced by the retired automatic
 * free-day policy. User-cleared or otherwise edited free days remain intact.
 */
function fillLegacyGeneratedFreeDay(
  draft: GuestDraft,
  catalogueMeals: GuestCatalogueContract["currentMeals"],
  now: number,
): GuestDraft {
  const legacyFreeChoice = draft.mealChoices[2];
  if (
    draft.updatedAt !== draft.createdAt ||
    legacyFreeChoice === undefined ||
    legacyFreeChoice.catalogueMealId !== null ||
    draft.mealChoices.filter((choice) => choice.catalogueMealId === null)
      .length !== 1
  ) {
    return draft;
  }

  return chooseGuestPlanMeal(draft, legacyFreeChoice.date, catalogueMeals, now);
}

/**
 * Opens a fully editable replacement for the active plan's existing date
 * window. The structure stays intact: deliberate free days remain free while
 * occupied slots receive different meals. Saving the reviewed draft is the
 * only point that replaces the active plan.
 */
export async function beginReplannedGuestPlanDraft({
  catalogue,
  planStartDate,
  currentMealChoices,
  occupiedDates,
  servings,
  selectionSignals = [],
  preferredCatalogueMealIds = [],
  recentPlanMealIds = [],
  now = Date.now(),
  store = guestDraftStore(),
}: {
  catalogue: GuestCatalogueContract;
  planStartDate: string;
  currentMealChoices: ReadonlyArray<SavedPlanMealChoice>;
  occupiedDates: readonly string[];
  servings: number;
  selectionSignals?: readonly CatalogueSelectionSignal[];
  preferredCatalogueMealIds?: readonly string[];
  recentPlanMealIds?: readonly (readonly string[])[];
  now?: number;
  store?: GuestDraftStore;
}): Promise<GuestDraft> {
  const catalogueMeals = applySelectionSignals(
    catalogue.currentMeals,
    selectionSignals,
    preferredCatalogueMealIds,
  );
  const catalogueMealIds = catalogueMeals.map((meal) => meal.catalogueMealId);
  const planDays = isPlanDays(currentMealChoices.length)
    ? currentMealChoices.length
    : GUEST_PLAN_DAYS;
  const occupiedDateSet = new Set(occupiedDates);
  const intentionalFreeDayIndexes = currentMealChoices.flatMap(
    (choice, index) => (occupiedDateSet.has(choice.date) ? [] : [index]),
  );
  return store.runMutation((raw) => {
    const existing = parseGuestDraft(raw, catalogue);
    const hasEditableDraft =
      existing !== null &&
      existing.acceptedAt === undefined &&
      existing.planDays === planDays &&
      existing.servings === servings &&
      countPlannedGuestMeals(existing) > 0;
    if (
      hasEditableDraft &&
      existing.planStartDate === planStartDate &&
      !guestDraftMatchesSavedPlan(existing, currentMealChoices)
    ) {
      return { draft: existing, write: false };
    }

    const baseDraft = hasEditableDraft
      ? rebaseGuestPlanStartDate(existing, planStartDate, now)
      : createGuestDraft({
          planStartDate,
          planDays,
          servings,
          catalogueMeals,
          now,
          emptySlotIndexes: intentionalFreeDayIndexes,
          recentPlanMealIds,
        });
    let replanned = {
      ...baseDraft,
      mealChoices: baseDraft.mealChoices.map((choice) => {
        const override = currentMealChoices.find(
          (current) => current.date === choice.date,
        )?.servingsOverride;
        return choice.catalogueMealId !== null && override !== undefined
          ? { ...choice, servingsOverride: override }
          : choice;
      }),
    };
    for (let variant = 0; variant < catalogueMealIds.length; variant += 1) {
      replanned = shuffleGuestPlan(
        replanned,
        catalogueMeals,
        now,
        recentPlanMealIds,
      );
      if (!guestDraftMatchesSavedPlan(replanned, currentMealChoices)) break;
    }
    if (guestDraftMatchesSavedPlan(replanned, currentMealChoices)) {
      throw new Error("The catalogue could not produce a different plan.");
    }

    return { draft: replanned, write: true };
  });
}

export async function shuffleCurrentGuestPlanDraft({
  catalogue,
  now = Date.now(),
  store = guestDraftStore(),
}: {
  catalogue: GuestCatalogueContract;
  now?: number;
  store?: GuestDraftStore;
}): Promise<GuestDraft> {
  const catalogueMeals = catalogue.currentMeals;
  return store.runMutation((raw) => {
    const existing =
      parseGuestDraft(raw, catalogue) ??
      createGuestDraft({
        planStartDate: tomorrowPlanDate(),
        catalogueMeals,
        now,
      });
    const shuffled = shuffleGuestPlan(existing, catalogueMeals, now);
    return { draft: shuffled, write: true };
  });
}

export async function updateGuestMealServings({
  catalogue,
  expectedDraft,
  date,
  servingsOverride,
  now = Date.now(),
  store = guestDraftStore(),
}: {
  catalogue: GuestCatalogueContract;
  expectedDraft?: GuestDraft;
  date: string;
  servingsOverride: number | null;
  now?: number;
  store?: GuestDraftStore;
}): Promise<GuestDraft> {
  return store.runMutation((raw) => {
    const existing = parseGuestDraft(raw, catalogue);
    if (!existing) throw new Error(missingDraftMessage);
    if (expectedDraft && !isSameDraftRevision(existing, expectedDraft))
      throw new Error(
        "This draft changed. Review the latest week before editing it.",
      );
    const draft = setGuestMealServings(existing, date, servingsOverride, now);
    return { draft, write: draft !== existing };
  });
}

export async function removeGuestPlanMeal({
  catalogue,
  date,
  now = Date.now(),
  store = guestDraftStore(),
}: {
  catalogue: GuestCatalogueContract;
  date: string;
  now?: number;
  store?: GuestDraftStore;
}): Promise<GuestDraft> {
  return store.runMutation((raw) => {
    const existing = parseGuestDraft(raw, catalogue);
    if (!existing) {
      throw new Error(missingDraftMessage);
    }

    return {
      draft: clearGuestPlanMeal(existing, date, now),
      write: true,
    };
  });
}

export async function replaceGuestPlanMeal({
  catalogue,
  expectedDraft,
  date,
  catalogueMealId,
  catalogueVersion,
  now = Date.now(),
  store = guestDraftStore(),
}: {
  catalogue: GuestCatalogueContract;
  expectedDraft?: GuestDraft;
  date: string;
  catalogueMealId: string;
  catalogueVersion?: number;
  now?: number;
  store?: GuestDraftStore;
}): Promise<GuestDraft> {
  const selectedCatalogue = catalogueForMealReference(
    catalogue,
    catalogueMealId,
    catalogueVersion,
    true,
  );
  const catalogueMeals = selectedCatalogue.currentMeals;
  return store.runMutation((raw) => {
    const existing = parseGuestDraft(raw, selectedCatalogue);
    if (!existing) {
      throw new Error(missingDraftMessage);
    }

    if (expectedDraft && !isSameDraftRevision(existing, expectedDraft))
      throw new Error(
        "This draft changed. Review the latest week before editing it.",
      );
    const next = setGuestPlanMeal(
      existing,
      date,
      catalogueMealId,
      catalogueMeals,
      now,
    );

    return {
      draft: next,
      write: next !== existing,
    };
  });
}

export async function chooseGuestPlanMealForDate({
  catalogue,
  date,
  now = Date.now(),
  store = guestDraftStore(),
}: {
  catalogue: GuestCatalogueContract;
  date: string;
  now?: number;
  store?: GuestDraftStore;
}): Promise<GuestDraft> {
  const catalogueMeals = catalogue.currentMeals;
  return store.runMutation((raw) => {
    const existing = parseGuestDraft(raw, catalogue);
    if (!existing) {
      throw new Error(missingDraftMessage);
    }

    return {
      draft: chooseGuestPlanMeal(existing, date, catalogueMeals, now),
      write: true,
    };
  });
}

export async function extendCurrentGuestPlanDraft({
  catalogue,
  expectedDraft,
  catalogueMealId,
  catalogueVersion,
  now = Date.now(),
  store = guestDraftStore(),
}: {
  catalogue: GuestCatalogueContract;
  expectedDraft?: GuestDraft;
  catalogueMealId?: string;
  catalogueVersion?: number;
  now?: number;
  store?: GuestDraftStore;
}): Promise<GuestDraft> {
  const selectedCatalogue =
    catalogueMealId === undefined
      ? catalogue
      : catalogueForMealReference(
          catalogue,
          catalogueMealId,
          catalogueVersion,
          true,
        );
  const catalogueMeals = selectedCatalogue.currentMeals;
  return store.runMutation((raw) => {
    const existing = parseGuestDraft(raw, selectedCatalogue);
    if (!existing) {
      throw new Error(missingDraftMessage);
    }

    if (expectedDraft && !isSameDraftRevision(existing, expectedDraft))
      throw new Error(
        "This draft changed. Review the latest week before editing it.",
      );
    return {
      draft: extendGuestPlanByOneDay(
        existing,
        catalogueMeals,
        now,
        catalogueMealId,
      ),
      write: true,
    };
  });
}

/**
 * Accept the local draft and persist a stable claim key before sign-in / claim.
 * Retries keep the first key so Convex claim stays idempotent.
 */
export async function acceptAndPrepareGuestPlanClaim({
  expectedDraft,
  requestedAsGuest,
  catalogue,
  now = Date.now(),
  claimKey = createGuestClaimKey(),
  store = guestDraftStore(),
}: {
  expectedDraft?: GuestDraft;
  requestedAsGuest?: boolean;
  catalogue: GuestCatalogueContract;
  now?: number;
  claimKey?: string;
  store?: GuestDraftStore;
}): Promise<GuestDraft> {
  return store.runMutation((raw) => {
    const existing = parseGuestDraft(raw, catalogue);
    if (!existing) {
      throw new Error(missingDraftMessage);
    }
    if (
      expectedDraft &&
      !isSameDraftRevision(
        {
          ...existing,
          updatedAt: expectedDraft.updatedAt,
          claim: expectedDraft.claim,
        },
        expectedDraft,
      )
    )
      throw new Error(
        "This draft changed. Review the latest week before saving.",
      );
    if (countPlannedGuestMeals(existing) === 0) {
      throw new Error("Save at least one dinner before keeping this plan.");
    }

    const accepted =
      existing.acceptedAt === undefined
        ? acceptGuestPlan(existing, now)
        : existing;
    const prepared = requestGuestPlanClaim(
      accepted,
      claimKey,
      now,
      requestedAsGuest,
    );

    return {
      draft: prepared,
      write: prepared !== existing,
    };
  });
}

export function guestPlanClaimMutationArgs(draft: GuestDraft) {
  if (draft.claim === undefined) {
    throw new Error("There is no plan claim ready to send.");
  }

  return {
    ...(draft.ingredientsToUse?.length
      ? { ingredientsToUse: draft.ingredientsToUse }
      : {}),
    claimKey: draft.claim.key,
    schemaVersion: GUEST_DRAFT_SCHEMA_VERSION,
    planStartDate: draft.planStartDate,
    servings: draft.servings,
    ...(draft.dismissedMeals?.length
      ? { dismissedMeals: draft.dismissedMeals }
      : {}),
    mealChoices: draft.mealChoices.map((choice) => ({
      date: choice.date,
      catalogueMealId: choice.catalogueMealId,
      catalogueVersion: choice.catalogueVersion,
      ...(choice.servingsOverride === undefined
        ? {}
        : { servingsOverride: choice.servingsOverride }),
    })),
  };
}

/** Remove only the exact draft revision acknowledged by Convex. */
export async function clearClaimedGuestPlanDraft({
  catalogue,
  expectedDraft,
  store = guestDraftStore(),
}: {
  catalogue: GuestCatalogueContract;
  expectedDraft: GuestDraft;
  store?: GuestDraftStore;
}): Promise<boolean> {
  const cleared = await store.clearIf((raw) => {
    const current = parseGuestDraft(raw, catalogue);
    return current !== null && isSameDraftRevision(current, expectedDraft);
  });
  if (cleared) clearPendingPrePlanSetup(store.key);
  return cleared;
}

/** Stop automatic claim retries while preserving every local plan choice. */
export async function cancelPendingGuestPlanClaim({
  catalogue,
  expectedDraft,
  now = Date.now(),
  store = guestDraftStore(),
}: {
  catalogue: GuestCatalogueContract;
  expectedDraft: GuestDraft;
  now?: number;
  store?: GuestDraftStore;
}): Promise<void> {
  await store.runMutation((raw) => {
    const existing = parseGuestDraft(raw, catalogue);
    if (!existing) {
      throw new Error(missingDraftMessage);
    }
    if (!isSameDraftRevision(existing, expectedDraft)) {
      return { draft: existing, write: false };
    }

    const cancelled = cancelGuestPlanClaim(existing, now);
    return {
      draft: cancelled,
      write: cancelled !== existing,
    };
  });
}

function isSameDraftRevision(
  current: GuestDraft,
  expected: GuestDraft,
): boolean {
  if (
    current.createdAt !== expected.createdAt ||
    current.servings !== expected.servings ||
    JSON.stringify(current.ingredientsToUse ?? []) !==
      JSON.stringify(expected.ingredientsToUse ?? []) ||
    JSON.stringify(current.reviewSource) !==
      JSON.stringify(expected.reviewSource) ||
    current.schemaVersion !== expected.schemaVersion ||
    current.planStartDate !== expected.planStartDate ||
    current.updatedAt !== expected.updatedAt ||
    current.claim?.key !== expected.claim?.key ||
    current.mealChoices.length !== expected.mealChoices.length
  ) {
    return false;
  }

  return current.mealChoices.every((choice, index) => {
    const expectedChoice = expected.mealChoices[index];
    return (
      expectedChoice !== undefined &&
      choice.date === expectedChoice.date &&
      choice.catalogueMealId === expectedChoice.catalogueMealId &&
      choice.catalogueVersion === expectedChoice.catalogueVersion &&
      choice.servingsOverride === expectedChoice.servingsOverride
    );
  });
}

export function createGuestClaimKey() {
  return crypto.randomUUID();
}

function applySelectionSignals(
  meals: GuestCatalogueContract["currentMeals"],
  signals: readonly CatalogueSelectionSignal[],
  preferredIds: readonly string[],
): GuestCatalogueContract["currentMeals"] {
  const byId = new Map(
    signals.map((signal) => [signal.catalogueMealId, signal]),
  );
  const preferred = new Set(preferredIds);
  return meals.map((meal) => {
    const signal = byId.get(meal.catalogueMealId);
    return {
      ...meal,
      ...signal,
      isSaved: preferred.has(meal.catalogueMealId),
      savedByMemberKeys: preferred.has(meal.catalogueMealId)
        ? signal?.savedByMemberKeys
        : [],
    };
  });
}
