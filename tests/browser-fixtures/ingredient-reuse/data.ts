import type { GuestPlanMealRow } from "../../../src/lib/domain/plan-display";
export const rows: GuestPlanMealRow[] = ["curry", "pasta"].map((id, i) => ({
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

if (new URLSearchParams(location.search).has("many")) {
  for (const row of rows)
    if (row.kind === "planned") {
      row.meal.reuseIngredients?.push(
        ...[
          "red pepper",
          "mushroom",
          "courgette",
          "carrot",
          "broccoli",
          "cauliflower",
          "cabbage",
          "leek",
          "parsley",
          "coriander",
        ].map((name, index) => ({
          id: `extra-${index}`,
          name,
          quantity: "20",
          unit: "g",
          shoppingCategory: "fruit_and_veg" as const,
        })),
      );
    }
}

export const recipes = rows.flatMap((row) =>
  row.kind === "planned"
    ? [
        {
          ...row.meal,
          ingredients: row.meal.reuseIngredients ?? [],
          steps: [
            { id: "cook", text: "Cook the planned ingredients together." },
          ],
        },
      ]
    : [],
);
