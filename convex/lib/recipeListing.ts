import { maximumPlanSlots } from "./activePlan";
import { RECIPE_LIMITS } from "../../src/lib/domain/recipes";
import { v } from "convex/values";
import {
  matchesIngredientKeys,
  sharedPlanIngredientMatch,
  matchesSharedIngredientKeys,
} from "../../src/lib/domain/ingredient-helpers";
import type { RecipeIngredientLine } from "../../src/lib/domain/recipes";
import type { PaginationOptions } from "convex/server";
import { filterRecipes } from "../../src/lib/domain/recipe-filtering";
import { filterCatalogueMealsBySearch } from "../../src/lib/domain/recipe-search";
import type { ProteinCategory, CostBand } from "../../src/lib/domain/recipes";
import { proteinCategoryValidator } from "./recipeValidators";
import { catalogueBrowseKeys } from "./catalogue";

export const listingFilterArgs = {
  excludedPlanningKeys: v.optional(v.array(v.string())),
  ingredientKeys: v.optional(v.array(v.string())),
  sharedIngredientKeys: v.optional(v.array(v.string())),
  searchQuery: v.optional(v.string()),
  under30Minutes: v.optional(v.boolean()),
  budgetFriendly: v.optional(v.boolean()),
  proteinCategories: v.optional(v.array(proteinCategoryValidator)),
  sort: v.optional(
    v.union(
      v.literal("recommended"),
      v.literal("quickest"),
      v.literal("lowest-cost"),
    ),
  ),
};

type ListingFilters = {
  excludedPlanningKeys?: string[];
  ingredientKeys?: string[];
  sharedIngredientKeys?: string[];
  searchQuery?: string;
  under30Minutes?: boolean;
  budgetFriendly?: boolean;
  proteinCategories?: ProteinCategory[];
};

export function matchesRecipeListing(
  recipe: {
    ingredients?: RecipeIngredientLine[];
    title: string;
    description?: string;
    prepMinutes?: number;
    cookMinutes?: number;
    costBand?: CostBand;
    proteinCategory?: ProteinCategory;
  },
  filters: ListingFilters,
  planningKey?: string,
) {
  return (
    (!planningKey || !filters.excludedPlanningKeys?.includes(planningKey)) &&
    matchesIngredientKeys(recipe, filters.ingredientKeys) &&
    matchesSharedIngredientKeys(recipe, filters.sharedIngredientKeys) &&
    filterRecipes(
      [{ ...recipe, proteinCategory: recipe.proteinCategory ?? "meat-free" }],
      {
        under30Minutes: filters.under30Minutes ?? false,
        budgetFriendly: filters.budgetFriendly ?? false,
        proteinCategories: filters.proteinCategories ?? [],
      },
    ).length > 0 &&
    filterCatalogueMealsBySearch([recipe], filters.searchQuery ?? "").length > 0
  );
}

export function validateIngredientListingFilters(filters: ListingFilters) {
  if (
    filters.excludedPlanningKeys &&
    (filters.excludedPlanningKeys.length > maximumPlanSlots + 1 ||
      filters.excludedPlanningKeys.some((key) => key.length > 200))
  )
    throw new Error("Too many planned recipe exclusions.");
  for (const keys of [filters.ingredientKeys, filters.sharedIngredientKeys]) {
    if (
      keys &&
      (keys.length > maximumPlanSlots * RECIPE_LIMITS.ingredientLines ||
        keys.some((key) => key.length > 200))
    ) {
      throw new Error("Too many ingredient filters.");
    }
  }
}

/** Bound sparse-search scans, including reactive page refreshes. */
export function listingPaginationOptions(opts: PaginationOptions) {
  return {
    ...opts,
    numItems: Math.min(Math.max(opts.numItems, 1), 50),
    maximumRowsRead: Math.min(opts.maximumRowsRead ?? 256, 256),
    maximumBytesRead: Math.min(
      opts.maximumBytesRead ?? 4 * 1024 * 1024,
      4 * 1024 * 1024,
    ),
  };
}

/** Descending indexes preserve newest-saved-first ordering within equal ranks. */
export function personalRecipeBrowseKeys(
  recipe: Parameters<typeof catalogueBrowseKeys>[0],
) {
  const keys = catalogueBrowseKeys(recipe);
  return {
    browseDuration: -keys.browseDuration,
    browseCostRank: -keys.browseCostRank,
  };
}

type SharedRank = [number, number, string];
function compareSharedRank(a: SharedRank, b: SharedRank) {
  return a[0] - b[0] || a[1] - b[1] || (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0);
}
function readSharedCursor(cursor: string): SharedRank {
  const parsed: unknown = JSON.parse(cursor);
  if (
    !Array.isArray(parsed) ||
    parsed.length !== 4 ||
    parsed[0] !== "ingredient-match-v1" ||
    typeof parsed[1] !== "number" ||
    !Number.isFinite(parsed[1]) ||
    typeof parsed[2] !== "number" ||
    !Number.isFinite(parsed[2]) ||
    typeof parsed[3] !== "string"
  )
    throw new Error("Invalid ingredient matching cursor.");
  return [parsed[1], parsed[2], parsed[3]];
}

/** Rank the complete bounded set, then paginate by stable rank keys.
 * Respect endCursor so reactive pages stay joined when recipes change.
 */
export async function sharedRecipePage<
  T extends { _id: string; ingredients: RecipeIngredientLine[] },
>(recipes: readonly T[], keys: readonly string[], opts: PaginationOptions) {
  const ranked = recipes
    .map((recipe) => {
      const { fraction, count } = sharedPlanIngredientMatch(recipe, keys);
      return { recipe, rank: [-fraction, -count, recipe._id] as SharedRank };
    })
    .sort((a, b) => compareSharedRank(a.rank, b.rank));
  const start = opts.cursor ? readSharedCursor(opts.cursor) : null;
  const end = opts.endCursor ? readSharedCursor(opts.endCursor) : null;
  const after = ranked.filter(
    (row) => !start || compareSharedRank(row.rank, start) > 0,
  );
  const page = end
    ? after.filter((row) => compareSharedRank(row.rank, end) <= 0)
    : after.slice(0, listingPaginationOptions(opts).numItems);
  return {
    page: page.map((row) => row.recipe),
    isDone: end
      ? !after.some((row) => compareSharedRank(row.rank, end) > 0)
      : page.length === after.length,
    continueCursor:
      opts.endCursor ??
      (page.length
        ? JSON.stringify([
            "ingredient-match-v1",
            ...page[page.length - 1]!.rank,
          ])
        : (opts.cursor ?? "")),
  };
}
