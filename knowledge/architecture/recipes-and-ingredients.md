# Recipes and ingredients

Recipes are the durable food unit used by Decide, Plan, Shop, Cook, and Remember. The first implementation must preserve useful information without turning recipe capture into taxonomy maintenance.

## Content boundaries

- A `CatalogueMeal` is versioned Foodedo product content available equally to guests and accounts. Its stable internal ID is separate from its unique, human-readable catalogue URL slug.
- A `Recipe` stores private imported/manual content or a version-pinned planning snapshot owned by an account or household. Catalogue snapshots are retained for planning integrity and are not an editing feature.
- Plans may create a private snapshot for referential integrity without presenting it as explicitly saved.
- Saving catalogue content is membership by stable catalogue identity in `catalogueBookmarks`. Saved reads and future planning use the current published revision. Plans and history retain their original version-pinned recipe snapshots.
- **Save recipe / the heart** toggles catalogue membership in Saved. This is the app's favouriting action; it does not create a separate preference record.
- The authenticated planning candidate pool prefers saved catalogue identities and eligible private manual recipes; catalogue choices use the current public revision. Imported recipes remain explicit manual choices. Later scoring may add favourites, cooking history, recency, context, and explicit preferences without changing plan storage.
- Future public publishing is a separate concern. Do not represent it with a nullable owner or an `isPublic` flag on a personal recipe.

## Catalogue lifecycle

Catalogue hearts share `useCatalogueRecipeLibrary` across discovery, listing cards and recipe headers. The hook uses Convex `withOptimisticUpdate` on `listSavedCatalogueMeals`: hearts change immediately and remain interactive while requests are pending, with no busy spinner. The authenticated `setCatalogueMealSaved` mutation accepts explicit desired membership by catalogue identity, so rapid reversals never depend on a temporary recipe ID. Convex rebases pending updates and rolls them back on failure; the caller surfaces an error toast. Un-saving retains snapshots referenced by plans or shopping lists. Guest hearts still preserve a save intent and request sign-in before any personal mutation; the resumed save uses the same optimistic path.

The standard catalogue is public, non-personal Convex content. Each stable meal identity has independently versioned `catalogueMeals` rows with `staging`, `published`, or `retired` status and a typed Convex storage image ID. Exactly one revision per meal may be published. Published rows form the current catalogue; retired rows remain readable so guest drafts and explicit save requests can resolve the exact meal revisions they pinned. This supports frequent one-at-a-time publishing without cloning the rest of the catalogue.

Shared detail and Cook routes are static client shells at `/recipes/view?slug=…` and `/recipes/cook?slug=…`. They resolve content from Convex after hydration, so the Capacitor bundle does not embed catalogue data. Public web discovery uses separate web-only routes at `/recipes` and `/recipes/[slug]`, within the shared product interface. Recipe pages prebuild and revalidate every 24 hours; unbuilt slugs generate on demand from a direct published-slug lookup. Directory output and its shared published-list cache refresh every 30 minutes. The combined web sitemap refreshes every 60 seconds for the blog and reads that same catalogue list cache. Native routes and fetching remain unchanged. See [Public recipes](../../docs/public-recipes.md). See [technical-spec.md](../../docs/technical-spec.md) and [ADR 0002](../decisions/0002-nextjs-web-capacitor-runtime.md).

Generation creates an administrator-private candidate in `catalogueProposals`, never a public meal. The manual editorial workflow validates and reviews the recipe, generates an image after text approval, and requires separate image approval before publishing one immutable catalogue revision. Admin access uses a server-side Clerk subject allowlist. Analysis metadata and operational runs live separately from catalogue and personal recipes; see [catalogue generation](../../docs/catalogue-generation.md). Guests can read published standard revisions without authentication; premium delivery remains a separate, server-entitled concern. Heart saves validate the trusted catalogue revision on the server and, after migration cutover, write only a bookmark. The older snapshot-returning save API remains a compatibility adapter; new plan creation still obtains an exact-version snapshot.

## Ingredient lines

The authored line remains the source of truth. Keep a stable line ID, ingredient name, human-readable quantity, optional unit, and optional note. The note currently preserves preparation and qualifiers such as “finely chopped”, “drained”, or “at room temperature”; this information has not been discarded. Preserve expressions such as “1 × 400g tin” or “to taste”; structured interpretation must not destroy the original meaning.

Do not require a separate structured `preparation` field until Cook or Shop needs to distinguish preparation reliably from other qualifiers. Imported qualifiers remain in the preserved note. If a stronger need appears, add optional enrichment or split the preserved note through a migration; do not make recipe entry harder or lose the original wording in anticipation.

A canonical ingredient catalogue may be introduced when Shop or allergy assistance proves the need. Resolution must be optional enrichment: unresolved lines remain valid, and arbitrary user input must never create global taxonomy records automatically.

Shopping aggregation should group confident canonical matches but add quantities only when units are compatible or a safe conversion exists. Otherwise show the related quantities together rather than inventing precision. The current lightweight enrichment is a code-owned, explicit whole-name alias table (`src/lib/domain/ingredient-names.ts`) for common plurals and synonyms, shared by grouping, reconciliation, legacy source lookup and display. It preserves shopping categories and authored recipe content, leaves unknown names valid, and never strips qualifiers or applies general stemming. This is not a global ingredient catalogue.

Canonical and inferred allergen data can support warnings and filtering, but cannot guarantee that a user-authored recipe is allergen-free. Ambiguous or unresolved lines must remain visible as such.

## MVP selection metadata

The approved Swap Meal flow needs a small set of recipe selection facets. Time and approximate cost may be unknown; **protein category is required on every recipe**. These are selection metadata, not a general recipe taxonomy.

```ts
type ProteinCategory =
  | "chicken"
  | "turkey"
  | "beef"
  | "pork"
  | "lamb"
  | "fish"
  | "meat-free"
  | "other";

type RecipeSelectionMetadata = {
  proteinCategory: ProteinCategory;
  prepMinutes?: number;
  cookMinutes?: number;
  costBand?: "budget" | "standard" | "premium";
};
```

- **Time:** display and compare the sum of the trustworthy time components that are present. A recipe may legitimately supply only preparation or cooking time; zero is valid when explicitly stated. If neither component is known, the total is unknown and does not satisfy an active time constraint.
- **Protein choice:** `proteinCategory` is required on every catalogue meal and every personal recipe. Allowed values are `chicken`, `turkey`, `beef`, `pork`, `lamb`, `fish`, `meat-free`, and `other`. It names the primary consumer-facing protein choice used by the approved filter—not every ingredient in the dish and not a nutritional claim. Prefer one clear primary (for example a chicken and vegetable traybake is `chicken`). Use `turkey` when turkey is the primary protein, including breast, thigh, mince and leftover turkey; do not classify it as chicken or other. Use `fish` for fish and seafood mains. Use `meat-free` when the primary protein is not animal flesh (beans, lentils, tofu, eggs, cheese, vegetable-forward mains). `other` keeps game and unfamiliar primaries honest instead of forcing them into an incorrect category.
- **Approximate cost:** `costBand` is optional for MVP and remains one of `budget`, `standard`, or `premium`. Keep this simple three-band model for now rather than a finer 0–10 index; revisit only if editorial banding proves too coarse. For the MVP catalogue it is assigned and reviewed editorially. The product does not expose a currency amount or imply live supermarket pricing.

The approved **Budget friendly** filter matches the `budget` band. **Lowest cost first** orders known bands from budget to premium and retains the normal recommendation rank within a band. Recipes with unknown cost remain valid but are excluded by a cost filter and ordered after known bands when the user explicitly requests cost ordering.

Filtering and sorting must share these fields and unknown-value rules for time and cost. Protein filtering assumes every recipe has a category. Add deterministic tests for time boundaries, each protein option, cost-band ordering, ties, and unknown time/cost metadata.

A later regional cost estimator may replace the editorial band when Foodedo has structured quantities, safe unit conversion, region/currency context, a maintained price source, and sufficient catalogue coverage. That estimator must preserve the same selection contract and label any displayed monetary value as an estimate.

Editorial descriptions visible in Plan Review—such as **Comfort food**, **Fresh and filling**, **Easygoing**, and **Light and bright**—remain flavour copy. Do not treat them as categories until a controlled vocabulary, authoring rules, and a concrete recommendation or filtering use have been approved.

## Cook Mode enrichment

Cook Mode is an MVP view of recipe content. The approved design requires two explicit enrichments:

- an optional `preheat` value for a reliably authored oven temperature; and
- zero or more stable timer cues on a method step, each with an ID, concise label, and duration in seconds.

```ts
type RecipePreheat = {
  appliance: "oven";
  temperatureC: number;
};

type RecipeTimerCue = {
  id: string;
  label: string;
  durationSeconds: number;
};
```

For the initial contract, preheat is oven-specific and stores a Celsius temperature. Show **Before you start — Preheat oven to …** only when that explicit value exists. Do not infer preheating merely because a later step contains a cooking temperature.

Timer cues are authored recipe content. Starting one creates local Cook-session state that can persist while the user moves to later steps or opens Ingredients. Cook progress, preparation checks, and timers are not recipe mutations or backend entities. Generation and import normalization author timer cues from explicit actionable method durations and directly referenced notes. Ranges use the earliest check time; preserve the full range, per-side/per-batch qualifiers and doneness guidance in prose. Never invent step timers from summary times or untimed instructions. Imported cues pass through correction, recovery and draft completion. Older personal imports are not automatically migrated.

Every Cook surface must consume the same serving-scaled ingredient model. Mise en place, contextual **You'll need** quantities, All Ingredients, and Shop must not calculate or hard-code divergent values. Human expressions such as `to taste`, packets, handfuls, and whole items require cooking-friendly rules rather than naive decimal multiplication.

## Method-step ingredient mapping

New AI-generated and imported recipes store explicit `ingredientUses` with method steps. Each use carries a stable `ingredientId`, an exact verbatim `quote`, its one-based whole-token `occurrence`, a quantity `usage`, and independent `optional` flag. An empty list suppresses inferred links for that step; it can represent no direct mentions or no confident matches. Code computes character offsets; models never supply offsets. These links are recipe content and survive preparation, catalogue publication, private snapshots and import corrections. They distinguish component-specific lines such as pickle sugar from meatball sugar without merging quantities.

Catalogue generation and culinary revisions separate writing from annotation. The stronger model authors and reviews recipe text and timers without ingredient-link fields. One targeted cheap-model pass links ingredients only after final culinary edits, using ingredient names/component context and method text. Code validates individual matches and conservatively labels quantities as recipe totals. Invalid or ambiguous matches are omitted without rewriting the recipe; a wholly empty extraction or unavailable provider preserves the reviewed recipe with compatibility highlighting and a nonblocking editorial finding. An unchanged culinary review preserves accepted links. Import normalization, correction and recovery retain their existing authored-link schemas/policies: imports use stable `ingredient-N` IDs through row edits rather than renumbering by final position. Structural validation cannot prove semantic correctness or detect every omitted mention; editorial Cook inspection remains useful.

`src/lib/domain/authored-ingredient-uses.ts` validates existing IDs, exact token-bounded quote occurrences, non-overlapping ranges, usage values and reference limits. Invalid persisted authored links fail acceptance. Import repair/recovery remains bounded; catalogue generation filters bad proposals before persistence and reports explicit compatibility fallback when its matching request fails. New content with authored uses produces derived `ingredientMapping.origin = "authored"`. Empty authored lists remain authoritative. Derived reference caches are invalidated when either content or authored links changes. Character ranges and fixed-amount spans remain the same bounded version-1 rendering contract; Cook only renders supplied links and resolves quantities through the shared serving model. Half/divided/repeated uses show labelled recipe totals; remaining uses never imply adding the whole quantity again.

The deterministic matcher in `src/lib/domain/step-ingredients.ts` remains a compatibility fallback for historical steps without `ingredientUses`. Its phrase-prefix indexing, explicit aliases, exclusions and preparation evidence remain unchanged. Ambiguous mentions stay as plain prose in Cook; the Ingredients view provides the full list. Cook does not show a separate ingredient-reference section. Existing legacy cache signatures are preserved when the new optional field is absent. Historical catalogue links are authored separately by the reviewed, development-only backfill described in `docs/operations/catalogue-ingredient-links-backfill.md`. Accepted metadata lives in `catalogueIngredientMappings`, guarded by the immutable source fingerprint; catalogue reads overlay those links without rewriting recipe revisions. Existing deterministic backfill mutations preserve matching accepted authored metadata and do not perform AI authoring. Private recipe snapshots and plans are not migrated by this catalogue operation.

Manual owner edits run no model calls. Unchanged authored uses survive cosmetic and quantity edits. Changes to method text invalidate unchanged carried-over links on affected steps; added or renamed ingredient identities invalidate unchanged coverage across steps, including empty lists. Component group and linked ingredient note changes also invalidate affected links and return those steps to the legacy fallback until authored again; edited links supplied explicitly must pass validation. AI correction/revision flows instead author updated links for the final content. This prevents stale links from blocking a manual save or silently attaching the wrong component.

`step-ingredient-amounts.ts` prepares fixed prose quantities and supporting notes alongside both mapping paths. The shared serving model scales supported numeric spans and adjusts highlight offsets for Detail and Cook without rewriting stored prose. Unsupported ranges, multipack sizes, incomplete amount metadata and source-only recipes retain authored quantities. Cooking increments, per-serving ratios, equipment capacities and relative portions remain distinct from fixed recipe totals. Ingredient identity links do not invent quantity arithmetic.

An open Cook screen pins its recipe and mappings so live backend changes cannot alter instructions or reset timers mid-session. Explicit navigation to another pinned catalogue version starts the corresponding recipe context.

Acceptance cases cover the reported Vietnamese-style meatballs (5 g pickle sugar, panko, 15/30 ml component-specific fish sauces, 10/20 g sugars and lime juice), repeated occurrences, invalid references, persistence, import row corrections and serving-scaled mobile Cook popovers. These establish regression behavior, not a measured production accuracy percentage. Collective/prepared-component references such as “the dressing” stay unlinked when they do not identify a single ingredient line.

## Provenance and publishing

Recipe provenance is a small discriminated value. The implemented variants are `manual`, `catalogue`, and private `import`; public publication remains a separate future feature. Import provenance records the capture method, import time, canonical source URL, trustworthy site/author attribution when available, the normalisation version, and a content fingerprint.

## Recipe import

Authenticated users can capture recipes from a public HTTP(S) URL or pasted text. `beginImport` creates an idempotent private `recipeImports` job and schedules a Convex Node action; the client observes that job rather than holding the work open in a Next.js request. This keeps the shared route compatible with the Capacitor static export and lets imports survive navigation and reload.

Every URL and pasted-text source receives AI-first Foodedo normalization followed by a completeness/correction pass. JSON-LD supplements readable source evidence, never bypasses AI. Typed amounts produce deterministic metric-first ingredient fields; quantities are not invented, while useful metadata and summary timings can be inferred without exact transcription or arithmetic gates. One shared recovery allowance limits an attempt to three model calls. Usable recipes save atomically; recognizable incomplete recipes become owner-private, seven-day editable import drafts outside the library. Attempt/revision guards protect editing, resume and finalization. Existing secure fetching, asynchronous images, background jobs, attribution and saved-recipe contracts remain. Existing recipes are not migrated. See [AI recipe import](../../docs/recipe-import.md).

Imported ingredients retain bounded `sourceText` plus a normalised `amountText`, intact local ingredient `name`, optional preparation note, group, and note references. Steps retain their source expression and note references; recipe-card notes are first-class recipe content. Detail, Cook, and Shop consume the same representation. `servingScaling` is `safe` only when every scale-relevant amount is trustworthy; otherwise the recipe stays `source_only` and opens at its authored servings. Partial scaling is forbidden. Owner corrections set `contentEditedAt` and expose preserved source expressions only in the edit surface.

Title, ingredients, steps, and `proteinCategory` form the usable core. Unfamiliar proteins use `other`, so optional classification work cannot veto an otherwise complete structured recipe. The recipe and successful job transition are committed atomically as soon as that core validates. Missing servings or the absence of both preparation and cooking time after whole-recipe reasoning produces derived review issues; one useful time value is sufficient, and explicit zero-minute no-cook/no-prep time is complete. Detail quietly labels derived and estimated metadata, and an owner correction removes that field's inference label. Review is therefore not a second mutable status. The narrow repair mutation lets the owner add servings and whichever time information they know.

URL fetching rejects credentials, non-HTTP protocols, and private or reserved address ranges, and revalidates every redirect. A request-local Undici dispatcher validates the exact DNS address passed to the socket, closing the validate-then-connect rebinding gap without changing global fetch behaviour. Response time and size are bounded. Source HTML is never persisted or rendered. Image work ranks at most three candidates and tries them asynchronously; each download repeats network validation, sniffs JPEG/PNG/WebP bytes, reads real dimensions, and is attached only while the recipe content fingerprint still matches. Rejected or stale blobs are deleted, a successful replacement deletes the previous blob afterwards, and image failure never blocks a usable recipe.

Completed jobs clear pasted source text immediately. After seven days, cleanup removes source URLs, remaining text, provider diagnostics and drafts while retaining the import outcome (status, failure code, platform, attempt count and any video-only marker) on the same job. Cleaned-up jobs are hidden from import screens and completion notifications. Attempt numbers prevent stale actions and watchdogs from overwriting a retry. Telemetry contains timings, role/model usage, fallback state, extractor path, and typed outcomes only—never recipe content, HTML, pasted text, or full source URLs.

Future public content should use publisher profiles and immutable publication revisions. Following, liking, and saving are separate relationships. Saving a published revision creates an attributed personal snapshot; personal edits never mutate the publisher's recipe. Rights, moderation, takedown, feeds, and update notifications are later product work.

## Home “Ideas for your week”

The guest Home strip is a horizontal carousel of six catalogue meals plus **Browse recipes**. Cards are wider than a three-across grid so titles can breathe; titles still clamp to three lines with an ellipsis when needed. Selection is deliberately naive for now: it returns the first meals by catalogue `position` so the approved layout can ship without inventing a recommendation surface. The Paper frame still shows a static three-up row—update the design to match this carousel when convenient.

**Post-MVP follow-up:** replace that placeholder ranking with real intelligence—preferences, cooking history, plan context, variety, and any later favourites signal—without changing the Home composition or the catalogue contract. Do not treat the current first-six order as product intent.

## Foundation scope

Foundation already implemented:

- Recipe domain types and bounded validation.
- Private authenticated recipe persistence and owner indexes.
- Manual provenance plus the versioned `CatalogueMeal` contract.
- Create, read, and paginated-list operations that derive ownership from verified auth.
- Public database-backed, independently versioned catalogue meals and storage-backed images rendered equally for guests and accounts.
- An authenticated, retry-safe save that resolves trusted catalogue content on the server, records catalogue bookmark membership while preserving exact-version planning snapshots.
- Guest Home “Ideas for your week” carousel using temporary first-six catalogue selection (smarter ranking deferred post-MVP).
- Authenticated URL/text recipe import with resumable jobs, whole-recipe AI normalization/correction, bounded recovery, private editable incomplete drafts, metadata review, and personal detail/Cook routes.

MVP additions still required by the approved designs:

- the narrow selection metadata above (required protein category; optional time and cost band);
- an optional explicit oven-preheat value;
- authored method-step timer cues;
- one canonical serving-scaling path shared by Cook and Shop; and
- the approved Cook Mode interface.

Defer canonical ingredients, automated method-step ingredient mapping, dietary/allergen profiles, a calculated regional cost estimator, photo/camera/share-sheet capture, general recipe editing, publishing, social relationships, and feeds until their product slices need them.

## Minimum practical servings

`RecipeContent.minimumServings?: number` describes the smallest practical version of the recipe, separately from authored `servings`. It is a positive integer no greater than known authored servings; incomplete import drafts may retain a minimum while yield is being recovered. Blank means ordinary serving adjustment. Do not infer a minimum from authored yield or baking alone.

For scalable recipes, cooking servings are `max(requestedServings, minimumServings ?? 1)`. The shared recipe serving model resolves this before scaling ingredients. `source_only` retains authored quantities; missing yield never invents a scaled quantity or leftover count. Imported display amounts must agree with scaled structured amounts while original source text remains intact.

Plan servings remain the number eating. Each pinned recipe snapshot independently resolves cooking servings. Plan review, Week, Detail and Cook explain minimum adjustments with “Makes 4 portions for 2 people — 2 portions left over.” Shopping derives ingredients with exactly the same model before grouping, including repeated meals and legacy source reconstruction. Temporary Cook adjustments do not update the plan or Shopping. Owner edits to a stored imported recipe reconcile its linked shopping lists in the same transaction, including archived lists kept for delayed shopping. Leftovers are informational and are not automatically scheduled.

Catalogue revisions and private snapshots preserve this field. Backfill only published catalogue content through reviewed immutable revisions; existing personal copies, plans and pinned guest revisions retain their content. Public Recipe structured data continues to describe authored yield.

Public recipe views retain the version-1 compiled mapping origin `deterministic` for compatibility with existing native clients. Authored provenance remains in stored mappings and explicit ingredient uses; public views preserve the validated reference ranges and quantities.

### Catalogue bookmark rollout

`catalogueBookmarks` stores only account ownership, stable catalogue identity and save time. The additive bridge reads both bookmarks and legacy catalogue `savedAt` memberships and dual-writes saves. A checkpointed, internal migration copies legacy memberships without editing recipe snapshots, plan slots or shopping data. Cutover to bookmark-only heart writes is gated on migration completion. Unsaving clears both representations atomically, preventing migration from resurrecting a removed favourite. Account deletion also removes bookmarks. Rollback uses bridge mode, whose readers retain bookmark-only saves.

The existing Saved UI already resolves live catalogue content and its optimistic heart protocol remains unchanged. `listSavedCatalogueMeals.recipeId` is optional compatibility metadata, never bookmark identity. Existing private recipe links remain pinned; new planning resolves catalogue bookmarks to current public versions. Personal catalogue customisation remains deferred. See [the migration runbook](../../docs/operations/catalogue-bookmark-migration.md).
