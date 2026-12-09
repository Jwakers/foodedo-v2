# Catalogue bookmark rollout

Saving a catalogue recipe keeps a stable catalogue identity in the account's library. Saved content and new planning follow the current published recipe. Existing plans, history and shopping lists keep the exact recipe snapshots and references they already use. Catalogue customisation is not introduced.

## Phase 1: additive compatibility release

Deploy the two new tables and compatible readers/writers first. With no rollout record, mode defaults to `bridge`. Heart saves still maintain a legacy snapshot and also record a bookmark in the same transaction. Reads merge both representations by stable catalogue identity; unsaves clear both atomically. The existing snapshot-returning save API remains available for older callers. Current web/native heart controls only need catalogue identity; the optional legacy `recipeId` is not used for routing.

Planning considers catalogue preferences using current public revisions instead of preferring stale saved snapshots. This affects new choices only. Existing recipe IDs, plan slots, quantities, images and shopping data remain unchanged.

Before production release, run backend/unit checks, web and iOS builds, and rehearse both phases on development. Record hashes of existing recipe snapshots, meal plans, slots and shopping data and the per-account union of legacy catalogue memberships.

## Phase 2: membership migration and cutover

1. Call internal `catalogueBookmarkMigration:migrateBatch` with `{}` on the explicit target deployment. Each transaction scans at most 20 recipe rows and checkpoints its own cursor. Continue until `complete: true`.
2. Verify bookmark identity/ownership coverage equals the pre-migration legacy membership union. Retain unavailable/retired identities; visibility continues to follow the current catalogue. Check record hashes: migration changes only `catalogueBookmarks` and `catalogueBookmarkRollouts`.
3. Repeat `migrateBatch` after completion to verify no further writes. Completion is required before internal `catalogueBookmarkMigration:setMode` accepts `{ "mode": "bookmarks" }`.
4. Enable bookmark mode. Normal heart saves now create no recipe copy. Existing plans continue to use their snapshots; legacy snapshot-returning callers still work. Verify Saved filtering, heart reversal, shared-member planning preferences and exact-version plan behaviour.

Migration never deletes or rewrites old recipes or clears their saved flags. This retains a rollback source and compatibility with existing links. A concurrent unsave removes the bookmark and clears legacy membership together; serialized transactions prevent the migration from reintroducing it. Deleted account owners are skipped and account cleanup removes their bookmarks.

## Recovery

Pause simply by not calling the next batch. Resume with the same empty argument object; the checkpoint is stored in the deployment. Repeated or overlapping batch calls are serialized and idempotent.

After completion, `setMode({ "mode": "bridge" })` restores dual-write saves. Bridge readers still include bookmark-only saves made after cutover. Roll back code only to the phase-one compatibility release, not to a pre-bookmark backend. Do not delete the new tables or old snapshots as part of rollback.

The legacy records and read fallback can be removed in a separate future cleanup after client adoption and rollback retention have been reviewed. This rollout does not require that cleanup and does not add catalogue editing.

## Development rehearsal — 8 December 2026

Rehearsed on `bold-walrus-818`: five batches scanned 85 recipe rows and copied all 14 saved catalogue memberships. Hashes confirmed that all 85 snapshots, 15 plans, 78 slots, 17 shopping lists and 774 shopping items were unchanged, along with accounts, household membership and catalogue data. Repeating the completed migration performed no bookmark writes; bookmark-only mode was enabled after the coverage check. Synthetic tests also cover bridge rollback, concurrent unsaves, duplicate versions, ownership and account deletion. Evidence remains in the ignored `.catalogue-migration/catalogue-bookmarks-2026-12-08/` folder.

## Production completion — 8 December 2026

Compatibility release `cff5371` was deployed before the migration. Five batches scanned all 89 recipe snapshots and copied all 52 saved catalogue memberships. Coverage checks and per-record hashes verified that accounts, household membership, all 89 snapshots, 11 plans, 47 slots, 11 shopping lists, 570 shopping items and 308 catalogue revisions were unchanged. A completed migration rerun performed no bookmark writes. Bookmark-only mode was then enabled on `moonlit-perch-843`; the live Cook smoke check passed. The migration evidence and cutover status remain in the ignored deployment-specific evidence directory. This migration is complete and does not need to be rerun for the remaining UI fixes.
