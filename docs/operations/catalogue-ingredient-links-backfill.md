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
