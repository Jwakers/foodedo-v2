import { formatCountUnit, parseDisplayQuantity } from "./ingredient-amounts";
import type { RecipeIngredientLine, ShoppingCategory } from "./recipes";
import {
  formatDisplayAmount,
  normaliseImportedDisplayAmount,
} from "./recipe-normalization";
import {
  normaliseIngredientName,
  shoppingIngredientDisplayName,
} from "./ingredient-names";

export { normaliseIngredientName } from "./ingredient-names";

export const SHOPPING_LIST_LIMITS = {
  items: 500,
  itemName: 160,
} as const;

export type ShoppingListRecipe<TRecipeId extends string = string> = {
  recipeId: TRecipeId;
  title: string;
  requestedServings?: number;
  date?: string;
  ingredients: readonly RecipeIngredientLine[];
};

export type ShoppingListCategory = ShoppingCategory;
export type ShoppingTreatment = "required" | "staple" | "omit";

const OMITTED_INGREDIENT_NAMES = new Set([
  "water",
  "tap water",
  "boiling water",
  "boiled water",
  "hot water",
  "warm water",
  "cold water",
  "lukewarm water",
]);

const STAPLE_INGREDIENT_NAMES = new Set([
  "salt",
  "table salt",
  "sea salt",
  "fine salt",
  "fine sea salt",
  "flaky sea salt",
  "kosher salt",
  "salt and pepper",
  "salt and black pepper",
  "black pepper",
  "black peppercorns",
  "white pepper",
  "olive oil",
  "extra virgin olive oil",
  "extra-virgin olive oil",
  "vegetable oil",
  "sunflower oil",
  "rapeseed oil",
  "canola oil",
  "neutral oil",
  "neutral cooking oil",
  "cooking oil",
]);

export type ShoppingListSource<TRecipeId extends string = string> = {
  recipeId: TRecipeId;
  recipeTitle: string;
  requestedServings?: number;
  date: string | null;
  amount: string;
};

export type DerivedShoppingListItem<TRecipeId extends string = string> = {
  name: string;
  displayName: string;
  category: ShoppingListCategory;
  treatment: Exclude<ShoppingTreatment, "omit">;
  detailLines: string[];
  sourceRecipeIds: TRecipeId[];
  sources: ShoppingListSource<TRecipeId>[];
};

export class ShoppingListValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ShoppingListValidationError";
  }
}

export function shoppingItemIdentityKey(
  name: string,
  category: ShoppingCategory,
) {
  return `${normaliseIngredientName(name)}\0${category}`;
}

export function deriveShoppingListItems<TRecipeId extends string>(
  recipes: readonly ShoppingListRecipe<TRecipeId>[],
): DerivedShoppingListItem<TRecipeId>[] {
  const itemsByKey = new Map<string, DerivedShoppingListItem<TRecipeId>>();

  for (const recipe of recipes) {
    for (const ingredient of recipe.ingredients) {
      const treatment = classifyShoppingIngredient(ingredient.name);
      if (treatment === "omit") continue;
      const key = shoppingItemIdentityKey(
        ingredient.name,
        ingredient.shoppingCategory,
      );
      const existingItem = itemsByKey.get(key);
      const detailLine = ingredientDetailLine(ingredient, recipe.title);
      const source = {
        recipeId: recipe.recipeId,
        recipeTitle: recipe.title,
        ...(recipe.requestedServings === undefined
          ? {}
          : { requestedServings: recipe.requestedServings }),
        date: recipe.date ?? null,
        amount: ingredientAmount(ingredient),
      };

      if (existingItem === undefined) {
        itemsByKey.set(key, {
          name: ingredient.name.trim(),
          displayName: "",
          category: ingredient.shoppingCategory,
          treatment,
          detailLines: [detailLine],
          sourceRecipeIds: [recipe.recipeId],
          sources: [source],
        });
        continue;
      }

      existingItem.detailLines.push(detailLine);
      existingItem.sources.push(source);
      if (!existingItem.sourceRecipeIds.includes(recipe.recipeId)) {
        existingItem.sourceRecipeIds.push(recipe.recipeId);
      }
    }
  }

  return [...itemsByKey.values()].map((item) => ({
    ...item,
    displayName: formatShoppingItemDisplayName(item.name, item.sources),
  }));
}

export function classifyShoppingIngredient(name: string): ShoppingTreatment {
  const normalizedName = normaliseIngredientName(name);
  if (OMITTED_INGREDIENT_NAMES.has(normalizedName)) return "omit";
  if (STAPLE_INGREDIENT_NAMES.has(normalizedName)) return "staple";
  return "required";
}

export function formatShoppingItemDisplayName<TRecipeId extends string>(
  name: string,
  sources: readonly ShoppingListSource<TRecipeId>[],
) {
  if (sources.length === 0) return name;
  const parsedAmounts = sources.map((source) => parseAmount(source.amount));
  if (parsedAmounts.some((amount) => amount === null)) return name;

  const amounts = parsedAmounts.filter(
    (amount): amount is NonNullable<typeof amount> => amount !== null,
  );
  const unit = amounts[0]?.unit ?? "";
  if (amounts.some((amount) => amount.unit !== unit)) return name;

  const quantity = amounts.reduce(
    (total, amount) => total + amount.quantity,
    0,
  );
  const quantityLabel = Number.isInteger(quantity)
    ? String(quantity)
    : String(Number(quantity.toFixed(2)));

  if (unit === "whole" || unit === "piece" || unit === "") {
    return `${formatDisplayAmount(quantityLabel)} ${shoppingIngredientDisplayName(name, quantity)}`;
  }
  // Garlic uses the conventional English order “garlic cloves”.
  if (normaliseIngredientName(name) === "garlic" && unit === "clove") {
    return `${formatDisplayAmount(quantityLabel)} ${shoppingIngredientDisplayName(name)} ${formatCountUnit(unit, quantity)}`;
  }
  const amountLabel = formatDisplayAmount(
    `${quantityLabel} ${formatCountUnit(unit, quantity)}`,
  );
  return `${amountLabel} ${shoppingIngredientDisplayName(
    name,
    countableIngredientQuantity(unit, quantity),
  )}`;
}

/** Compare requirements without dropping repeated amounts that cannot be totalled. */
export function shoppingRequirementsKey(
  name: string,
  sources: readonly ShoppingListSource[],
) {
  const combined = formatShoppingItemDisplayName(name, sources);
  return JSON.stringify(
    combined !== name
      ? [combined]
      : sources.map((source) => source.amount.trim()).toSorted(),
  );
}

export function prepareManualShoppingItemName(name: string) {
  const normalised = name.trim().replace(/\s+/g, " ");
  if (normalised.length === 0) {
    throw new ShoppingListValidationError("Enter an item to add.");
  }
  if (normalised.length > SHOPPING_LIST_LIMITS.itemName) {
    throw new ShoppingListValidationError(
      `Shopping items must be ${SHOPPING_LIST_LIMITS.itemName} characters or fewer.`,
    );
  }
  return normalised;
}

function ingredientDetailLine(
  ingredient: RecipeIngredientLine,
  recipeTitle: string,
) {
  const amount = ingredientAmount(ingredient);
  const detail = [amount, ingredient.note]
    .filter((value): value is string => value !== undefined && value !== "")
    .join(", ");

  return detail === "" ? recipeTitle : `${detail} · ${recipeTitle}`;
}

function ingredientAmount(ingredient: RecipeIngredientLine) {
  return normaliseImportedDisplayAmount(ingredient) ?? "";
}

function parseAmount(amount: string) {
  const match = amount
    .trim()
    .match(/^((?:\d+)?[¼½¾⅓⅔⅛⅜⅝⅞]|\d+(?:\.\d+)?)\s*(.*)$/);
  if (!match) return null;
  return {
    quantity: parseDisplayQuantity(match[1])!,
    unit: normaliseUnit(match[2]?.trim().toLowerCase() ?? ""),
  };
}

/**
 * Spoons and piece-counts name one item at a time: “½ tsp chilli”,
 * “½ slice cucumber”. Packages and weights are not a count of the
 * ingredient, so “1 tin tomatoes” and “0.5 kg tomatoes” stay plural.
 */
function countableIngredientQuantity(unit: string, quantity: number) {
  return /^(?:tsp|tbsp|teaspoons?|tablespoons?|slices?|pieces?|whole)?$/i.test(
    unit,
  )
    ? quantity
    : undefined;
}

function normaliseUnit(unit: string) {
  return unit.replace(
    /\b(tins|cans|cloves|bunches|heads|packets|handfuls|slices|pieces|packs)$/,
    (plural) => (plural === "bunches" ? "bunch" : plural.slice(0, -1)),
  );
}
