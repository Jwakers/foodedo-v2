import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { Toaster } from "sonner";
import { PlanMealServings } from "../../../src/features/plan/plan-meal-servings";
import {
  ensureGuestPlanDraft,
  updateGuestMealServings,
} from "../../../src/features/plan/guest-plan-draft";
import type { GuestDraft } from "../../../src/lib/domain/guest-draft";
import { recipeServingModel } from "../../../src/lib/domain/ingredient-scaling";
import { deriveShoppingListItems } from "../../../src/lib/domain/shopping-list";
import type { CatalogueMeal } from "../../../src/lib/domain/recipes";

const meal: CatalogueMeal = {
  id: "pasta",
  version: 1,
  slug: "pasta",
  position: 0,
  title: "Tomato pasta",
  servings: 4,
  proteinCategory: "meat-free",
  ingredients: [
    {
      id: "pasta",
      name: "pasta",
      quantity: "400",
      unit: "g",
      shoppingCategory: "pantry",
    },
  ],
  steps: [{ id: "s", text: "Cook." }],
};
const meals = ["pasta", "rice", "beans", "soup"].map((catalogueMealId) => ({
  catalogueMealId,
  catalogueVersion: 1,
}));
const catalogue = { currentMeals: meals, readableMeals: meals };
function App() {
  const [draft, setDraft] = useState<GuestDraft | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [fail, setFail] = useState(false);
  useEffect(() => {
    void ensureGuestPlanDraft({
      catalogue,
      planStartDate: "2026-12-07",
      planDays: 3,
      servings: 4,
    }).then(setDraft);
  }, []);
  if (!draft) return <p>Loading…</p>;
  const items = deriveShoppingListItems(
    draft.mealChoices.map((choice) => {
      const requestedServings = choice.servingsOverride ?? draft.servings;
      return {
        recipeId: meal.id,
        title: meal.title,
        date: choice.date,
        requestedServings,
        ingredients: recipeServingModel(meal, requestedServings).ingredients,
      };
    }),
  );
  return (
    <main className="mx-auto max-w-175 p-5 font-ui text-ink">
      <h1 className="font-display text-30">This week</h1>
      <p>Default: {draft.servings} servings per meal</p>
      {draft.mealChoices.map((choice) => (
        <section key={choice.date} className="border-b border-border py-3">
          <h2>
            {meal.title} · {choice.date}
          </h2>
          <PlanMealServings
            date={choice.date}
            title={meal.title}
            defaultServings={draft.servings}
            quantityNotice={
              new URLSearchParams(location.search).has("fixed-yield")
                ? "This recipe keeps its original quantities (4 servings). It can’t be safely scaled."
                : undefined
            }
            requestedServings={choice.servingsOverride ?? draft.servings}
            servingsOverride={choice.servingsOverride}
            servingsOpen={open === choice.date}
            onServingsOpenChange={(next) => setOpen(next ? choice.date : null)}
            onSetMealServings={async (date, servingsOverride) => {
              if (fail) throw new Error("Storage unavailable");
              setDraft(
                await updateGuestMealServings({
                  catalogue,
                  date,
                  servingsOverride,
                }),
              );
            }}
          />
        </section>
      ))}
      <section aria-label="Shopping quantities">
        <h2>Shopping</h2>
        {items
          .flatMap((item) => item.sources)
          .map((source) => (
            <p key={source.date}>
              {source.date}: {source.amount} for {source.requestedServings}
            </p>
          ))}
      </section>
      <label>
        <input
          type="checkbox"
          checked={fail}
          onChange={(event) => setFail(event.target.checked)}
        />
        Simulate storage failure
      </label>
      <Toaster />
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
