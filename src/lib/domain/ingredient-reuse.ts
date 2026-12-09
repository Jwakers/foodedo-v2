import { normaliseIngredientName } from "./ingredient-names";
import { recipeServingModel } from "./ingredient-scaling";
import type { GuestPlanMealRow } from "./plan-display";
import type { RecipeIngredientLine } from "./recipes";
import {
  deriveShoppingListItems,
  formatShoppingItemDisplayName,
  shoppingItemIdentityKey,
  type ShoppingListSource,
} from "./shopping-list";

/** A small, explicit set of useful perishables, not a new ingredient taxonomy. */
const reuseNames = new Set(
  [
    "spinach",
    "baby spinach",
    "fresh spinach",
    "kale",
    "rocket",
    "lettuce",
    "romaine lettuce",
    "cabbage",
    "red cabbage",
    "broccoli",
    "cauliflower",
    "mushroom",
    "chestnut mushroom",
    "courgette",
    "aubergine",
    "cucumber",
    "bell pepper",
    "red bell pepper",
    "green bell pepper",
    "yellow bell pepper",
    "tomato",
    "cherry tomato",
    "leek",
    "spring onion",
    "celery",
    "avocado",
    "lemon",
    "lime",
    "fresh coriander",
    "fresh parsley",
    "flat-leaf parsley",
    "fresh basil",
    "fresh mint",
    "fresh dill",
    "fresh chives",
    "yoghurt",
    "natural yoghurt",
    "Greek yoghurt",
    "plain yoghurt",
    "double cream",
    "single cream",
    "soured cream",
    "crème fraîche",
    "feta",
    "feta cheese",
    "mozzarella",
    "ricotta",
  ].map((name) => name.toLowerCase()),
);

/** Qualifiers remain authored; a conflicting form never earns a fresh match. */
const differentForm =
  /\b(dried|frozen|tinned|canned|pickled|powdered|purée|puree|paste|juice)\b/i;

export function reusableIngredientLines(
  ingredients: readonly RecipeIngredientLine[],
): RecipeIngredientLine[] {
  return ingredients.filter((line) => {
    const name = normaliseIngredientName(line.name);
    const notes = [line.note, line.sourceText].filter(Boolean).join(" ");
    const freshProduceOrDairy =
      (line.shoppingCategory === "fruit_and_veg" ||
        line.shoppingCategory === "dairy_and_eggs") &&
      reuseNames.has(name);
    // Breast fillets are the same cut. Other cuts and prepared meat stay distinct.
    const chickenBreast =
      line.shoppingCategory === "meat_and_fish" &&
      name === "chicken breast" &&
      !/\b(cooked|smoked|breaded|marinated|bone[- ]in|skin[- ]on)\b/i.test(
        notes,
      );
    return (freshProduceOrDairy || chickenBreast) && !differentForm.test(notes);
  });
}

export function reuseIngredientKeys(
  ingredients: readonly RecipeIngredientLine[],
) {
  return [
    ...new Set(
      reusableIngredientLines(ingredients).map((line) =>
        shoppingItemIdentityKey(line.name, line.shoppingCategory),
      ),
    ),
  ];
}

/** Reward an ingredient's second dinner, not its third, fourth or fifth. */
export function newlySharedIngredientKeys(
  candidate: { key: string; reuseIngredientKeys?: readonly string[] },
  selected: readonly { key: string; reuseIngredientKeys?: readonly string[] }[],
) {
  const meals = new Map(
    selected
      .filter((meal) => meal.key !== candidate.key)
      .map((meal) => [meal.key, new Set(meal.reuseIngredientKeys)]),
  );
  return [...new Set(candidate.reuseIngredientKeys)].filter(
    (key) => [...meals.values()].filter((keys) => keys.has(key)).length === 1,
  );
}

/** One occurrence per plan slot, even when a recipe has two matching lines. */
export function shoppingSourceMealCount(
  sources: readonly ShoppingListSource[],
) {
  return shoppingSourceGroups(sources).length;
}

export function shoppingSourceGroups<T extends ShoppingListSource>(
  sources: readonly T[],
) {
  const groups = new Map<string, T[]>();
  for (const source of sources) {
    const key = `${source.recipeId}\0${source.date ?? ""}`;
    const group = groups.get(key);
    if (group) group.push(source);
    else groups.set(key, [source]);
  }
  return [...groups.values()];
}

export function shoppingSourceAmounts(
  name: string,
  sources: readonly ShoppingListSource[],
) {
  const combined = formatShoppingItemDisplayName(name, sources);
  if (combined !== name) return [combined];
  const amounts = [
    ...new Set(sources.map((source) => source.amount).filter(Boolean)),
  ];
  return amounts.length > 0 && sources.some((source) => !source.amount)
    ? [...amounts, "See recipe for other quantity"]
    : amounts;
}

export function sharedPlanIngredients(rows: readonly GuestPlanMealRow[]) {
  const meals = rows.flatMap((row) => (row.kind === "planned" ? [row] : []));
  const byDate = new Map(meals.map((row) => [row.date, row.meal.id]));
  const items = deriveShoppingListItems(
    meals.map((row) => ({
      recipeId: row.date,
      date: row.date,
      title: row.meal.title,
      ingredients: recipeServingModel(
        {
          ...row.meal,
          ingredients: row.meal.reuseIngredients ?? [],
        },
        row.requestedServings ?? row.meal.servings ?? 1,
      ).ingredients,
    })),
  );
  return items
    .filter(
      (item) =>
        new Set(item.sources.map((source) => byDate.get(source.recipeId)))
          .size > 1,
    )
    .map((item) => ({
      ...item,
      // Consolidate repeated ingredient lines within a single recipe as Shopping does.
      sources: shoppingSourceGroups(item.sources).map((sources) => {
        return {
          date: sources[0]!.recipeId,
          title: sources[0]!.recipeTitle,
          amounts: shoppingSourceAmounts(item.name, sources),
        };
      }),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
