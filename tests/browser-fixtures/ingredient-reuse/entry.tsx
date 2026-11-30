import {
  PlanIngredientEntry,
  PlanIngredientTags,
} from "../../../src/features/plan/plan-ingredients";
import type { PlanIngredient } from "../../../src/lib/domain/ingredient-helpers";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { PlanIngredientReuse } from "../../../src/features/plan/plan-ingredient-reuse";
import type { GuestPlanMealRow } from "../../../src/lib/domain/plan-display";

const rows: GuestPlanMealRow[] = ["curry", "pasta"].map((id, i) => ({
  kind: "planned",
  date: `2026-11-0${i + 1}`,
  requestedServings: 2,
  durationLabel: null,
  meal: {
    id,
    slug: id,
    position: i,
    version: 1,
    title:
      i === 0
        ? "Chickpea, roasted red pepper and spinach curry with fluffy basmati rice"
        : "Pasta primavera",
    proteinCategory: "meat-free",
    servings: 4,
    reuseIngredients: [
      {
        id: "spinach",
        name: "spinach",
        quantity: i === 0 ? "150" : "100",
        unit: "g",
        shoppingCategory: "fruit_and_veg",
      },
    ],
  },
}));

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
