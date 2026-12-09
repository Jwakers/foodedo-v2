# Bug-fix review — 8 December 2026

Reviewed today's changes from `f899abd` through `b6a559c`, plus the current working tree: Cook popovers and authored ingredient links, floating navigation, recipe-page planning, catalogue bookmarks, shopping feedback, sticky Ingredients navigation and equivalent-ingredient matching.

## Adjustments made during review

- Protected a concurrently created device draft even when it uses a recipe revision absent from the confirming tab's loaded catalogue. A reproduced regression proved the previous code could replace it. The browser now refreshes historical references so reopening can add to the preserved draft.
- Resolved the draft catalogue's default storage key from the active account/household on each render. Cached references carry their storage key, and late refreshes from a previous space are ignored. Explicit guest-continuation reads still use the guest key. A browser check switches between different historical revisions and confirms the other draft is unchanged.
- Invalidated empty authored ingredient-use lists after an ingredient is removed. A reproduced regression showed that an old empty list could suppress a now-unambiguous mention. Cosmetic and quantity-only changes retain their existing behavior.
- Removed the unused-variable lint warning in the promotion tests and updated the operational records with the completed bookmark migration and current highlighter backfill status.

## Implementation checklist — reviewed locally and in development

- [x] Touching a highlighted ingredient opens its amount/note popover; dismissing preserves the cooking step.
- [x] Floating navigation reserves appropriate clearance and fits narrow mobile and desktop widths with accessible targets.
- [x] New recipe generation/import authors ingredient links; exact quote/ID validation and serving scaling are covered. The reported meatball, Alfredo and peri-peri corrections have reviewed production metadata.
- [x] Recipe-page planning creates a one-recipe draft after confirmation, adds directly to an existing draft/current plan, and asks for a replacement only when full. When both plans exist, users choose the destination.
- [x] Shopping removal/error toasts wait for the ingredient drawer to finish closing. Closing content is retained and Undo works, including with reduced motion.
- [x] Cook's Ingredients header and Back control remain visible while scrolling on mobile and desktop.
- [x] Chicken breast/breasts and breast fillet/fillets share a canonical identity in ingredient matching, summaries and Shopping while other cuts/forms remain distinct.
- [x] Catalogue saves use bookmarks, with existing meal plans retaining their selected snapshots. Production's completed migration preserved all 52 saved memberships and protected plan/shopping records.
- [x] Complete the published-catalogue highlighter backfill (verified 9 December): production has validated mappings for all 157 published recipes, with 4,372 references. All public recipe reads and original/doubled-serving mappings pass validation; protected source and personal data are unchanged. Uncertain mentions can remain unlinked. The 151 retired revisions remain a separate historical pass and use the compatibility matcher.

## Validation

- 531 unit tests and 544 backend/rendering tests passed.
- 75 affected browser cases passed, including the cross-tab and household regression checks; four additional built-app checks passed for touch dismissal and floating navigation at 320, 390 and 1280 pixels.
- Lint, typecheck, formatting and whitespace checks passed without lint warnings.
- Web production and Capacitor iOS static-export builds passed.
- Reviewed backend changes compiled and synced to development `bold-walrus-818`. Production access during this review was read-only; the latest working-tree changes still require their normal release.

Temporary review scripts/configurations and duplicate screenshots were removed. Durable migration evidence in the ignored `.catalogue-migration/` directory is retained for audit/recovery. No additional AI recipe generation or backfill was run during this code review.

## Release preparation — 9 December 2026

The published-catalogue backfill has since completed and been promoted separately, as recorded above. The working-tree release also includes the evaluated targeted generation matcher, retaining the culinary writer/review and adding the cheap matching pass after final edits. Removed the temporary candidate-correction hooks, proposal logging and diagnostics introduced for the abandoned backfill approach, together with their now-obsolete tests; the guarded metadata promotion APIs remain intact. No stored recipe or mapping data depends on those removed hooks.

Fresh release checks passed: 531 unit tests, 556 backend/rendering tests, 34 affected Cook/ingredient-reuse/Shopping/planning browser tests, repository-wide formatting, lint, typecheck, web build and Capacitor iOS build. The remote `main` branch matched the local base before committing. The existing Vercel main-branch build deploys both the production website and Convex backend; no further catalogue import or backfill is part of this code release. Local migration/evaluation payloads and unpublished test recipes remain outside Git.
