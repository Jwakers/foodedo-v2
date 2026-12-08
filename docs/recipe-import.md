# Recipe import: Foodedo normalization (v17)

## Goal and boundaries

Imports create clear, useful Foodedo recipes, not exact publisher transcriptions. URL and pasted-text inputs use the same typed AI-first normalization contract. JSON-LD is supporting evidence and never bypasses AI. Existing recipes, catalogue meals, planning and shopping contracts are not migrated.

## Authored Cook ingredient links (normalization v17)

Every new AI method step includes an explicit `ingredientUses` list. Stable ingredient IDs survive correction row insertions and deletions; exact quoted mentions are validated and converted to character ranges in code. The correction reviewer checks omitted mentions and component-specific identity. Invalid links use the existing shared recovery allowance and cannot silently fall back to guessed mappings. Existing imports are unchanged. See [ingredient mapping](../knowledge/architecture/recipes-and-ingredients.md#method-step-ingredient-mapping).

## Processing

1. Source adapters acquire bounded readable evidence, headings, structured support, attribution and image candidates. URL fetching retains DNS/socket SSRF protection, redirect revalidation, body limits and dispatcher cleanup. Pasted lines retain their positions. Whole-block budgeting protects readable recipe regions and core structured evidence before article narrative. Selection is priority-based but final blocks retain authored order, including repeated component rows. Omission diagnostics count towards the context budget; truncated supplementary content does not invalidate complete recipe content.
2. A whole-recipe normalization call selects one coherent primary recipe. A second completeness/correction call sees the same source, formatted proposed recipe and proposed issues. It returns only typed changes plus unresolved actionable issues—not a duplicate recipe or veto findings. Empty changes preserve the original typed content and provenance. Ingredient, step and note changes splice individual rows using zero-based original positions; unchanged rows, order and component groups survive untouched. Metadata changes explicitly replace or clear a field. Duplicate fields, overlapping edits and out-of-bounds positions are malformed and use the existing shared recovery budget. The merged recipe receives the same deterministic validation and acceptance as before.
3. One shared recovery allowance handles malformed structured output or substantial recoverable defects. At most three calls run within the existing 110-second processing deadline and 120-second watchdog. Provider retries are disabled. Prompts live in a dedicated module; role configuration remains centralized and all roles retain `openai/gpt-5.4` with low reasoning through the injected client. Moving the prompts did not change their text. Malformed-output recovery receives bounded field paths/codes, never raw responses. Every attempted call emits outcome, duration and available token usage, including failures. Unknown usage is explicit, not measured zero; job-scoped logs correlate calls and source/normalization/persistence timings.
4. Deterministic formatting and structural checks enforce durable content bounds, valid amounts, unique IDs and resolved note references. Missing method references use the existing recovery allowance; if still unresolved they retain an actionable draft unless the model explicitly classifies that method link as nonessential. Optional ingredient-note links remain nonblocking warnings. No regex/source-token matching, mandatory measurement confirmation or exact timing arithmetic remains.
5. Usable recipes are committed atomically with the job transition. Image copying remains asynchronous, independently SSRF-protected and fingerprint-guarded; image failure never blocks saving.

Parallel ingredient/method processing is not shipped. Benchmark it against this coherent baseline before adoption: it must retain accuracy and demonstrate a latency improvement. Future rendered-page/transcript adapters can supply the same evidence contract. No rendering service, video analysis or OS/push notification infrastructure is introduced.

## Publisher access diagnosis — 10 November 2026

Two share-sheet attempts reached the production import action. Co-op's
`/recipes/carbonara-chickpeas` failed as `no_recipe` after one model call;
Delish's cowboy-butter-chicken-skillet page failed as `source_unreachable`
before any model call. The source URLs were confirmed against the two job
records, rather than inferred from their attempt order.

A read-only local acquisition reproduced Co-op returning an HTTP 200 browser
verification page headed “Pardon Our Interruption”. Delish returned usable
recipe evidence locally (14 structured ingredient blocks and four method
blocks), so local access does not establish production access.

The local correction classifies this specific verification page as
`source_blocked` before AI, requiring both an exact challenge heading and
explicit bot/cookie instructions, with no structured Recipe evidence. Ordinary
recipe mentions cannot trigger it. Network failures also log fixed transport
reason labels or HTTP status, without URLs, source text, headers or arbitrary
error messages. These changes improve classification and diagnosis; they do
not bypass publisher restrictions or establish successful imports. Production
verification of another Delish attempt is still needed. Pasting recipe text
remains the existing fallback when a page is readable in the user's browser.

Local verification: lint, application/backend TypeScript, all 463 backend/rendering
tests, web build and iOS static-export build pass. Live read-only acquisition
now returns `source_blocked` for the Co-op challenge and still extracts Delish's
14 structured ingredients and four method blocks locally. Jack explicitly
approved the production deployment on 10 November 2026. The preview confirmed
Foodedo V2 production `moonlit-perch-843` and no index deletions; deployment
completed successfully with backend TypeScript and schema validation. The
existing TestFlight app can retry against these backend changes without a new
binary. Successful production acquisition of the reported URLs is not yet
verified.

The first post-deployment Delish retry failed before AI in 600 ms. Its transport
reason was `other`, so the initial diagnostic allowlist did not identify the
underlying error. A temporary internal, fixed-URL development probe used the
same DNS-protected dispatcher and request headers; it returned HTTP 200 on
`bold-walrus-818` (Node v24.22.2). That deployment is in a different region from
production. Jack explicitly approved deploying, running and removing this probe.
Production (also Node v24.22.2) returned `ERR_ASSERTION` from Undici's response
handler, rather than a publisher HTTP rejection. The probe made no AI calls or
data writes and was removed from production and development after diagnosis.

A synthetic HTTP server reproduced the identical assertion when sending HTTP
103 Early Hints before the final HTTP 200 response through Undici's DNS
interceptor. The local fix moves public-address validation into the Agent's
socket `connect.lookup` hook, avoiding that response wrapper. The socket uses
exactly the validated addresses, preserves the original hostname for Host/SNI,
and validates every DNS answer before selecting a requested address family.
Private/mixed/empty DNS answers remain rejected; URL/redirect validation, body
limits, deadlines and dispatcher cleanup remain in place. No TLS verification
or publisher access control is bypassed.

The real-transport regression fixture now reads a recipe after two Early Hints
responses. The socket-lookup tests cover single/all address results, address
families, mixed private/public responses and DNS errors. All 465 backend/rendering
tests, lint, TypeScript, web build and iOS static-export build pass. Live local
acquisition still extracts Delish's 14 structured ingredient blocks and four
method blocks; Co-op's challenge still returns `source_blocked`.
The socket-level fix synced successfully to development. Jack explicitly
approved its production deployment on 10 November 2026; deployment to
`moonlit-perch-843` completed with TypeScript and schema validation and no index
deletions. Jack then confirmed that the Delish import succeeds through the
existing TestFlight app. This validates the production acquisition fix for the
reported Delish URL; Co-op's separate publisher verification block remains.
Production completion logs confirm `result: saved`, no review issues or
normalization warnings, 3.4 seconds acquisition and 46.6 seconds total duration
with two model calls.

Subsequent code review normalized IPv6 URL brackets before direct-address
validation, closing a literal-address bypass of the DNS boundary. Regression
tests reject private/reserved IPv6 destinations before any fetch. The review
also updates Undici and Zod to patched versions. These additional changes are
verified on development and require the normal production release; they were
not part of the already-confirmed Delish production fix. See the
[review record](reviews/2026-11-10-ios-auth-and-import.md).

## YouTube acquisition

YouTube watch, share, Shorts, embed and live-video URLs resolve to one video ID. An optional `YOUTUBE_DATA_API_KEY` on the V2 Convex deployment supplies full description metadata. Missing, failed, empty or malformed API responses fall back to bounded public watch-page player metadata. Scripts are read as JSON data, never executed. Consent/login pages and truncated meta descriptions cannot stand in for full descriptions.

Description links are deduplicated and ranked before fetching: recipe labels and recipe paths take priority over generic links; social profiles and common shopping links are excluded. YouTube redirect wrappers are unwrapped locally. At most three linked pages are tried through the existing DNS/socket-protected fetcher. Readable pages need structured Recipe ingredient/instruction evidence or a readable recipe heading before selection; a successful HTTP response alone is insufficient. This is a routing signal, not a new recipe completeness gate. The entire acquisition has a 25-second deadline, including redirects and body reads, within the existing processing budget.

Labels apply to the individual link, including when shop and recipe links share a line. Readable evidence also recognizes headings with serving/time qualifiers and headings separated from paragraph content by line breaks; JSON-LD is not required for linked recipe pages.

A selected blog page uses its own publisher attribution and image candidates. If linked pages are unavailable or not recognizably recipes, the full description and video title/channel enter the same normalization pipeline with canonical YouTube attribution. Description imports can become editable partial drafts under the existing rules. Missing description metadata has an actionable access failure; an empty description has a `no_recipe` failure. Failure copy explicitly explains that Foodedo does not read the video itself. This cannot establish that a recipe is video-only: inaccessible linked content remains a possible cause.

The reported `l8DMvfFUVQM` example links to Andy Cooks' chicken tikka masala. It is covered by acquisition regression tests and the `youtube-linked-chicken-tikka-masala` live evaluation. URL evaluations now use the application source router, including YouTube resolution.

Read-only verification on 4 November 2026: local acquisition with and without a configured key resolved the live example to Andy Cooks, with 34 structured ingredient entries, 17 authored method steps and publisher images/attribution, in roughly 1.1–1.4 seconds. After fixing the strict response schema, three repeated live normalization runs produced usable recipes with stable checked quantities and published servings/timings in 67–80 seconds. One initially failed an overly specific 12-step-count assertion despite preserving the method; the fixture now checks cooking actions instead. A final run passed the expanded action/quantity assertions in 67 seconds using two model calls. These evaluations did not persist recipes or sync Convex. The AI stage remains above the desired latency target.

Runtime follow-up on 4 November 2026: the local app's actual V2 Convex backend lacked the YouTube key, and the local key was browser-restricted (`API_KEY_HTTP_REFERRER_BLOCKED`). Local success had used the public-page fallback; that fallback failed from Convex. With user approval, a separate server key restricted to YouTube Data API v3 was created and stored only on the V2 development backend, leaving the existing browser key unchanged. After syncing functions and retrying the original failed job through the local authenticated app, Convex saved Chicken tikka masala with no review issues or normalization warnings. The app displayed 36 normalized ingredients, 13 steps and six servings. Total processing took 86 seconds: 3.4 seconds acquisition and 82.5 seconds normalization/correction. See [backend setup](./auth-and-backend-setup.md) for the environment and restriction requirements.

### Further social-import work

Keep connectors as evidence acquisition feeding the V2 normalization, correction, private-draft and atomic-save contracts. The older social-import proposal is context, not an override: V2 is iOS-only; usable imports already save automatically; incomplete recipes use private review drafts; import jobs already provide ownership, retries, failure codes and lifecycle tracking. No parallel attempt table, Android work, alternative auth or mandatory preview step is needed for this slice.

Next, persist bounded acquisition diagnostics on existing jobs (metadata path, attempted-link count, selected source, access outcome), preserving original shared URLs separately from resolved publisher attribution. Then use actual failure rates to prioritize iOS share payloads, caption connectors and user-supplied transcripts. Multiple plausible recipes need an explicit selection design before broader link crawling. Audio/OCR/video understanding needs its own cost, rights/access and evidence-quality decision; it must never synthesize missing quantities. Instagram and TikTok caption acquisition share the Apify runner and social-source processing, feeding the existing recipe pipeline. Native share-in and video-only demand tracking use existing capture/import records. See [Instagram import](./instagram-import.md) and [TikTok import](./tiktok-import.md) for scope and verification status. Recursive crawling and video/audio understanding remain deferred.

`pnpm eval:recipe-import --benchmark-parallel --case=id,...` is an evaluation-only experiment: it runs typed ingredient and method extraction concurrently, then uses the same correction and acceptance. It re-keys section-specific note references and enforces the same maximum of three underlying model calls. Compare its independently asserted accuracy, latency and cost with the normal run; it is never selected by application jobs.

## Measurements and inference

The internal amount union represents exact, range, package, qualitative and unspecified quantities. One formatter writes `quantity`, `unit` and `amountText`. Normalize ingredient identity and meaningful size/variety separately from preparation; use consistent UK names and existing shopping categories.

Mass normalizes to grams and volume to millilitres. Prefer published metric equivalents; convert weight-only lb/oz using exact international factors with three significant figures. Convert kg/l without density assumptions. Cups and spoons remain unless a published metric equivalent exists. Package counts and sizes survive. Shared EACH quantities become separate lines; repeated component ingredients stay separate. Meaningful alternatives and recipe notes remain available.

Qualifiers stay attached to their original measurement: a published equivalent for `1 packed cup` renders as `200 g (1 packed cup)`, not `200 packed g`. The normalization version is defined once in the shared import contracts and used by both automatic completion and draft finalization. Existing saved recipes are untouched.

Never invent ingredient quantities, method actions, temperatures or safety instructions. Missing amounts stay unspecified and editable. Infer factual titles/descriptions, plausible servings and summary times where supported. Summary timings may differ from publisher totals or rounded method sums; 21 minutes against a published 20 is not grounds for rejection. Provenance distinguishes published, derived and estimated values. Scaling remains source-only unless every relevant amount is supported by existing scaling behavior.

## Outcomes and private drafts

- Usable recipe: save automatically. Optional metadata, image absence, wording, rounding and nonessential notes cannot veto saving.
- Recognizable but incomplete recipe: `awaiting_input`, with recovered bounded draft content outside the library and specific actionable issues.
- No usable source: explicit transport/access, non-recipe, AI availability, malformed-output or deadline failure, with retry and paste-text recovery. Legacy jobs remain readable.

Metadata and notes issues are forced nonblocking in code, regardless of model advice. Only unavailable essential ingredients or unusable/unsafe essential instructions require draft review. Structural/schema failures receive the same single recovery allowance; never fall back to unnormalized source-shaped recipes.

Confirmed `partial_coverage` after correction proceeds directly to a draft: the source cannot supply that essential content and a third reread adds delay without new evidence. Malformed output, structural failures and substantial recoverable conflicts retain the single recovery allowance. A flavouring's unspecified use does not turn a brief actionable method into an incomplete recipe.

Drafts are owner-private and expire seven days after staging; edits do not silently extend that expiry. Users can edit ingredients/method/metadata, save their draft, acknowledge corrected core issues, or append source text and resume the same job. Updates enforce attempt and revision guards. Finalization checks required content and acknowledgements and atomically creates one recipe; replay returns its existing ID. Owner edits use conservative source-only scaling. Job routes remain resumable and preserve authentication resume.

Resuming retains the last structured draft and its original expiry while processing. Failure/timeout leaves that snapshot editable; the owner can retry, append new text, or finalize after resolving issues. Additional text is retained separately from the snapshot, so retries include the latest saved edits. Resumed evidence labels previous metadata provenance and keeps note IDs/relationships. Unchanged metadata deterministically retains its previous provenance, including owner-edited values without AI provenance. Only a successful replacement or finalization discards the prior snapshot/input; expiry cleanup also applies to failed retained drafts.

## In-app completion feedback

The import screen invites users to continue using Foodedo. A single app-shell observer subscribes to the latest 20 owner-private job summaries, not full retained recipe/source content. Completion produces a persistent toast with **Open recipe** and **Dismiss**; drafts/failures offer **Review import**. These toasts have infinite duration and remain across route navigation. They do not auto-navigate or introduce OS permission prompts.

A small versioned, account-keyed local ledger remembers the observation baseline and up to 80 acknowledged outcome keys for seven days. It stores IDs only, no source/recipe text or credentials. Acknowledged results do not reappear on navigation/reload; new attempts and a finalized draft can notify again. Historical completed imports do not trigger an initial toast storm. Storage failures fall back to in-memory handling, and account switches remove the previous account's visible toasts. Pending account synchronization returns an empty subscription rather than breaking unrelated screens.

This is foreground/in-app feedback, not a system notification while the app is closed. Unread recent outcomes can surface when returning to the app. See the [speed review](./recipe-import-performance.md) for measured bottlenecks and optimization results.

Only normalized draft content, actionable issues and bounded provenance are persisted. No raw HTML or full model responses are stored. Pasted input is cleared after staging/completion; failed attempts retain bounded retry input until normal job expiry.

## Evaluation and rollout

Unit tests inject clients and do not contact AI services. Test schema recovery, the three-call limit, correction of substantive omissions, relaxed timing, missing amounts, component groups, package formatting, non-recipes, provider outages, truncation, authentication and downstream display. Convex tests cover ownership, retained drafts, revision conflicts, expiry, resumed attempts and atomic/idempotent finalization, alongside existing jobs/images.

The live corpus asserts ingredient identities/amounts and meaningful cooking actions, temperatures and durations independently. Quantitative expectations use typed measurements or complete amount expressions, never numeric substring matches (`500 ml` must not accept `1500 ml`). Counted nouns in ingredient identity and equivalent container spellings compare semantically without hiding changed counts or sizes. Summary-time assertions use plausible tolerance, not exact transcription or total reconciliation. `pnpm eval:recipe-import --case=id,... --repeat=3` also compares fixture-selected measurements, shopping categories and fixture-declared component relationships across runs while permitting prose and optional inferred group changes. Failed calls count towards telemetry; incomplete usage/pricing marks cost estimates incomplete. Never commit credentials; pricing configuration enables cost reporting.

Before explicit V2 development sync, run format, lint, typecheck, unit/Convex tests, web and iOS builds, the complete corpus and repeated reported URLs. Report transport failures separately and inspect a fresh authenticated saved recipe through Detail/Cook/Plan/Shop. Target typical imports below 30 seconds and p95 below 60, without weakening correctness. No production deploy or existing-recipe migration.

## Cook timer consistency

URL and pasted-text imports populate the same step `timerCues` metadata as generated recipes. Normalization, correction and recovery use one shared timer schema and authoring policy. Conversion, row corrections, draft completion and personal editing retain cues; Cook consumes the stored metadata without parsing prose at runtime. Both import editors allow per-step timer corrections in minutes and seconds.

Explicit actionable cooking, preparation, resting and chilling durations, including directly referenced method notes, receive concise cues. Ranges use the earliest check time; per-side/per-batch cues time one side/batch. Keep full instructions and doneness guidance. Never infer a step timer from a recipe summary, unrelated prose or an untimed instruction. Probe hold times are not cooking-completion timers. Durations must be positive whole seconds up to 24 hours; longer waits remain in prose. Missing or ambiguous timing metadata remains nonblocking and must not invent source instructions. Historical personal imports remain unchanged. No additional model call is added.

The corpus includes readable-only and structured-only timing fixtures and independent `expectedTimers` (step pattern, label pattern and seconds) plus `expectedNoTimers` assertions. Evaluation reports `timerCoverage`; missing, misplaced or incorrect expected cues fail semantic preservation. Run `pnpm eval:recipe-import --case=timers-readable,timers-structured,pasted-leek-linguine,complete-json-ld` with the existing Gateway credentials to inspect live output.

### Minimum servings

Normalization and correction assess optional `minimumServings`, independently of authored yield. Infer it only when the method/equipment establishes a practical lower size; use null for ordinary recipes or uncertainty. It must be a positive whole number no greater than known servings. Inconsistent optional model enrichment is discarded rather than preventing a usable import. Published/derived/estimated provenance is preserved through correction, draft editing and recovery; culinary estimates are labelled as estimated. Owner changes clear that field's inference provenance.

The model response field is required and nullable, including in correction values. Optional schema properties are incompatible with OpenAI strict structured outputs and previously caused provider rejection before normalization. A recursive schema regression check covers normalization/recovery and correction object requirements. This does not make minimum servings mandatory in saved recipes or change historical data. See [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs).

Imported-recipe and draft editors expose **Minimum servings**, with blank allowing ordinary scaling. Detail, Cook and Shopping use one shared serving model; quantity interpretation safety (`source_only`) takes precedence over minimum adjustment.

## Protein classification

Import normalization, correction and recovery share the same protein category list as catalogue generation and persistence: chicken, turkey, beef, pork, lamb, fish, meat-free and other. Turkey has its own category, including mince and leftover turkey, rather than falling back to chicken or other. Classification corrections can return `turkey` without rewriting ingredients or method. This applies to future imports and corrections; existing personal recipes are not backfilled.

## Account allowances

All import entry points use the central backend policy: currently 10 saved imported recipes, 20 accepted attempts per UTC calendar month and two simultaneous jobs for free accounts. Retries/resumes consume attempts; duplicate starts and local draft edits/finalization do not. Completion/finalization recheck library capacity, existing recipes remain accessible above the limit, and removed library imports free capacity. See [Entitlements and limits](./entitlements-and-limits.md).
