import {
  PlanIngredientEntry,
  PlanIngredientTags,
} from "../../../src/features/plan/plan-ingredients";
import type { PlanIngredient } from "../../../src/lib/domain/ingredient-helpers";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { PlanIngredientReuse } from "../../../src/features/plan/plan-ingredient-reuse";
import { rows } from "./data";

function Fixture() {
  const [ingredients, setIngredients] = useState<PlanIngredient[]>([]);
  const [single, setSingle] = useState(false);
  return (
    <main className="mx-auto max-w-175 px-page-inline py-6">
      <h1 className="font-display text-30">Your week is ready</h1>
      <PlanIngredientEntry
        value={ingredients}
        options={[
          { name: "spinach", shoppingCategory: "fruit_and_veg" },
          { name: "red bell pepper", shoppingCategory: "fruit_and_veg" },
          { name: "courgette", shoppingCategory: "fruit_and_veg" },
        ]}
        onChange={setIngredients}
      />
      <PlanIngredientReuse
        ingredientsToUse={ingredients}
        rows={single ? rows.slice(0, 1) : rows}
        recipePreviewByDate={
          new URLSearchParams(location.search).has("saved")
            ? new Map(
                rows.map((row) => [
                  row.date,
                  {
                    type: "personal" as const,
                    recipeId: `saved-${row.date}`,
                    requestedServings: 2,
                  },
                ]),
              )
            : undefined
        }
      >
        {rows.map((row) =>
          row.kind === "planned" ? (
            <div key={row.date}>
              <h2 className="text-18 font-semibold">{row.meal.title}</h2>
              <PlanIngredientTags meal={row.meal} />
            </div>
          ) : null,
        )}
        <p className="py-5">
          Your meals stay here while you check shared ingredients.
        </p>
        <button className="min-h-11" onClick={() => setSingle(!single)}>
          {single ? "Show both meals" : "One meal only"}
        </button>
      </PlanIngredientReuse>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Fixture />);
