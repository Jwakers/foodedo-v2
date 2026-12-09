# Production catalogue ingredient-link backfill

## Development baseline — 8 December 2026

Source: Foodedo V2 production `moonlit-perch-843`. Destination: V2 development `bold-walrus-818`. The copied catalogue contains 157 published recipes and 151 retired revisions, with 264 referenced images. Recipe content, stable catalogue IDs, versions and image IDs match production. Convex document IDs differ between these deployments: 286 matching development recipe IDs were reused and 22 new records were created. Catalogue metadata references were remapped accordingly. Promotion must use **catalogueMealId + version + source fingerprint**, never assume a development document ID is a production document ID.

Accounts, personal recipes, meal plans, slots, shopping data, existing uploaded files and proposal history were excluded from the replacement and verified unchanged. Existing development-only recipe revisions and legacy derived highlight caches were replaced by the production baseline. Production received no writes.

## Acceptance sequence

1. Generate one unpublished recipe in development through the existing editorial workflow. Inspect its authored links, duplicate component ingredients, review findings, stored derived ranges, serving scaling and Cook rendering.
2. Pilot five published recipes, including the reported Vietnamese-style pork meatballs and the peri-peri wraps. Author **links only** against immutable source text, IDs and quantities. An independent review checks coverage and component identity. Structural validation checks quotes, occurrences, IDs, overlaps and bounds. Each recipe has at most four text calls and a nine-minute deadline; no image generation is involved.
3. Persist only accepted links to `catalogueIngredientMappings`, alongside the original recipe fingerprint, authoring version/model and review timestamp. The `catalogueMeals` records remain byte-for-byte unchanged. Failed cases return safe per-call outcomes and do not write accepted metadata and need review before retrying.
4. Inspect the pilot in Cook at authored and adjusted servings. Then continue across the remaining published catalogue. Retired revisions can follow separately for pinned historical plans and recipes.

## Running and resuming

The internal `catalogueIngredientLinkActions:run` action accepts a **development** `mealId`. It refuses AI execution outside `bold-walrus-818`. It skips a revision already accepted for the same source fingerprint. For live runs, call `catalogueIngredientLinks:enqueue` with the explicitly selected development deployment; it returns a scheduled-function ID immediately, avoiding the CLI HTTP connection limit. Inspect that scheduled function and the safe `ingredient_link_call` / `ingredient_link_result` development logs; verify acceptance through `catalogueIngredientLinks:payload`. Do not use `--prod`.

The action authors and reviews the full method from source text and ingredient lines, excluding old inferred caches, then calls `catalogueIngredientLinks:apply`. This mutation rejects changed source content and mismatched step lists, validates links again and regenerates derived mappings. Exact quote positions, occurrences, ID existence and overlaps are code-validated facts; the independent model review focuses on semantic identity, coverage and quantity meaning. Relative halves use labelled recipe totals, remaining portions use remaining labels, and fixed measured quantities use instruction amounts. Catalogue reads prefer accepted authored metadata only when its source fingerprint matches. The legacy deterministic backfill cannot overwrite accepted matching authored metadata.

## Promoting reviewed results later

Export an artifact with `catalogueMealId`, `version`, `sourceFingerprint`, `authoringVersion`, `authoringModel` and the exact `{ id, ingredientUses }` step lists. Exclude development document IDs and derived mapping caches from the portable payload.

Before promotion, compare each artifact revision with the production baseline and the current production recipe. Resolve its production document ID from the stable catalogue identity and version. Reject or separately review absent revisions, changed fingerprints, or a published recipe that has advanced to another version; do not replace newer production content.

After explicit production approval, deploy the compatible optional schema/read path. Public catalogue and personal recipe views project compiled mappings to the existing v1 `origin: deterministic` wire format; stored mappings retain authored provenance. This keeps current iOS clients compatible without waiting for an app-store release. Apply a reviewed batch through `catalogueIngredientLinks:promote`, which resolves stable identities, requires the same published revisions, validates fingerprints and commits atomically. Repeating the same data is idempotent; conflicting reviewed metadata is rejected. Production performs deterministic validation and persistence only: **no production AI backfill runs**. Verify accepted counts, component links and serving-scaled Cook output. Promotion does not publish the development test recipe, copy development accounts, rewrite recipe text or replace production images.

Manual owner edits still invalidate affected carried-over links and use the compatibility fallback until authored again. This catalogue operation does not backfill private recipe snapshots or personal planning data.

## Pilot result — 8 December 2026

The live generation check produced an unpublished turkey rice-bowl proposal with 24 ingredient lines, five steps and 34 authored links. Its Cook rendering and all popovers passed at eight servings. The first catalogue pilot attempted five published recipes:

| Recipe                                                 | Result                                                                               | Accepted links |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------ | -------------: |
| Vietnamese-style lemongrass pork meatball noodle bowls | Accepted; all reported misses and every Cook popover verified at eight servings      |             37 |
| Chicken Alfredo pasta                                  | Accepted; every Cook popover verified at eight servings                              |             32 |
| Peri-peri chicken wraps                                | Held: overlapping authored references in assembly step `step07`                      |              0 |
| Chicken tikka masala                                   | Held: quantity-use label for additional lemon juice failed review                    |              0 |
| Mediterranean baked salmon                             | Held: fixed oil amount and relative lemon portion have incorrect quantity-use labels |              0 |

Each held recipe received one explicit retry after the pilot exposed shared prompt issues. No rejected links were persisted. The accepted recipes have 69 links in total; all 308 source catalogue revisions remain unchanged. During the development pilot, production received no writes.

Local evidence and the portable `reviewed-ingredient-links.json` artifact are saved under the ignored `.catalogue-migration/ingredient-links-2026-12-08/` directory. `pilot-exceptions.json` records the held cases and their latest reasons. The portable payload contains stable catalogue identities, versions, source fingerprints and reviewed step links; it excludes development document IDs.

Before broader runs, resolve and independently review the three held recipes, then continue in bounded batches across the remaining 152 unattempted published recipes. Verify accepted metadata and serving-scaled Cook output per batch, retaining failures for targeted review. The 151 retired revisions follow separately. Promote only accepted metadata after the source and client-compatibility checks above; the unpublished test generation is excluded.

## Reviewed production release — 8 December 2026

Deployed the reviewed backend to `moonlit-perch-843` and the web app to `https://www.foodedo.com` (Vercel deployment `dpl_Fg3Dm6CSaRMhQUdUcXo1BzUeVge7`). Review fixes preserve the v1 client mapping format, invalidate stale authored coverage when ingredient identities are added or renamed, and make catalogue promotion atomic, idempotent and conflict-checked.

Promoted only the two accepted recipes: 37 meatballs links and 32 Alfredo links. Production source fingerprints and published versions matched before promotion. The three held recipes and unpublished test generation were excluded. No production AI backfill ran.

Before/after record hashes prove that all 308 catalogue recipe revisions, 89 personal recipe snapshots, 11 meal plans, 47 meal slots, 11 shopping lists, 570 shopping items, 29 users, two households and three memberships were unchanged. Only `catalogueIngredientMappings` changed, from zero to two records. Public production reads pass the previous client validator. Live anonymous Cook checks verified all 69 popovers at eight servings with no browser errors and confirmed that the website connects to the production backend.

Validation passed: 538 backend tests, 523 unit tests, lint, typecheck, formatting, the web build and the Capacitor iOS web build. Release evidence and before/after integrity hashes remain in the ignored `production-promotion/` directory beneath the local migration folder. One-off scripts, intermediate catalogue dumps and duplicate screenshots were removed. The remaining three held cases, 152 unattempted published recipes and 151 retired revisions still need the development backfill/review process before any later promotion.

## Current state verified during code review — 8 December 2026

The later peri-peri correction resolved the lime-juice and lettuce references, including the previously held overlap. Production now contains three accepted mapping records with 109 references: meatballs (37), Alfredo (32) and peri-peri (40). Read-only production checks confirm 157 published recipes; 154 published recipes still need authored-link backfill, including the two remaining held pilot cases and 152 unattempted recipes. The 151 retired revisions remain a separate historical pass. The highlighter code and reported examples are verified; catalogue-wide historical coverage is not complete.

## Full-catalogue run checkpoint — 9 December 2026

The full published catalogue was verified against anonymous public recipe reads before sending recipe content to the existing AI Gateway authoring pipeline. Model inputs exclude accounts, meal plans and shopping data. The development authoring prompt now distinguishes fixed measured portions from relative or unmeasured remaining portions. During this attempt, temporary correction hooks accepted a proposal with its source fingerprint and required structural validation plus independent semantic review. Those hooks were removed during release cleanup after the targeted backfill completed.

The resumed queue attempted 21 of the 154 outstanding recipes, with no newly accepted mappings. These attempts include provider failures as well as review or structural rejections; a completed scheduler job does not prove acceptance. The remaining 133 recipes were not started in this run. The queue was stopped after repeated immediate provider failures. A single diagnostic review request confirmed HTTP **402** from AI Gateway. Availability must be restored by checking the Gateway credit balance and applicable budgets before further model requests; resetting the ChatGPT usage allowance does not establish Gateway availability.

Checkpoints, filtered call diagnostics, rejected proposals, public-payload verification and the portable accepted metadata remain in the ignored `.catalogue-migration/ingredient-links-full-2026-12-08/` directory. `jobs.json` tracks attempted recipes. No rejected proposal has been promoted, and this run has made no production writes. Accepted coverage remains **3 of 157 published recipes, with 109 references**. The 151 retired revisions remain outside this run.

On resumption, first verify that no ingredient-link jobs remain active and that the provider accepts one controlled request. Then continue in bounded batches, checking for provider errors before scheduling another batch. Retry failed recipes explicitly; inspect stored rejection reasons and correct candidates where needed. Revalidate current source fingerprints and all accepted mappings before production promotion. Never promote an unreviewed candidate or treat a scheduled-function success as reviewed metadata.

## Five-recipe affordability pilot — 9 December 2026

After the user restored Gateway credits, a bounded batch processed five previously unattempted published recipes in development, with at most four running concurrently. No application code changed for this pilot. It finished in 359 seconds, recording $1.121182 in model costs across 17 calls; one failed HTTP 500 call supplied no cost, so the recorded total is not a guaranteed final invoice amount.

Smoky Chicken and Chickpea Stew with Rice passed with 31 references. Lemon Herb Grilled Chicken failed structural validation after repair. Lemon Herb Roasted Chicken Thighs failed review on salt quantity-use labels. Mediterranean Chicken Bake failed review on a missing “raw poultry” reference in a handling instruction. One-Pan Lemon Herb Chicken failed with a Gateway HTTP 500. No further recipes or explicit retries were queued.

Accepted development coverage is now four of 157 published recipes, with 140 references; production remains at three recipes and 109 references. The accepted mappings passed exact source-fingerprint, compiled-reference and original/doubled-serving validation. The low acceptance rate does not support extrapolating the earlier first-pass cost estimate into a reliable catalogue-completion budget. Review the failure criteria and repair strategy before a larger run. Per-recipe costs and outcomes are retained in `five-recipe-pilot-result.json` under the ignored full-run evidence directory.

## Targeted text-matching comparison — 9 December 2026

The same five recipes were processed with a temporary local script using `openai/gpt-4.1-mini`, one structured-output call per recipe. Input contains only ingredient names, component/quantity context and method text, keyed by numeric indices. Output contains ingredient keys and exact quotes. There is no culinary review, quantity classification, reasoning configuration or model repair loop. Existing code checks IDs, whole-word quote occurrences and overlaps; invalid or conflicting individual matches are discarded. Popovers conservatively label quantities as recipe totals.

The five calls finished in 24.394 seconds and cost $0.0042692 in reported Gateway usage. Manual inspection caught incorrect prepared-component matches, including marinade to garlic and lemon-herb mixture to lemon. A local filter removed those proposals, then structural validation was rerun without further model calls. Some mentions remain unlinked; structural validity is not proof of complete coverage. The model correctly distinguished the separate zest/juice and wedge lemon entries.

Saved the four previously unaccepted recipes in development with 27, 28, 24 and 18 references respectively (97 new links). Preserved the stew's existing 31 reviewed links. Development now has eight accepted recipes and 237 references, with 149 published recipes outstanding. Exact source fingerprints, compiled mappings and original/doubled-serving views passed validation. Production remains unchanged. No application or deployed backend code was added for this comparison; the temporary matcher and its input/output evidence remain in the ignored full-run directory until the backfill is finished.

## Published development backfill complete — 9 December 2026

Following the user's Cook review, processed all 149 outstanding published recipes with the same targeted GPT-4.1 mini matcher, four requests concurrently. All 149 calls completed without provider failures in 204.293 seconds. Gateway reported **$0.1385884** for this full run. Including the earlier five-recipe targeted comparison, targeted-model spend is $0.1428576; earlier failed culinary-review attempts are separate.

Before persistence, reviewed 66 lexical flags and 22 duplicate-name ingredient groups. Removed 84 prepared-component or ambiguous links and recovered 70 direct mentions in omitted step rows using unambiguous exact quote/ingredient matches from elsewhere in the same recipe. Corrected the Swedish meatballs' mash-butter identity and the chicken-and-spinach pasta's serving-Parmesan identity. No additional model calls were needed. Coverage is intentionally conservative: a recipe having validated metadata does not mean every possible mention is linked.

Applied 149 recipes through six atomic development batches, adding 4,135 references while preserving the eight already accepted recipes. **Development now has 157 of 157 published recipes with metadata and 4,372 references.** All persisted links pass exact source-fingerprint comparison against development and the copied production baseline, compiled-reference validation and original/doubled-serving validation. The 151 retired revisions remain outside this published-catalogue pass.

Fresh before/after per-record hashes confirm all 308 catalogue source revisions, 86 personal recipes, 15 meal plans, 78 slots, 17 shopping lists, 782 shopping items, accounts, households, memberships, bookmarks and rollout records are unchanged. Production mappings were read back and remain unchanged at three accepted recipes. No production writes were made. The validated 157-recipe portable payload is `reviewed-ingredient-links.json` in the ignored full-run directory; `validation.json`, `targeted-full-integrity.json`, model outputs and cleanup decisions preserve verification evidence. Temporary targeted-matcher scripts were removed after successful validation. Production promotion remains a separate next step using the existing guarded mutation and current production source checks.

## Published production promotion complete — 9 December 2026

Following explicit user approval, promoted the validated metadata to production `moonlit-perch-843` through seven atomic batches using the existing `catalogueIngredientLinks:promote` mutation. Current published recipe identities, versions and fingerprints were checked against all 157 payload entries before writing. Production performs deterministic validation only; no AI calls or code deployment were needed. The three existing mapping documents were preserved byte-for-byte; 154 new documents were added.

**Production now has metadata for all 157 published recipes, containing 4,372 links.** Anonymous public API reads of every recipe match the validated mappings, retain the existing-client wire format, and pass original/doubled-serving validation. Coverage is conservative, so uncertain mentions can remain unlinked. The 151 retired revisions were not included.

Fresh before/after record hashes confirm no changes to all 308 catalogue source revisions, 89 personal recipes, 11 meal plans, 47 slots, 11 shopping lists, 570 shopping items, 29 users, two households, three memberships, 52 bookmarks or the bookmark rollout record. Only `catalogueIngredientMappings` changed. Evidence is retained in the ignored full-run directory as `production-promotion-preflight.json`, `production-promotion-applied.json`, `production-promotion-integrity.json`, `production-promotion-public-verification.json`, current source data, mapping snapshots and protected-table hashes. Temporary production verification scripts were removed after completion.
