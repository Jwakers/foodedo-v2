import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { RECIPE_LIMITS } from "../../src/lib/domain/recipes";

type ReadCtx = QueryCtx | MutationCtx;
export const bookmarkRolloutKey = "catalogue-bookmarks-v1" as const;

export async function bookmarkRollout(ctx: ReadCtx) {
  return await ctx.db
    .query("catalogueBookmarkRollouts")
    .withIndex("by_key", (q) => q.eq("key", bookmarkRolloutKey))
    .unique();
}

export async function upsertCatalogueBookmark(
  ctx: MutationCtx,
  ownerId: Id<"users">,
  catalogueMealId: string,
  savedAt: number,
) {
  const existing = await ctx.db
    .query("catalogueBookmarks")
    .withIndex("by_owner_and_catalogue_meal", (q) =>
      q.eq("ownerId", ownerId).eq("catalogueMealId", catalogueMealId),
    )
    .unique();
  if (existing) return false;
  const saved = await ctx.db
    .query("catalogueBookmarks")
    .withIndex("by_owner_and_catalogue_meal", (q) => q.eq("ownerId", ownerId))
    .take(RECIPE_LIMITS.catalogueMeals);
  if (saved.length >= RECIPE_LIMITS.catalogueMeals)
    throw new Error("Saved catalogue exceeds the supported size.");
  await ctx.db.insert("catalogueBookmarks", {
    ownerId,
    catalogueMealId,
    savedAt,
  });
  return true;
}

/** Merge old memberships until old clients and retained snapshots can be retired.
 * recipeId is compatibility metadata only, never the bookmark identity. */
export async function catalogueLibraryMemberships(
  ctx: ReadCtx,
  ownerId: Id<"users">,
) {
  const limit = RECIPE_LIMITS.catalogueMeals;
  const [bookmarks, legacy] = await Promise.all([
    ctx.db
      .query("catalogueBookmarks")
      .withIndex("by_owner_and_catalogue_meal", (q) => q.eq("ownerId", ownerId))
      .take(limit + 1),
    ctx.db
      .query("recipes")
      .withIndex("by_owner_and_source_and_saved_at", (q) =>
        q
          .eq("ownerId", ownerId)
          .eq("source.type", "catalogue")
          .gt("savedAt", 0),
      )
      .take(limit + 1),
  ]);
  if (bookmarks.length > limit || legacy.length > limit)
    throw new Error("Saved catalogue exceeds the supported size.");
  const byMeal = new Map<
    string,
    { catalogueMealId: string; recipeId?: Id<"recipes"> }
  >();
  for (const row of legacy)
    if (
      row.source.type === "catalogue" &&
      !byMeal.has(row.source.catalogueMealId)
    )
      byMeal.set(row.source.catalogueMealId, {
        catalogueMealId: row.source.catalogueMealId,
        recipeId: row._id,
      });
  for (const row of bookmarks)
    if (!byMeal.has(row.catalogueMealId))
      byMeal.set(row.catalogueMealId, { catalogueMealId: row.catalogueMealId });
  if (byMeal.size > limit)
    throw new Error("Saved catalogue exceeds the supported size.");
  return [...byMeal.values()];
}

export async function hasCatalogueBookmark(
  ctx: ReadCtx,
  ownerId: Id<"users">,
  catalogueMealId: string,
) {
  const bookmark = await ctx.db
    .query("catalogueBookmarks")
    .withIndex("by_owner_and_catalogue_meal", (q) =>
      q.eq("ownerId", ownerId).eq("catalogueMealId", catalogueMealId),
    )
    .unique();
  if (bookmark) return true;
  return (
    (await ctx.db
      .query("recipes")
      .withIndex("by_owner_and_catalogue_meal_and_saved_at", (q) =>
        q
          .eq("ownerId", ownerId)
          .eq("source.catalogueMealId", catalogueMealId)
          .gt("savedAt", 0),
      )
      .first()) !== null
  );
}

/** Clear both representations atomically so a concurrent/resumed migration
 * cannot resurrect an unsaved recipe. Snapshot content and IDs are retained. */
export async function removeCatalogueBookmark(
  ctx: MutationCtx,
  ownerId: Id<"users">,
  catalogueMealId: string,
) {
  const bookmark = await ctx.db
    .query("catalogueBookmarks")
    .withIndex("by_owner_and_catalogue_meal", (q) =>
      q.eq("ownerId", ownerId).eq("catalogueMealId", catalogueMealId),
    )
    .unique();
  if (bookmark) await ctx.db.delete(bookmark._id);
  const legacy = await ctx.db
    .query("recipes")
    .withIndex("by_owner_and_catalogue_meal_and_saved_at", (q) =>
      q
        .eq("ownerId", ownerId)
        .eq("source.catalogueMealId", catalogueMealId)
        .gt("savedAt", 0),
    )
    .take(RECIPE_LIMITS.catalogueMeals + 1);
  if (legacy.length > RECIPE_LIMITS.catalogueMeals)
    throw new Error("Too many legacy catalogue saves.");
  for (const row of legacy) await ctx.db.patch(row._id, { savedAt: undefined });
  return bookmark !== null || legacy.length > 0;
}
