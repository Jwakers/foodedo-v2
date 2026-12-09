import { createServingSaveQueue } from "../../src/features/plan/serving-save-queue";
import { expect, test } from "@playwright/test";
import {
  beginGuestPlanDraftWithMeal,
  createGuestPlanDraftWithMeal,
  beginNextGuestPlanDraft,
  beginReplannedGuestPlanDraft,
  ensureGuestPlanDraft,
  extendCurrentGuestPlanDraft,
  acceptAndPrepareGuestPlanClaim,
  cancelPendingGuestPlanClaim,
  chooseGuestPlanMealForDate,
  clearClaimedGuestPlanDraft,
  guestPlanClaimMutationArgs,
  removeGuestPlanMeal,
  updateGuestMealServings,
  readStoredGuestPlanDraft,
  replaceGuestPlanMeal,
  shuffleCurrentGuestPlanDraft,
} from "../../src/features/plan/guest-plan-draft";
import {
  acceptGuestPlan,
  countPlannedGuestMeals,
  createGuestDraft,
  shuffleGuestPlan,
  readGuestDraft,
  rebaseGuestPlanStartDate,
  guestDraftMatchesSavedPlan,
  type GuestDraft,
} from "../../src/lib/domain/guest-draft";
import type {
  GuestDraftMutationResult,
  GuestDraftStore,
} from "../../src/lib/platform/guest-draft-store";

const catalogueMealIds = Array.from(
  { length: 30 },
  (_, index) => `meal-${index + 1}`,
);
const catalogueFixture = {
  meals: catalogueMealIds.map((id) => ({ id, version: 2 })),
};
const catalogueMeals = catalogueFixture.meals.map((meal) => ({
  catalogueMealId: meal.id,
  catalogueVersion: meal.version,
}));
const catalogue = {
  currentMeals: catalogueMeals,
  readableMeals: catalogueMeals,
};

function createMemoryStore(
  initial: GuestDraft | null = null,
  {
    readDelayMs = 0,
  }: {
    readDelayMs?: number;
  } = {},
): GuestDraftStore & { writes: number } {
  let draft: GuestDraft | null = initial;
  let mutationTail: Promise<void> = Promise.resolve();
  const store: GuestDraftStore & { writes: number } = {
    writes: 0,
    async read() {
      const snapshot = draft;
      if (readDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, readDelayMs));
      }
      return snapshot;
    },
    async write(next) {
      draft = next;
      store.writes += 1;
    },
    async clear() {
      draft = null;
    },
    async clearIf(predicate) {
      if (!predicate(draft)) return false;
      draft = null;
      return true;
    },
    runMutation(mutate) {
      const run = mutationTail.then(async () => {
        if (readDelayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, readDelayMs));
        }
        const result: GuestDraftMutationResult = mutate(draft);
        if (result.write) {
          draft = result.draft;
          store.writes += 1;
        }
        return result.draft;
      });
      mutationTail = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
  };
  return store;
}

test("serializes concurrent meal removals so both clears persist", async () => {
  const seed = createGuestDraft({
    planStartDate: "2026-08-29",
    catalogueMeals,
    now: 100,
  });
  const store = createMemoryStore(seed, { readDelayMs: 20 });
  const before = countPlannedGuestMeals(seed);

  const [first, second] = await Promise.all([
    removeGuestPlanMeal({ catalogue, date: "2026-08-29", now: 200, store }),
    removeGuestPlanMeal({ catalogue, date: "2026-08-30", now: 300, store }),
  ]);

  expect(countPlannedGuestMeals(first)).toBe(before - 1);
  expect(countPlannedGuestMeals(second)).toBe(before - 2);
  expect(
    second.mealChoices.filter((choice) => choice.catalogueMealId === null),
  ).toHaveLength(2);
  expect(
    second.mealChoices.find((choice) => choice.date === "2026-08-29")
      ?.catalogueMealId,
  ).toBeNull();
  expect(
    second.mealChoices.find((choice) => choice.date === "2026-08-30")
      ?.catalogueMealId,
  ).toBeNull();
});

test("serializes shuffle after remove against the latest snapshot", async () => {
  const seed = createGuestDraft({
    planStartDate: "2026-08-29",
    catalogueMeals,
    now: 100,
  });
  const store = createMemoryStore(seed, { readDelayMs: 20 });

  const [, shuffled] = await Promise.all([
    removeGuestPlanMeal({ catalogue, date: "2026-08-29", now: 200, store }),
    shuffleCurrentGuestPlanDraft({ catalogue, now: 300, store }),
  ]);

  // Shuffle preserves the deliberately cleared day without introducing another.
  expect(
    shuffled.mealChoices.find((choice) => choice.date === "2026-08-29")
      ?.catalogueMealId,
  ).toBeNull();
  expect(countPlannedGuestMeals(shuffled)).toBe(
    countPlannedGuestMeals(seed) - 1,
  );
});

test("ensure still creates a draft when storage is empty", async () => {
  const store = createMemoryStore(null);
  const draft = await ensureGuestPlanDraft({
    catalogue,
    now: 100,
    planStartDate: "2026-08-29",
    store,
  });

  expect(draft.planStartDate).toBe("2026-08-29");
  expect(draft.mealChoices).toHaveLength(7);
  expect(store.writes).toBe(1);
});

test("adds one trailing draft day at a time and stops at seven", async () => {
  const seed = createGuestDraft({
    planStartDate: "2026-08-29",
    planDays: 5,
    catalogueMeals,
    now: 100,
  });
  const store = createMemoryStore(seed);

  const sixDays = await extendCurrentGuestPlanDraft({
    catalogue,
    now: 200,
    store,
  });
  expect(sixDays.planDays).toBe(6);
  expect(sixDays.mealChoices.slice(0, 5)).toEqual(seed.mealChoices);
  expect(sixDays.mealChoices[5]).toMatchObject({ date: "2026-09-03" });
  expect(
    seed.mealChoices.some(
      (choice) =>
        choice.catalogueMealId === sixDays.mealChoices[5]?.catalogueMealId,
    ),
  ).toBe(false);

  const sevenDays = await extendCurrentGuestPlanDraft({
    catalogue,
    now: 300,
    store,
  });
  expect(sevenDays.planDays).toBe(7);
  expect(sevenDays.mealChoices.slice(0, 6)).toEqual(sixDays.mealChoices);
  expect(sevenDays.mealChoices[6]).toMatchObject({ date: "2026-09-04" });

  await expect(
    extendCurrentGuestPlanDraft({ catalogue, now: 400, store }),
  ).rejects.toThrow("This plan already has seven days.");
  expect(store.writes).toBe(2);
});

test("adds a chosen meal on a new trailing draft day", async () => {
  const seed = createGuestDraft({
    planStartDate: "2026-08-29",
    planDays: 3,
    catalogueMeals,
    now: 100,
  });
  const store = createMemoryStore(seed);

  const extended = await extendCurrentGuestPlanDraft({
    catalogue,
    catalogueMealId: "meal-12",
    catalogueVersion: 1,
    now: 200,
    store,
  });

  expect(extended.mealChoices.slice(0, 3)).toEqual(seed.mealChoices);
  expect(extended.mealChoices[3]).toEqual({
    date: "2026-09-01",
    catalogueMealId: "meal-12",
    catalogueVersion: 1,
  });
  await expect(
    extendCurrentGuestPlanDraft({
      catalogue,
      catalogueMealId: "retired-meal",
      now: 300,
      store,
    }),
  ).rejects.toThrow("That meal is not in this catalogue.");
  expect(store.writes).toBe(1);
});

test("starts a replacement plan tomorrow when no editable draft exists", async () => {
  const store = createMemoryStore(null);

  const next = await beginNextGuestPlanDraft({
    catalogue,
    now: 200,
    planStartDate: "2026-08-29",
    planDays: 4,
    store,
  });

  expect(next.planStartDate).toBe("2026-08-29");
  expect(next.mealChoices).toHaveLength(4);
  expect(
    next.mealChoices.every((choice) => choice.catalogueMealId !== null),
  ).toBe(true);
  expect(next.createdAt).toBe(200);
  expect(store.writes).toBe(1);
});

test("starting another week does not reuse a draft reviewed against an older plan revision", async () => {
  const store = createMemoryStore();
  const options = {
    catalogue,
    planStartDate: "2026-11-01",
    planDays: 4 as const,
    servings: 4,
    store,
  };
  const source = {
    spaceKey: "alice:household",
    planId: "plan-one",
    updatedAt: 1,
  };
  const first = await beginNextGuestPlanDraft({
    ...options,
    reviewSource: source,
    now: 100,
  });
  const resumed = await beginNextGuestPlanDraft({
    ...options,
    reviewSource: source,
    now: 200,
  });
  expect(resumed.createdAt).toBe(first.createdAt);
  const refreshed = await beginNextGuestPlanDraft({
    ...options,
    reviewSource: { ...source, updatedAt: 2 },
    now: 300,
  });
  expect(refreshed.createdAt).toBe(300);
  expect(refreshed.reviewSource?.updatedAt).toBe(2);
});

test("repairs an unedited next-plan draft from the retired automatic free-day policy", async () => {
  const legacyDraft = createGuestDraft({
    planStartDate: "2026-08-29",
    planDays: 4,
    catalogueMeals,
    now: 100,
    emptySlotIndexes: [2],
  });
  const store = createMemoryStore(legacyDraft);

  const repaired = await beginNextGuestPlanDraft({
    catalogue,
    now: 200,
    planStartDate: "2026-08-29",
    planDays: 4,
    store,
  });

  expect(repaired.mealChoices).toHaveLength(4);
  expect(
    repaired.mealChoices.every((choice) => choice.catalogueMealId !== null),
  ).toBe(true);
  expect(repaired.createdAt).toBe(100);
  expect(repaired.updatedAt).toBe(200);
});

test("moves an editable replacement plan to tomorrow without losing choices", async () => {
  const inProgressDraft = createGuestDraft({
    planStartDate: "2026-08-28",
    catalogueMeals,
    now: 100,
    emptySlotIndexes: [0, 2],
  });
  const store = createMemoryStore(inProgressDraft);

  const resumed = await beginNextGuestPlanDraft({
    catalogue,
    now: 200,
    planStartDate: "2026-08-29",
    store,
  });

  expect(resumed.planStartDate).toBe("2026-08-29");
  expect(resumed.mealChoices.map((choice) => choice.catalogueMealId)).toEqual(
    inProgressDraft.mealChoices.map((choice) => choice.catalogueMealId),
  );
  expect(resumed.mealChoices[0]?.date).toBe("2026-08-29");
  expect(resumed.mealChoices[6]?.date).toBe("2026-09-04");
  expect(resumed.createdAt).toBe(100);
  expect(resumed.updatedAt).toBe(200);
  expect(store.writes).toBe(1);
});

test("reuses an editable replacement plan already starting tomorrow", async () => {
  const tomorrowDraft = createGuestDraft({
    planStartDate: "2026-08-29",
    catalogueMeals,
    now: 100,
    emptySlotIndexes: [0, 2],
  });
  const store = createMemoryStore(tomorrowDraft);

  const resumed = await beginNextGuestPlanDraft({
    catalogue,
    now: 200,
    planStartDate: "2026-08-29",
    store,
  });

  expect(resumed).toEqual(tomorrowDraft);
  expect(store.writes).toBe(0);
});

test("starts fresh instead of reopening an already accepted draft", async () => {
  const acceptedDraft = acceptGuestPlan(
    createGuestDraft({
      planStartDate: "2026-08-28",
      catalogueMeals,
      now: 100,
    }),
    150,
  );
  const store = createMemoryStore(acceptedDraft);

  const next = await beginNextGuestPlanDraft({
    catalogue,
    now: 200,
    planStartDate: "2026-08-29",
    store,
  });

  expect(next.planStartDate).toBe("2026-08-29");
  expect(next.acceptedAt).toBeUndefined();
  expect(next.createdAt).toBe(200);
  expect(store.writes).toBe(1);
});

test("replans the active date window with a fresh meal selection", async () => {
  const store = createMemoryStore(null);
  const initial = createGuestDraft({
    planStartDate: "2026-08-20",
    catalogueMeals,
    now: 200,
    emptySlotIndexes: [1, 5],
  });
  // The first generated alternative is this shuffled variant, so the replan
  // must advance again rather than accidentally returning the active plan.
  const active = shuffleGuestPlan(initial, catalogueMeals, 200);
  // A personal recipe has no catalogue ID but still occupies its date.
  const activeChoices = active.mealChoices.map((choice, index) =>
    index === 3 ? { ...choice, catalogueMealId: null } : choice,
  );

  const replanned = await beginReplannedGuestPlanDraft({
    catalogue,
    planStartDate: "2026-08-20",
    currentMealChoices: activeChoices,
    occupiedDates: active.mealChoices.flatMap((choice) =>
      choice.catalogueMealId === null ? [] : [choice.date],
    ),
    servings: 4,
    now: 200,
    store,
  });

  expect(replanned.planStartDate).toBe("2026-08-20");
  expect(replanned.mealChoices).not.toEqual(activeChoices);
  expect(replanned.mealChoices[1]?.catalogueMealId).toBeNull();
  expect(replanned.mealChoices[5]?.catalogueMealId).toBeNull();
  expect(replanned.mealChoices[2]?.catalogueMealId).not.toBeNull();
  expect(replanned.mealChoices[3]?.catalogueMealId).not.toBeNull();
  expect(store.writes).toBe(1);
});

test("resumes an editable replan for the same active date window", async () => {
  const inProgress = createGuestDraft({
    planStartDate: "2026-08-20",
    catalogueMeals,
    now: 100,
    emptySlotIndexes: [1, 4],
  });
  const store = createMemoryStore(inProgress);

  const resumed = await beginReplannedGuestPlanDraft({
    catalogue,
    planStartDate: "2026-08-20",
    currentMealChoices: shuffleGuestPlan(inProgress, catalogueMeals, 150)
      .mealChoices,
    occupiedDates: inProgress.mealChoices.flatMap((choice) =>
      choice.catalogueMealId === null ? [] : [choice.date],
    ),
    servings: 4,
    now: 200,
    store,
  });

  expect(resumed).toEqual(inProgress);
  expect(store.writes).toBe(0);
});

test("refreshes a local draft that still matches the active plan", async () => {
  const active = createGuestDraft({
    planStartDate: "2026-08-20",
    catalogueMeals,
    now: 100,
    emptySlotIndexes: [2],
  });
  const store = createMemoryStore(active);

  const replanned = await beginReplannedGuestPlanDraft({
    catalogue,
    planStartDate: "2026-08-20",
    currentMealChoices: active.mealChoices,
    occupiedDates: active.mealChoices.flatMap((choice) =>
      choice.catalogueMealId === null ? [] : [choice.date],
    ),
    servings: 4,
    now: 200,
    store,
  });

  expect(replanned.mealChoices).not.toEqual(active.mealChoices);
  expect(store.writes).toBe(1);
});

test("remove rejects empty storage without persisting a draft", async () => {
  const store = createMemoryStore(null);

  await expect(
    removeGuestPlanMeal({ catalogue, date: "2026-08-29", now: 200, store }),
  ).rejects.toThrow("There is no guest plan on this device to update.");
  expect(store.writes).toBe(0);
  expect(await store.read()).toBeNull();
});

test("replaces a planned meal with a chosen catalogue recipe", async () => {
  const seed = createGuestDraft({
    planStartDate: "2026-08-29",
    catalogueMeals,
    now: 100,
  });
  const store = createMemoryStore(seed);
  const nextMealId = catalogueMealIds.find(
    (id) => id !== seed.mealChoices[0]?.catalogueMealId,
  );
  expect(nextMealId).toBeTruthy();

  const replaced = await replaceGuestPlanMeal({
    catalogue,
    date: "2026-08-29",
    catalogueMealId: nextMealId!,
    catalogueVersion: 1,
    now: 200,
    store,
  });

  expect(replaced.mealChoices[0]?.catalogueMealId).toBe(nextMealId);
  expect(replaced.mealChoices[0]?.catalogueVersion).toBe(1);
  expect(replaced.updatedAt).toBe(200);
  expect(store.writes).toBe(1);
});

test("replace rejects empty storage without persisting a draft", async () => {
  const store = createMemoryStore(null);

  await expect(
    replaceGuestPlanMeal({
      catalogue,
      date: "2026-08-29",
      catalogueMealId: catalogueMealIds[0]!,
      now: 200,
      store,
    }),
  ).rejects.toThrow("There is no guest plan on this device to update.");
  expect(store.writes).toBe(0);
});

test("starts a configured week with the chosen meal on its first day", async () => {
  const existing = createGuestDraft({
    planStartDate: "2026-08-20",
    catalogueMeals,
    now: 100,
  });
  const store = createMemoryStore(existing);

  const draft = await beginGuestPlanDraftWithMeal({
    catalogue,
    catalogueMealId: "meal-12",
    catalogueVersion: 1,
    planStartDate: "2026-08-29",
    planDays: 5,
    servings: 2,
    preferredCatalogueMealIds: ["meal-3", "meal-12"],
    now: 200,
    store,
  });

  expect(draft).toMatchObject({
    planStartDate: "2026-08-29",
    planDays: 5,
    servings: 2,
  });
  expect(draft.mealChoices[0]?.catalogueMealId).toBe("meal-12");
  expect(draft.mealChoices[0]?.catalogueVersion).toBe(1);
  expect(draft.mealChoices[1]?.catalogueMealId).toBe("meal-3");
  expect(
    draft.mealChoices.filter((choice) => choice.catalogueMealId === "meal-12"),
  ).toHaveLength(1);
  expect(await store.read()).toEqual(draft);

  await expect(
    beginGuestPlanDraftWithMeal({
      catalogue,
      catalogueMealId: "retired-meal",
      planStartDate: "2026-08-29",
      planDays: 5,
      servings: 2,
      now: 300,
      store,
    }),
  ).rejects.toThrow("That meal is not in this catalogue.");
  expect(await store.read()).toEqual(draft);
});

test("chooses a meal for a free day and persists it", async () => {
  const seed = createGuestDraft({
    planStartDate: "2026-08-29",
    catalogueMeals,
    now: 100,
    emptySlotIndexes: [2],
  });
  const store = createMemoryStore(seed);

  const chosen = await chooseGuestPlanMealForDate({
    catalogue,
    date: "2026-08-31",
    now: 200,
    store,
  });

  expect(chosen.mealChoices[2]?.catalogueMealId).not.toBeNull();
  expect(
    seed.mealChoices.map((choice) => choice.catalogueMealId),
  ).not.toContain(chosen.mealChoices[2]?.catalogueMealId);
  expect(await store.read()).toEqual(chosen);
  expect(store.writes).toBe(1);
});

test("choose for me rejects empty storage without persisting a draft", async () => {
  const store = createMemoryStore(null);

  await expect(
    chooseGuestPlanMealForDate({
      catalogue,
      date: "2026-08-29",
      now: 200,
      store,
    }),
  ).rejects.toThrow("There is no guest plan on this device to update.");
  expect(store.writes).toBe(0);
});

test("accepts a draft and keeps one claim key across retries", async () => {
  const seed = createGuestDraft({
    planStartDate: "2026-08-29",
    catalogueMeals,
    now: 100,
    emptySlotIndexes: [2],
  });
  const store = createMemoryStore(seed);

  const prepared = await acceptAndPrepareGuestPlanClaim({
    catalogue,
    now: 200,
    claimKey: "claim_key_1234567890",
    store,
  });
  const retried = await acceptAndPrepareGuestPlanClaim({
    catalogue,
    now: 300,
    claimKey: "different_key_123456",
    store,
  });

  expect(prepared.acceptedAt).toBe(200);
  expect(prepared.claim).toEqual({
    key: "claim_key_1234567890",
    requestedAt: 200,
  });
  expect(retried.claim?.key).toBe("claim_key_1234567890");
  expect(guestPlanClaimMutationArgs(prepared).mealChoices).toEqual(
    prepared.mealChoices,
  );
});

test("cancels a pending claim but preserves the exact local draft", async () => {
  const seed = createGuestDraft({
    planStartDate: "2026-08-29",
    catalogueMeals,
    now: 100,
    emptySlotIndexes: [2],
  });
  const store = createMemoryStore(seed);
  const prepared = await acceptAndPrepareGuestPlanClaim({
    catalogue,
    now: 200,
    claimKey: "claim_key_1234567890",
    store,
  });

  await cancelPendingGuestPlanClaim({
    catalogue,
    expectedDraft: prepared,
    now: 300,
    store,
  });

  const cancelled = (await store.read()) as GuestDraft;
  expect(cancelled.mealChoices).toEqual(prepared.mealChoices);
  expect(cancelled.acceptedAt).toBe(prepared.acceptedAt);
  expect(cancelled.claim).toBeUndefined();
  expect(store.writes).toBe(2);
});

test("clears only the draft revision acknowledged by a claim", async () => {
  const seed = createGuestDraft({
    planStartDate: "2026-08-29",
    catalogueMeals,
    now: 100,
  });
  const store = createMemoryStore(seed);
  const submitted = await acceptAndPrepareGuestPlanClaim({
    catalogue,
    now: 200,
    claimKey: "claim_key_1234567890",
    store,
  });
  const replacementMealId = catalogueMealIds.find(
    (id) => id !== submitted.mealChoices[0]?.catalogueMealId,
  )!;

  const newerDraft = await replaceGuestPlanMeal({
    catalogue,
    date: submitted.mealChoices[0]!.date,
    catalogueMealId: replacementMealId,
    now: 300,
    store,
  });
  const cleared = await clearClaimedGuestPlanDraft({
    catalogue,
    expectedDraft: submitted,
    store,
  });

  expect(cleared).toBe(false);
  expect(await store.read()).toEqual(newerDraft);
});

test("does not cancel a newer claim prepared in another tab", async () => {
  const seed = createGuestDraft({
    planStartDate: "2026-08-29",
    catalogueMeals,
    now: 100,
  });
  const store = createMemoryStore(seed);
  const firstClaim = await acceptAndPrepareGuestPlanClaim({
    catalogue,
    now: 200,
    claimKey: "claim_key_1234567890",
    store,
  });
  const replacementMealId = catalogueMealIds.find(
    (id) => id !== firstClaim.mealChoices[0]?.catalogueMealId,
  )!;
  await replaceGuestPlanMeal({
    catalogue,
    date: firstClaim.mealChoices[0]!.date,
    catalogueMealId: replacementMealId,
    now: 300,
    store,
  });
  const newerClaim = await acceptAndPrepareGuestPlanClaim({
    catalogue,
    now: 400,
    claimKey: "new_claim_key_123456",
    store,
  });

  await cancelPendingGuestPlanClaim({
    catalogue,
    expectedDraft: firstClaim,
    now: 500,
    store,
  });

  expect(await store.read()).toEqual(newerClaim);
});

test("refuses to prepare a claim when every day is empty", async () => {
  const seed = createGuestDraft({
    planStartDate: "2026-08-29",
    catalogueMeals,
    now: 100,
    emptySlotIndexes: [0, 1, 2, 3, 4, 5, 6],
  });
  const store = createMemoryStore(seed);

  await expect(
    acceptAndPrepareGuestPlanClaim({
      catalogue,
      now: 200,
      claimKey: "claim_key_1234567890",
      store,
    }),
  ).rejects.toThrow("Save at least one dinner");
});

test("binds reviewed saves to their original context/version through draft edits and retries", async () => {
  const store = createMemoryStore();
  const reviewSource = {
    spaceKey: "alice:household-one",
    planId: "plan-one",
    updatedAt: 100,
  };
  const reviewed = await beginGuestPlanDraftWithMeal({
    catalogue,
    catalogueMealId: "meal-1",
    planStartDate: "2026-10-22",
    planDays: 3,
    servings: 4,
    reviewSource,
    store,
    now: 1000,
  });
  const changed = await replaceGuestPlanMeal({
    catalogue,
    date: "2026-10-22",
    catalogueMealId: "meal-2",
    store,
    now: 1001,
  });
  expect(changed.reviewSource).toEqual(reviewSource);
  await expect(
    acceptAndPrepareGuestPlanClaim({
      catalogue,
      expectedDraft: reviewed,
      store,
      now: 1002,
    }),
  ).rejects.toThrow("This draft changed");
  const saved = await acceptAndPrepareGuestPlanClaim({
    catalogue,
    expectedDraft: changed,
    store,
    claimKey: "first_review_key_123456",
    now: 1003,
  });
  const retried = await acceptAndPrepareGuestPlanClaim({
    catalogue,
    expectedDraft: changed,
    store,
    claimKey: "second_review_key_12345",
    now: 1004,
  });
  expect(retried.claim?.key).toBe(saved.claim?.key);
  expect(retried.reviewSource).toEqual(reviewSource);
  const extended = await extendCurrentGuestPlanDraft({
    catalogue,
    store,
    now: 1005,
  });
  expect(extended.reviewSource).toEqual(reviewSource);
});

test("local discovery validates one stored snapshot without rereading or writing it", async () => {
  const draft = createGuestDraft({
    planStartDate: "2030-11-01",
    catalogueMeals,
    now: 1,
  });
  const store = createMemoryStore(draft);
  let reads = 0;
  store.read = async () => {
    reads++;
    // A second read could observe a different draft from another tab.
    return reads === 1 ? draft : null;
  };
  expect(await readStoredGuestPlanDraft(store)).toEqual(draft);
  expect(reads).toBe(1);
  expect(store.writes).toBe(0);
});

test("local discovery ignores absent, malformed and fully empty drafts", async () => {
  const store = createMemoryStore();
  expect(await readStoredGuestPlanDraft(store)).toBeNull();
  store.read = async () => ({
    schemaVersion: 3,
    mealChoices: [{ catalogueMealId: "meal-1", catalogueVersion: 2 }],
  });
  expect(await readStoredGuestPlanDraft(store)).toBeNull();
  const empty = createGuestDraft({
    planStartDate: "2030-11-01",
    catalogueMeals,
    now: 1,
    emptySlotIndexes: [0, 1, 2, 3, 4, 5, 6],
  });
  store.read = async () => empty;
  expect(await readStoredGuestPlanDraft(store)).toBeNull();
  expect(store.writes).toBe(0);
});

test("discovery ignores corrupt stored reference IDs instead of throwing", async () => {
  const store = createMemoryStore();
  for (const id of ["", "   ", "x".repeat(65)]) {
    store.read = async () => ({
      mealChoices: [{ catalogueMealId: id, catalogueVersion: 1 }],
    });
    expect(await readStoredGuestPlanDraft(store)).toBeNull();
  }
});

for (const requestedAsGuest of [true, false]) {
  test(`claim origin ${requestedAsGuest} persists through reload and a signed-in retry`, async () => {
    const store = createMemoryStore(
      createGuestDraft({
        planStartDate: "2030-01-01",
        catalogueMeals,
        now: 1,
      }),
    );
    const prepared = await acceptAndPrepareGuestPlanClaim({
      catalogue,
      store,
      now: 2,
      claimKey: "origin_claim_key_123456",
      requestedAsGuest,
    });
    const reloaded = await readStoredGuestPlanDraft(store);
    expect(reloaded?.claim?.requestedAsGuest).toBe(requestedAsGuest);
    const retried = await acceptAndPrepareGuestPlanClaim({
      catalogue,
      store,
      now: 3,
      claimKey: "other_claim_key_123456",
      requestedAsGuest: false,
    });
    expect(retried.claim?.requestedAsGuest).toBe(requestedAsGuest);
    expect(retried.claim?.key).toBe(prepared.claim?.key);
    expect(guestPlanClaimMutationArgs(retried)).not.toHaveProperty(
      "requestedAsGuest",
    );
    expect(guestPlanClaimMutationArgs(retried)).not.toHaveProperty(
      "claim.requestedAsGuest",
    );
  });
}

test("manual guest choices can include warned recipes without putting them back into automatic suggestions", async () => {
  const safe = { catalogueMealId: "safe", catalogueVersion: 1 };
  const warned = { catalogueMealId: "warned", catalogueVersion: 1 };
  const filtered = {
    currentMeals: [safe],
    selectableMeals: [safe, warned],
    readableMeals: [safe, warned],
  };
  const store = createMemoryStore();
  const initial = await ensureGuestPlanDraft({
    catalogue: filtered,
    planStartDate: "2026-11-01",
    planDays: 3,
    now: 1,
    store,
  });
  const chosen = await replaceGuestPlanMeal({
    catalogue: filtered,
    date: initial.mealChoices[0]!.date,
    catalogueMealId: "warned",
    now: 2,
    store,
  });
  expect(chosen.mealChoices[0]!.catalogueMealId).toBe("warned");
  const extended = await extendCurrentGuestPlanDraft({
    catalogue: filtered,
    catalogueMealId: "warned",
    now: 3,
    store,
  });
  expect(extended.mealChoices.at(-1)!.catalogueMealId).toBe("warned");
  const shuffled = await shuffleCurrentGuestPlanDraft({
    catalogue: filtered,
    now: 4,
    store,
  });
  expect(
    shuffled.mealChoices.every((choice) => choice.catalogueMealId === "safe"),
  ).toBe(true);
  expect(filtered.currentMeals).toEqual([safe]);
});

test("selecting another revision preserves older pinned meals in the same guest plan", async () => {
  const old = { catalogueMealId: "versioned", catalogueVersion: 1 };
  const current = { catalogueMealId: "versioned", catalogueVersion: 3 };
  const seed = createGuestDraft({
    catalogueMeals: [old],
    planStartDate: "2026-11-01",
    planDays: 3,
    now: 1,
  });
  const store = createMemoryStore(seed);
  const chosen = await replaceGuestPlanMeal({
    catalogue: { currentMeals: [current], readableMeals: [old, current] },
    date: seed.mealChoices[1]!.date,
    catalogueMealId: "versioned",
    catalogueVersion: 2,
    now: 2,
    store,
  });
  expect(chosen.mealChoices.map((choice) => choice.catalogueVersion)).toEqual([
    1, 2, 1,
  ]);
});

test("meal serving overrides survive storage, swaps, shuffle, dates and claims; reset restores inheritance", async () => {
  const initial = createGuestDraft({
    planStartDate: "2026-12-07",
    catalogueMeals,
    planDays: 3,
    servings: 4,
    now: 100,
  });
  const store = createMemoryStore(initial);
  const changed = await updateGuestMealServings({
    catalogue,
    store,
    date: initial.planStartDate,
    servingsOverride: 2,
    now: 200,
  });
  expect(changed.servings).toBe(4);
  expect(changed.mealChoices.map((c) => c.servingsOverride)).toEqual([
    2,
    undefined,
    undefined,
  ]);
  const restored = readGuestDraft(JSON.parse(JSON.stringify(changed)), {
    catalogueMeals,
  })!;
  expect(restored.mealChoices[0]?.servingsOverride).toBe(2);
  const swapped = await replaceGuestPlanMeal({
    catalogue,
    store,
    date: initial.planStartDate,
    catalogueMealId: "meal-30",
    now: 300,
  });
  expect(swapped.mealChoices[0]?.servingsOverride).toBe(2);
  expect(
    shuffleGuestPlan(swapped, catalogueMeals, 400).mealChoices[0]
      ?.servingsOverride,
  ).toBe(2);
  const rebased = rebaseGuestPlanStartDate(swapped, "2026-12-09", 500);
  expect(rebased.mealChoices[0]).toMatchObject({
    date: "2026-12-09",
    servingsOverride: 2,
  });
  expect(guestDraftMatchesSavedPlan(changed, initial.mealChoices)).toBe(false);
  const claimed = await acceptAndPrepareGuestPlanClaim({
    catalogue,
    store,
    now: 600,
    claimKey: "meal_servings_claim_123",
  });
  expect(
    guestPlanClaimMutationArgs(claimed).mealChoices[0]?.servingsOverride,
  ).toBe(2);
  const reset = await updateGuestMealServings({
    catalogue,
    store,
    date: initial.planStartDate,
    servingsOverride: null,
    now: 700,
  });
  expect(reset.mealChoices[0]?.servingsOverride).toBeUndefined();
  expect(reset.acceptedAt).toBeUndefined();
  expect(reset.claim).toBeUndefined();
  await updateGuestMealServings({
    catalogue,
    store,
    date: initial.planStartDate,
    servingsOverride: 2,
    now: 800,
  });
  const removed = await removeGuestPlanMeal({
    catalogue,
    store,
    date: initial.planStartDate,
    now: 900,
  });
  expect(removed.mealChoices[0]?.servingsOverride).toBeUndefined();
  await expect(
    updateGuestMealServings({
      catalogue,
      store,
      date: initial.planStartDate,
      servingsOverride: 2,
      now: 1000,
    }),
  ).rejects.toThrow();
});

test("local meal servings reject invalid persisted values and cannot be cleared by an older claim", async () => {
  const seed = createGuestDraft({
    planStartDate: "2026-12-07",
    catalogueMeals,
    now: 100,
  });
  const store = createMemoryStore(seed);
  for (const servingsOverride of [0, 21, 1.5, NaN]) {
    await expect(
      updateGuestMealServings({
        catalogue,
        store,
        date: seed.planStartDate,
        servingsOverride,
        now: 200,
      }),
    ).rejects.toThrow();
    expect(
      readGuestDraft(
        {
          ...seed,
          mealChoices: seed.mealChoices.map((c, i) =>
            i === 0 ? { ...c, servingsOverride } : c,
          ),
        },
        { catalogueMeals },
      ),
    ).toBeNull();
  }
  expect(await store.read()).toEqual(seed);
  const older = await acceptAndPrepareGuestPlanClaim({
    catalogue,
    store,
    now: 300,
    claimKey: "older_servings_claim_123",
  });
  const changed = await updateGuestMealServings({
    catalogue,
    store,
    date: seed.planStartDate,
    servingsOverride: 2,
    now: 400,
  });
  expect(
    await clearClaimedGuestPlanDraft({
      catalogue,
      expectedDraft: older,
      store,
    }),
  ).toBe(false);
  expect(await store.read()).toEqual(changed);
});

test("stale local serving edits and undo cannot overwrite a newer draft", async () => {
  const seed = createGuestDraft({
    planStartDate: "2026-12-07",
    catalogueMeals,
    now: 100,
  });
  const store = createMemoryStore(seed);
  const changed = await updateGuestMealServings({
    catalogue,
    store,
    expectedDraft: seed,
    date: seed.planStartDate,
    servingsOverride: 2,
    now: 200,
  });
  await expect(
    updateGuestMealServings({
      catalogue,
      store,
      expectedDraft: seed,
      date: seed.planStartDate,
      servingsOverride: 3,
      now: 300,
    }),
  ).rejects.toThrow("draft changed");
  expect(await store.read()).toEqual(changed);
  const restored = await updateGuestMealServings({
    catalogue,
    store,
    expectedDraft: changed,
    date: seed.planStartDate,
    servingsOverride: null,
    now: 400,
  });
  expect(restored.mealChoices[0]?.servingsOverride).toBeUndefined();
});

test("serving saves for different meals share the latest draft revision and a failed write does not stall the queue", async () => {
  const seed = createGuestDraft({
    planStartDate: "2026-12-07",
    catalogueMeals,
    now: 100,
  });
  const store = createMemoryStore(seed);
  const queue = createServingSaveQueue();
  let current = seed;
  let release!: () => void;
  const paused = new Promise<void>((resolve) => {
    release = resolve;
  });
  const first = queue(async () => {
    await paused;
    current = await updateGuestMealServings({
      catalogue,
      store,
      expectedDraft: current,
      date: "2026-12-07",
      servingsOverride: 2,
      now: 200,
    });
  });
  const second = queue(async () => {
    current = await updateGuestMealServings({
      catalogue,
      store,
      expectedDraft: current,
      date: "2026-12-08",
      servingsOverride: 6,
      now: 300,
    });
  });
  release();
  await Promise.all([first, second]);
  expect(current.mealChoices.map((choice) => choice.servingsOverride)).toEqual([
    2,
    6,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
  await expect(
    queue(() =>
      updateGuestMealServings({
        catalogue,
        store,
        expectedDraft: current,
        date: "2026-12-07",
        servingsOverride: 21,
      }),
    ),
  ).rejects.toThrow();
  current = await queue(() =>
    updateGuestMealServings({
      catalogue,
      store,
      expectedDraft: current,
      date: "2026-12-07",
      servingsOverride: 3,
      now: 400,
    }),
  );
  expect(
    ((await store.read()) as GuestDraft).mealChoices[0]?.servingsOverride,
  ).toBe(3);
});

for (const operation of ["replace", "extend"] as const) {
  test(`recipe planner refuses to ${operation} a newer local draft`, async () => {
    const seed = createGuestDraft({
      planStartDate: "2030-11-01",
      planDays: 3,
      catalogueMeals,
      now: 100,
    });
    const newer = { ...seed, updatedAt: 200 };
    const store = createMemoryStore(newer);
    const common = {
      catalogue,
      expectedDraft: seed,
      store,
      now: 300,
      catalogueMealId: "meal-30",
      catalogueVersion: 2,
    };
    await expect(
      operation === "replace"
        ? replaceGuestPlanMeal({ ...common, date: seed.planStartDate })
        : extendCurrentGuestPlanDraft(common),
    ).rejects.toThrow("This draft changed.");
    expect(await store.read()).toEqual(newer);
    expect(store.writes).toBe(0);
  });
}

test("explicit recipe-plan creation contains only the selected recipe", async () => {
  const store = createMemoryStore();
  const created = await createGuestPlanDraftWithMeal({
    catalogue,
    catalogueMealId: "meal-30",
    catalogueVersion: 2,
    planStartDate: "2030-11-01",
    planDays: 5,
    servings: 2,
    now: 100,
    store,
  });
  expect(created.mealChoices.map((c) => c.catalogueMealId)).toEqual([
    "meal-30",
    null,
    null,
    null,
    null,
  ]);
  expect(created.servings).toBe(2);
  expect(store.writes).toBe(1);
  await expect(
    createGuestPlanDraftWithMeal({
      catalogue,
      catalogueMealId: "meal-1",
      catalogueVersion: 2,
      planStartDate: "2030-11-01",
      now: 200,
      store,
    }),
  ).rejects.toThrow("This draft changed.");
  expect(await store.read()).toEqual(created);
  expect(store.writes).toBe(1);
});

test("recipe-plan creation preserves a concurrent draft with a revision absent from this tab's catalogue", async () => {
  const existing = createGuestDraft({
    planStartDate: "2030-11-01",
    planDays: 3,
    now: 100,
    catalogueMeals: catalogueMeals.map((meal) => ({
      ...meal,
      catalogueVersion: 1,
    })),
  });
  const store = createMemoryStore(existing);
  await expect(
    createGuestPlanDraftWithMeal({
      catalogue,
      catalogueMealId: "meal-30",
      catalogueVersion: 2,
      planStartDate: "2030-11-01",
      now: 200,
      store,
    }),
  ).rejects.toThrow("This draft changed.");
  expect(await store.read()).toEqual(existing);
  expect(store.writes).toBe(0);
});
