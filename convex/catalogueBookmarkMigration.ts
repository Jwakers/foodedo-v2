import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import {
  bookmarkRollout,
  bookmarkRolloutKey,
  upsertCatalogueBookmark,
} from "./lib/catalogueBookmarks";

const progress = v.object({
  complete: v.boolean(),
  scanned: v.number(),
  created: v.number(),
});

/** Checkpointed, additive migration. Never rewrites or deletes recipe snapshots. */
export const migrateBatch = internalMutation({
  args: {},
  returns: progress,
  handler: async (ctx) => {
    const state = await bookmarkRollout(ctx);
    if (state?.complete)
      return { complete: true, scanned: state.scanned, created: state.created };
    const result = await ctx.db.query("recipes").paginate({
      cursor: state?.cursor ?? null,
      numItems: 20,
      maximumBytesRead: 2 * 1024 * 1024,
    });
    let created = state?.created ?? 0;
    for (const row of result.page) {
      if (
        row.source.type !== "catalogue" ||
        row.savedAt === undefined ||
        row.savedAt <= 0
      )
        continue;
      const ownerId = ctx.db.normalizeId("users", row.ownerId);
      if (!ownerId || !(await ctx.db.get(ownerId))) continue;
      if (
        await upsertCatalogueBookmark(
          ctx,
          ownerId,
          row.source.catalogueMealId,
          row.savedAt,
        )
      )
        created++;
    }
    const fields = {
      key: bookmarkRolloutKey,
      mode: "bridge" as const,
      cursor: result.isDone ? null : result.continueCursor,
      complete: result.isDone,
      scanned: (state?.scanned ?? 0) + result.page.length,
      created,
    };
    if (state) await ctx.db.patch(state._id, fields);
    else await ctx.db.insert("catalogueBookmarkRollouts", fields);
    return { complete: fields.complete, scanned: fields.scanned, created };
  },
});

export const status = internalQuery({
  args: {},
  returns: v.object({
    mode: v.union(v.literal("bridge"), v.literal("bookmarks")),
    ...progress.fields,
  }),
  handler: async (ctx) => {
    const state = await bookmarkRollout(ctx);
    return {
      mode: state?.mode ?? "bridge",
      complete: state?.complete ?? false,
      scanned: state?.scanned ?? 0,
      created: state?.created ?? 0,
    };
  },
});

/** Phase-two gate; rollback uses bridge, which still reads all bookmarks. */
export const setMode = internalMutation({
  args: { mode: v.union(v.literal("bridge"), v.literal("bookmarks")) },
  returns: v.null(),
  handler: async (ctx, { mode }) => {
    const state = await bookmarkRollout(ctx);
    if (!state?.complete)
      throw new Error(
        "Complete the catalogue bookmark migration before switching modes.",
      );
    await ctx.db.patch(state._id, { mode });
    return null;
  },
});
