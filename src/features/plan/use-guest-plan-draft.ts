"use client";

import { createServingSaveQueue } from "./serving-save-queue";
import { toast } from "sonner";
import { ingredientKeysForMeal } from "@/lib/domain/ingredient-helpers";
import { reuseIngredientKeys } from "@/lib/domain/ingredient-reuse";

import { useAllergies } from "@/features/allergies/allergy-context";
import { isAllergyEligible } from "@/lib/domain/allergies";
import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { useFoodedoAuth } from "@/features/auth/use-foodedo-auth";
import { useHouseholdSpace } from "@/features/household/household-context";
import { fallbackPrePlanSetup, usePrePlanSetup } from "./use-pre-plan-setup";
import type { MealPreferenceSignals } from "@/lib/domain/meal-selection-signals";
import { createIndexedDbGuestDraftStore } from "@/lib/platform/guest-draft-store";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  chooseGuestPlanMealForDate,
  ensureGuestPlanDraft,
  extendCurrentGuestPlanDraft,
  loadGuestPlanDraftForReview,
  readStoredGuestPlanDraftMealReferences,
  removeGuestPlanMeal,
  updateGuestMealServings,
  replaceGuestPlanMeal,
  shuffleCurrentGuestPlanDraft,
  type GuestCatalogueContract,
} from "@/features/plan/guest-plan-draft";
import {
  useCatalogueMeals,
  useCurrentCatalogue,
} from "@/features/recipes/use-catalogue";
import type { GuestDraft } from "@/lib/domain/guest-draft";
import {
  catalogueMealReferenceKey,
  type CatalogueMealSummary,
} from "@/lib/domain/recipes";
import {
  resolveGuestPlanMealRows,
  summarizeGuestPlanDraft,
  type GuestPlanMealRow,
} from "@/lib/domain/plan-display";

const loadErrorMessage =
  "Foodedo couldn’t open your plan on this device. Check storage access and try again.";

export type GuestPlanDraftState =
  | { status: "loading" }
  | { status: "empty" }
  | { status: "error"; message: string }
  | {
      status: "ready";
      draft: GuestDraft;
      rows: GuestPlanMealRow[];
      summary: string;
    };

type GuestDraftCatalogueSelection = {
  selectableMeals?: CatalogueMealSummary[];
  meals: (CatalogueMealSummary &
    MealPreferenceSignals & { isSaved?: boolean })[];
  readableMeals: CatalogueMealSummary[];
};

export function toGuestCatalogueContract(
  selection: GuestDraftCatalogueSelection,
): GuestCatalogueContract {
  return {
    currentMeals: selection.meals.map((meal) => ({
      catalogueMealId: meal.id,
      catalogueVersion: meal.version,
      proteinCategory: meal.proteinCategory,
      ingredientKeys: ingredientKeysForMeal(meal),
      reuseIngredientKeys: reuseIngredientKeys(meal.reuseIngredients ?? []),
      isSaved: meal.isSaved,
      savedByMemberKeys: meal.savedByMemberKeys,
      dismissalCount: meal.dismissalCount,
    })),
    selectableMeals: (selection.selectableMeals ?? selection.meals).map(
      (meal) => ({
        catalogueMealId: meal.id,
        catalogueVersion: meal.version,
        proteinCategory: meal.proteinCategory,
      }),
    ),
    readableMeals: selection.readableMeals.map((meal) => ({
      catalogueMealId: meal.id,
      catalogueVersion: meal.version,
      proteinCategory: meal.proteinCategory,
    })),
  };
}

export function guestCatalogueMealsByReference(
  selection: GuestDraftCatalogueSelection | null | undefined,
): ReadonlyMap<string, CatalogueMealSummary> {
  return new Map(
    selection?.readableMeals.map(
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
}

function toReadyState(
  draft: GuestDraft,
  mealsByReference: ReadonlyMap<string, CatalogueMealSummary>,
): Extract<GuestPlanDraftState, { status: "ready" }> {
  return {
    status: "ready",
    draft,
    rows: resolveGuestPlanMealRows({ draft, mealsByReference }),
    summary: summarizeGuestPlanDraft(draft),
  };
}

async function readDraftState(
  catalogue: Parameters<typeof loadGuestPlanDraftForReview>[0],
  mealsByReference: Parameters<typeof toReadyState>[1],
): Promise<Exclude<GuestPlanDraftState, { status: "loading" }>> {
  try {
    const draft = await loadGuestPlanDraftForReview(catalogue);
    if (!draft) return { status: "empty" };
    return toReadyState(draft, mealsByReference);
  } catch (error) {
    console.error("Failed to read guest plan draft.", error);
    return { status: "error", message: loadErrorMessage };
  }
}

export function useGuestPlanDraft() {
  const { spaceKey } = useHouseholdSpace();
  const servingStore = useMemo(
    () =>
      createIndexedDbGuestDraftStore(
        spaceKey === "guest" ? "current" : spaceKey,
      ),
    [spaceKey],
  );
  const [queueServingSave] = useState(createServingSaveQueue);
  const { catalogue: selectedCatalogue, refreshStoredReferences } =
    useGuestDraftCatalogue();
  const catalogue = useMemo(
    () =>
      selectedCatalogue ? toGuestCatalogueContract(selectedCatalogue) : null,
    [selectedCatalogue],
  );
  const mealsByReference = useMemo(
    () => guestCatalogueMealsByReference(selectedCatalogue),
    [selectedCatalogue],
  );
  const [state, setState] = useState<GuestPlanDraftState>({
    status: "loading",
  });

  useEffect(() => {
    if (catalogue === null) return;
    let cancelled = false;

    void (async () => {
      const next = await readDraftState(catalogue, mealsByReference);
      if (!cancelled) setState(next);
    })();

    return () => {
      cancelled = true;
    };
  }, [catalogue, mealsByReference]);

  const retry = useCallback(async () => {
    if (catalogue === null) return;
    setState({ status: "loading" });
    setState(await readDraftState(catalogue, mealsByReference));
  }, [catalogue, mealsByReference]);

  const startPlan = useCallback(async () => {
    if (catalogue === null) throw new Error("The catalogue is unavailable.");
    const draft = await ensureGuestPlanDraft({ catalogue });
    await refreshStoredReferences();
    setState(toReadyState(draft, mealsByReference));
    return draft;
  }, [catalogue, mealsByReference, refreshStoredReferences]);

  const tryAnotherWeek = useCallback(async () => {
    if (catalogue === null) throw new Error("The catalogue is unavailable.");
    const draft = await shuffleCurrentGuestPlanDraft({ catalogue });
    await refreshStoredReferences();
    setState(toReadyState(draft, mealsByReference));
    return draft;
  }, [catalogue, mealsByReference, refreshStoredReferences]);

  const servingDraft = useRef<GuestDraft | null>(null);
  useEffect(() => {
    if (state.status === "ready") servingDraft.current = state.draft;
  }, [state]);
  const setMealServings = useCallback(
    async (date: string, servingsOverride: number | null) => {
      if (catalogue === null || state.status !== "ready")
        throw new Error("The plan is unavailable.");
      await queueServingSave(async () => {
        const currentDraft = servingDraft.current ?? state.draft;
        const previous =
          currentDraft.mealChoices.find((choice) => choice.date === date)
            ?.servingsOverride ?? null;
        const draft = await updateGuestMealServings({
          catalogue,
          date,
          servingsOverride,
          expectedDraft: currentDraft,
          store: servingStore,
        });
        servingDraft.current = draft;
        setState(toReadyState(draft, mealsByReference));
        toast.success("Meal servings updated.", {
          action: {
            label: "Undo",
            onClick: () => {
              void queueServingSave(async () => {
                const restored = await updateGuestMealServings({
                  catalogue,
                  date,
                  servingsOverride: previous,
                  expectedDraft: draft,
                  store: servingStore,
                });
                servingDraft.current = restored;
                setState(toReadyState(restored, mealsByReference));
              }).catch(() =>
                toast.error(
                  "This draft changed. Review the latest week before undoing.",
                ),
              );
            },
          },
        });
      });
    },
    [catalogue, mealsByReference, state, servingStore, queueServingSave],
  );

  const removeMeal = useCallback(
    async (date: string) => {
      if (catalogue === null) throw new Error("The catalogue is unavailable.");
      const draft = await removeGuestPlanMeal({ catalogue, date });
      await refreshStoredReferences();
      setState(toReadyState(draft, mealsByReference));
      return draft;
    },
    [catalogue, mealsByReference, refreshStoredReferences],
  );

  const replaceMeal = useCallback(
    async (date: string, catalogueMealId: string) => {
      if (catalogue === null) throw new Error("The catalogue is unavailable.");
      const draft = await replaceGuestPlanMeal({
        catalogue,
        date,
        catalogueMealId,
      });
      await refreshStoredReferences();
      setState(toReadyState(draft, mealsByReference));
      return draft;
    },
    [catalogue, mealsByReference, refreshStoredReferences],
  );

  const chooseMeal = useCallback(
    async (date: string) => {
      if (catalogue === null) throw new Error("The catalogue is unavailable.");
      const draft = await chooseGuestPlanMealForDate({ catalogue, date });
      await refreshStoredReferences();
      setState(toReadyState(draft, mealsByReference));
      return draft;
    },
    [catalogue, mealsByReference, refreshStoredReferences],
  );

  const addDay = useCallback(async () => {
    if (catalogue === null) throw new Error("The catalogue is unavailable.");
    const draft = await extendCurrentGuestPlanDraft({ catalogue });
    await refreshStoredReferences();
    setState(toReadyState(draft, mealsByReference));
    return draft;
  }, [catalogue, mealsByReference, refreshStoredReferences]);

  return {
    state,
    retry,
    startPlan,
    tryAnotherWeek,
    removeMeal,
    setMealServings,
    replaceMeal,
    chooseMeal,
    addDay,
  };
}

export function useGuestDraftCatalogue(requestedStoreKey?: string): {
  catalogue: GuestDraftCatalogueSelection | null | undefined;
  refreshStoredReferences: () => Promise<void>;
} {
  const currentCatalogue = useCurrentCatalogue();
  const { effectiveIds: allergyIds, ready: allergiesReady } = useAllergies();
  const { isAuthenticated } = useFoodedoAuth();
  const { spaceArgs, spaceKey, ready: spaceReady } = useHouseholdSpace();
  const storeKey =
    requestedStoreKey ?? (spaceKey === "guest" ? "current" : spaceKey);
  const activeStoreKey = useRef(storeKey);
  useLayoutEffect(() => {
    activeStoreKey.current = storeKey;
  }, [storeKey]);
  const selectionSignals = useQuery(
    api.mealPlans.getCatalogueSelectionSignals,
    isAuthenticated && spaceReady ? spaceArgs : "skip",
  );
  const preferences = useQuery(
    api.planningPreferences.getCurrent,
    isAuthenticated ? {} : "skip",
  );
  const { setup } = usePrePlanSetup(fallbackPrePlanSetup(preferences));

  const [stored, setStored] = useState<{
    key: string;
    references: Awaited<
      ReturnType<typeof readStoredGuestPlanDraftMealReferences>
    >;
  } | null>(null);
  const storedReferences =
    stored?.key === storeKey ? stored.references : undefined;

  const refreshStoredReferences = useCallback(async () => {
    try {
      const references = await readStoredGuestPlanDraftMealReferences(
        createIndexedDbGuestDraftStore(storeKey),
      );
      if (activeStoreKey.current === storeKey)
        setStored({ key: storeKey, references });
    } catch (error) {
      console.error("Failed to inspect the guest plan draft.", error);
      if (activeStoreKey.current === storeKey)
        setStored({ key: storeKey, references: null });
    }
  }, [storeKey]);

  useEffect(() => {
    let cancelled = false;
    void readStoredGuestPlanDraftMealReferences(
      createIndexedDbGuestDraftStore(storeKey),
    )
      .then((references) => {
        if (!cancelled) setStored({ key: storeKey, references });
      })
      .catch((error) => {
        console.error("Failed to inspect the guest plan draft.", error);
        if (!cancelled) setStored({ key: storeKey, references: null });
      });
    return () => {
      cancelled = true;
    };
  }, [storeKey]);

  const pinnedMeals = useCatalogueMeals(storedReferences ?? null);

  const catalogue = useMemo(() => {
    if (
      !allergiesReady ||
      storedReferences === undefined ||
      currentCatalogue === undefined ||
      (isAuthenticated &&
        (!spaceReady ||
          selectionSignals === undefined ||
          preferences === undefined))
    ) {
      return undefined;
    }
    if (storedReferences !== null && pinnedMeals === undefined)
      return undefined;
    if (currentCatalogue === null && storedReferences === null) return null;

    const signalsById = new Map(
      (selectionSignals ?? []).map((signal) => [
        signal.catalogueMealId,
        signal,
      ]),
    );
    const currentMeals = (currentCatalogue?.meals ?? []).map((meal) => {
      const signal = signalsById.get(meal.id);
      return {
        ...meal,
        isSaved: setup.prioritiseSavedRecipes && (signal?.isSaved ?? false),
        savedByMemberKeys: setup.prioritiseSavedRecipes
          ? signal?.savedByMemberKeys
          : [],
        dismissalCount: signal?.dismissalCount,
      };
    });
    const readableByReference = new Map<string, CatalogueMealSummary>(
      currentMeals.map((meal) => [`${meal.id}:${meal.version}`, meal] as const),
    );
    for (const meal of pinnedMeals ?? []) {
      readableByReference.set(`${meal.id}:${meal.version}`, meal);
    }
    return {
      meals: currentMeals.filter((meal) => isAllergyEligible(meal, allergyIds)),
      selectableMeals: currentMeals,
      readableMeals: [...readableByReference.values()],
    };
  }, [
    allergyIds,
    allergiesReady,
    currentCatalogue,
    pinnedMeals,
    storedReferences,
    selectionSignals,
    preferences,
    isAuthenticated,
    spaceReady,
    setup.prioritiseSavedRecipes,
  ]);

  return { catalogue, refreshStoredReferences };
}
