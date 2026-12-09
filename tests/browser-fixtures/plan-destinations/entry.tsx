import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { Toaster } from "sonner";
import {
  HouseholdProvider,
  useHouseholdSpace,
} from "../../../src/features/household/household-context";
import { PlanThisMeal } from "../../../src/features/plan/plan-this-meal";
import { createGuestDraft } from "../../../src/lib/domain/guest-draft";
import { createIndexedDbGuestDraftStore } from "../../../src/lib/platform/guest-draft-store";
import { meals } from "../discovery/convex";

function App() {
  const { spaceKey, select } = useHouseholdSpace();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const store = createIndexedDbGuestDraftStore(
      spaceKey === "guest" ? "current" : spaceKey,
    );
    const seed = async () => {
      if (new URLSearchParams(location.search).has("draft")) {
        const draft = createGuestDraft({
          planStartDate: "2030-11-01",
          planDays: new URLSearchParams(location.search).has("full") ? 7 : 3,
          servings: 4,
          catalogueMeals: meals.map((meal) => ({
            catalogueMealId: meal.id,
            catalogueVersion: meal.version,
          })),
          now: 100,
        });
        draft.mealChoices = draft.mealChoices.map((choice, index) => ({
          ...choice,
          catalogueMealId: `meal-${index}`,
          catalogueVersion: 1,
        }));
        if (new URLSearchParams(location.search).has("completed")) {
          draft.acceptedAt = 100;
          draft.updatedAt = 200;
          draft.claim = {
            key: "completed-claim-key-1234567890",
            requestedAt: 100,
            completedAt: 200,
          };
        }
        await store.write(draft);
      }
      setReady(true);
    };
    void seed();
  }, [spaceKey]);
  return (
    <>
      <button onClick={() => select("private")}>Private space</button>
      <button onClick={() => select("household")}>Household space</button>
      <button
        onClick={async () => {
          const store = createIndexedDbGuestDraftStore();
          const draft = (await store.read()) as ReturnType<
            typeof createGuestDraft
          >;
          await store.write({ ...draft, updatedAt: draft.updatedAt + 1 });
        }}
      >
        Change draft elsewhere
      </button>
      <button
        onClick={async () => {
          await createIndexedDbGuestDraftStore().write(
            createGuestDraft({
              planStartDate: "2030-11-01",
              planDays: 3,
              now: 100,
              catalogueMeals: meals.slice(0, 10).map((meal) => ({
                catalogueMealId: meal.id,
                catalogueVersion: 2,
              })),
            }),
          );
        }}
      >
        Create older draft elsewhere
      </button>
      <main className="px-page-inline py-8">
        {ready ? <PlanThisMeal meal={meals[17]} /> : <p>Loading…</p>}
      </main>
      <Toaster />
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <HouseholdProvider>
    <App />
  </HouseholdProvider>,
);
