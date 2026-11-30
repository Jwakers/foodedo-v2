import {
  normaliseIngredientName,
  shoppingIngredientDisplayName,
} from "./ingredient-names";
import {
  SHOPPING_CATEGORIES,
  type RecipeIngredientLine,
  type CatalogueMealSummary,
  type ShoppingCategory,
} from "./recipes";
import {
  classifyShoppingIngredient,
  shoppingItemIdentityKey,
} from "./shopping-list";

/** A plan-local intention to use an ingredient, never an inventory quantity. */
export type PlanIngredient = {
  name: string;
  shoppingCategory: ShoppingCategory;
};
export const MAX_PLAN_INGREDIENTS = 10;

export function planIngredientKey(ingredient: PlanIngredient) {
  return shoppingItemIdentityKey(ingredient.name, ingredient.shoppingCategory);
}

export function planIngredientLabel(ingredient: PlanIngredient) {
  const name = shoppingIngredientDisplayName(ingredient.name);
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Match known whole-name aliases only; never infer substitutions or quantities. */
export function recipeIngredientNames(
  lines: readonly Pick<
    RecipeIngredientLine,
    "name" | "shoppingCategory" | "note"
  >[],
): PlanIngredient[] {
  const names = new Map<string, PlanIngredient>();
  for (const line of lines) {
    if (classifyShoppingIngredient(line.name) === "omit") continue;
    // A note can change the ingredient's form. Do not claim an unqualified fresh match.
    if (
      /\b(dried|frozen|tinned|canned|pickled|powdered|purée|puree|paste|juice)\b/i.test(
        line.note ?? "",
      ) &&
      !/\b(dried|frozen|tinned|canned|pickled|powdered|purée|puree|paste|juice)\b/i.test(
        line.name,
      )
    )
      continue;
    const ingredient = {
      name: normaliseIngredientName(line.name),
      shoppingCategory: line.shoppingCategory,
    };
    names.set(planIngredientKey(ingredient), ingredient);
  }
  return [...names.values()];
}

export function prepareIngredientsToUse(value: unknown): PlanIngredient[] {
  if (!Array.isArray(value) || value.length > MAX_PLAN_INGREDIENTS)
    throw new Error(
      `Choose up to ${MAX_PLAN_INGREDIENTS} ingredients for this plan.`,
    );
  const result: PlanIngredient[] = [];
  for (const entry of value) {
    if (
      !entry ||
      typeof entry !== "object" ||
      typeof entry.name !== "string" ||
      entry.name.trim().length === 0 ||
      entry.name.length > 160 ||
      /[\u0000-\u001f]/.test(entry.name) ||
      !SHOPPING_CATEGORIES.includes(entry.shoppingCategory)
    )
      throw new Error("Choose a recognised ingredient.");
    result.push({
      name: normaliseIngredientName(entry.name),
      shoppingCategory: entry.shoppingCategory,
    });
  }
  return [
    ...new Map(
      result.map((ingredient) => [planIngredientKey(ingredient), ingredient]),
    ).values(),
  ];
}

type IngredientMeal = {
  ingredientNames?: readonly PlanIngredient[];
  ingredients?: readonly RecipeIngredientLine[];
  reuseIngredients?: readonly RecipeIngredientLine[];
};

function ingredientsForMeal(meal: IngredientMeal) {
  return (
    meal.ingredientNames ??
    recipeIngredientNames(meal.ingredients ?? meal.reuseIngredients ?? [])
  );
}

export function ingredientKeysForMeal(meal: IngredientMeal) {
  return ingredientsForMeal(meal).map(planIngredientKey);
}

/** Reuse Shopping's staple policy; pantry-category food such as rice still counts. */
export function shareableIngredientKeysForMeal(meal: IngredientMeal) {
  return ingredientsForMeal(meal)
    .filter(
      (ingredient) =>
        classifyShoppingIngredient(ingredient.name) === "required",
    )
    .map(planIngredientKey);
}

export function sharedPlanIngredientCount(
  meal: IngredientMeal,
  keys: readonly string[],
) {
  return sharedPlanIngredientMatch(meal, keys).count;
}

/** Fraction of this recipe's distinct non-staple ingredients covered by retained meals. */
export function sharedPlanIngredientMatch(
  meal: IngredientMeal,
  keys: readonly string[],
) {
  const available = new Set(shareableIngredientKeysForMeal(meal));
  const retained = new Set(keys);
  const count = [...available].filter((key) => retained.has(key)).length;
  // Unmatchable forms still need to be bought. Omitting them from the
  // denominator would overstate coverage (for example fresh vs frozen spinach).
  const requiredCount = meal.ingredients
    ? new Set(
        meal.ingredients
          .filter(
            (line) => classifyShoppingIngredient(line.name) === "required",
          )
          .map(planIngredientKey),
      ).size
    : available.size;
  return { count, fraction: requiredCount ? count / requiredCount : 0 };
}

export function mealPlanningKey(
  meal: Pick<CatalogueMealSummary, "id" | "planningKey">,
) {
  return meal.planningKey ?? `catalogue:${meal.id}`;
}

export function plannedMealKeys(
  rows: readonly import("./plan-display").GuestPlanMealRow[],
) {
  return [
    ...new Set(
      rows.flatMap((row) =>
        row.kind === "planned" ? [mealPlanningKey(row.meal)] : [],
      ),
    ),
  ];
}

export function matchesSharedIngredientKeys(
  meal: IngredientMeal,
  keys: readonly string[] | undefined,
) {
  return keys === undefined || sharedPlanIngredientCount(meal, keys) > 0;
}

export function matchingPlanIngredients(
  meal: Parameters<typeof ingredientKeysForMeal>[0],
  selected: readonly PlanIngredient[],
) {
  const keys = new Set(ingredientKeysForMeal(meal));
  return selected.filter((ingredient) =>
    keys.has(planIngredientKey(ingredient)),
  );
}

export function matchesIngredientKeys(
  meal: Parameters<typeof ingredientKeysForMeal>[0],
  keys: readonly string[] | undefined,
) {
  if (keys === undefined) return true;
  const available = new Set(ingredientKeysForMeal(meal));
  return keys.some((key) => available.has(key));
}

export function retainedPlanIngredientKeys(
  rows: readonly import("./plan-display").GuestPlanMealRow[],
  excludedDate?: string,
) {
  return [
    ...new Set(
      rows.flatMap((row) =>
        row.kind === "planned" && row.date !== excludedDate
          ? shareableIngredientKeysForMeal(row.meal)
          : [],
      ),
    ),
  ];
}
