# Foodedo V2 — technical specification

## 1. Product

Foodedo is a decision-making engine for food. Capabilities (recipes, plans, lists, import, recommendations) serve that thesis; they are not the thesis.

Authoritative product writing:

- [Product principles](../knowledge/principles/product-principles.md)
- [Vision](../knowledge/product/vision.md)
- [Jobs to be done](../knowledge/product/jobs-to-be-done.md)
- [Design-to-scope register](../knowledge/product/design-scope-register.md)
- [Interaction principles](../knowledge/ux/interaction-principles.md)
- [Identity and guest access](../knowledge/architecture/identity-and-guest.md)

**Feature test:** Does this reduce thinking, effort, or friction required to decide what to eat and make it happen?

## 2. Initial stack (foundation)

| Layer           | Choice                                                       |
| --------------- | ------------------------------------------------------------ |
| App             | Next.js 16 App Router, React 19, TypeScript (strict), `src/` |
| Styling         | Tailwind CSS v4                                              |
| Iconography     | Lucide React                                                 |
| Backend         | Convex 1.x, separate V2 project                              |
| Authentication  | Clerk client auth + Convex JWT validation                    |
| Web metadata    | Manifest + icons; no service worker or offline-web promise   |
| Native          | Capacitor 8, **iOS only**, packages a Next.js static export  |
| Package manager | pnpm                                                         |
| Quality         | ESLint (`eslint-config-next` + Prettier), `tsc --noEmit`     |
| CI              | Format, lint, typecheck, both builds, Chromium web smoke     |
| Hosting (web)   | Vercel (when deployed)                                       |
| Editorial blog  | Existing Sanity CMS, public read-only integration, web only  |

The original shell and auth foundations are complete. The recipe kernel adds private authenticated persistence, platform-independent recipe contracts, and a guest-visible standard catalogue with an authenticated save proof. It does not add manual recipe management, taxonomy, publishing, shadcn, or Android. Static export is used only for the native bundle; it is not the Vercel deployment mode.

## 3. In vs later

**Now:** focused product shell, home-screen metadata, Capacitor config, separate V2 Convex project, Clerk integration, user synchronization, recipe foundation and URL/text import, docs, CI, and folder conventions.

**Recipe foundation — complete:** bounded recipe content, lossless ingredient lines, provenance, a versioned standard catalogue, private ownership, explicit library membership, authenticated idempotent catalogue bookmarks, and domain tests now exist. Catalogue saves follow current published recipes; planning snapshots remain version-pinned and do not appear as user-editable copies. The additive bridge, membership migration and gated cutover are documented in [the bookmark migration runbook](./operations/catalogue-bookmark-migration.md).

**Recipe import — MVP complete:** Every URL and pasted-text source receives AI-first Foodedo normalization followed by a completeness/correction pass. JSON-LD supplements readable source evidence, never bypasses AI. Typed amounts produce deterministic metric-first ingredient fields; quantities are not invented, while useful metadata and summary timings can be inferred without exact transcription or arithmetic gates. One shared recovery allowance limits an attempt to three model calls. Usable recipes save atomically; recognizable incomplete recipes become owner-private, seven-day editable import drafts outside the library. Attempt/revision guards protect editing, resume and finalization. Existing secure fetching, asynchronous images, background jobs, attribution and saved-recipe contracts remain. Existing recipes are not migrated. See [AI recipe import](./recipe-import.md).

**Guest Plan claim — foundation complete:** `GuestDraft` holds three to seven consecutive dated choices in IndexedDB, with seven as the default. Guests can swap or shuffle meals, then **Keep this plan** persists an idempotent intent before sign-in. Authenticated app state first hydrates the current Convex plan, preventing a second device from submitting an already-saved date range. Otherwise it resumes one atomic claim that creates a minimal `mealPlans` parent, private recipe snapshots, and independently editable dated slots. An explicit save of the reviewed week atomically archives a different active plan instead of merging or overwriting its slots. Matching local state is deleted only after server confirmation; different unsaved state is retained and disclosed. Catalogue recipe saving uses the same persisted sign-in-continuation and post-save cleanup pattern.

**Plan interface — MVP complete:** authenticated users can open recipes from dated slots, swap one meal, review alternative plans without changing the active plan, or explicitly archive it and start another. Accepting an alternative replaces every occupied slot, preserves empty slots and the full plan date range, archives the previous plan atomically, and offers immediate recovery. Private suggestions consider the account's saved recipes. Household suggestions aggregate current members' saved catalogue favourites, boost overlap and balance member representation. The shared modular selector also scores variety, recent plans and mild individual-dismissal feedback. Accepted meals are recorded without inferring they were cooked or liked. Home’s meal selector supports photo swiping, full-title thumbnails and distinct recipe/Cook entry points; explicit choices are tab-local and plan-scoped, with no completion inference. See [meal selection](../knowledge/architecture/meal-selection.md). Guest planning remains catalogue-based because guest drafts have no personal backend identity.

**Per-meal servings:** Week and local plan review expose a subtle serving-count trigger with an inline stepper and reset to the plan default. Optional `mealSlots.servingsOverride` is occurrence-specific (1–20 whole servings). It survives swaps, date rebasing, household copies and replanning; changing the plan default affects inherited meals only. Home, recipe previews, Cook, ingredient reuse and Shopping use the effective requested count through the existing safe recipe-scaling model. Saved edits use revision guards and atomically reconcile Shopping; guests remain local until claim.

**Shop — MVP foundation complete:** a guest can preview the ingredients derived from the temporary plan on that device. Every authenticated meal plan owns one durable list, with the active plan's list shown by default and previous-plan lists available through a compact date selector for delayed shopping. Plan writes reconcile their linked list in the same transaction: matching ingredients that remain preserve user state, obsolete derived items disappear, new items arrive unchecked, and manual extras are untouched. Users can check items, add extras, and soft-remove/restore items with Convex optimistic cache updates. An explicit common-ingredient alias table groups equivalent whole names within each shopping category, falling back to exact normalised names; each source quantity remains visible. A list follows its meal plan's lifetime rather than expiring independently.

**Additional completed slices:** the mobile design system is applied to Plan/Shop; planning setup and Adjust Plan separate temporary overrides from reusable preferences; recipe metadata supports time, protein and approximate-cost steering; and Cook Mode uses authored preheat data and timer cues. See ADR 0009, the meal-selection architecture and the feature documentation for current contracts.

**Allergy assistance:** independently saved allergy profiles, optional household sharing, local guest selections, filtered automatic suggestions and warnings in existing recipe/plan views. Saving never rewrites existing meals or shopping lists. See [Allergy assistance](../knowledge/architecture/allergies.md).

**Later product:** deepen Capture beyond URL/text, add broader dietary preferences/exclusions, extend method-step ingredient mapping to contextual references, then build Remember. Discover follows only after Remember has signal.

**Later native:** camera, photos, share sheet, haptics, push, deep links.

**Optional later UI:** shadcn/ui if primitives are needed; do not install on speculation.

**Household MVP:** independent Household/Private plans, lists and history, link invitations, collaboration and retained final-member closure. See [Household MVP](./household-mvp.md).

**Web blog — implemented:** `/blog` and `/blog/[slug]` reuse the existing Sanity CMS with published-only reads, plus six preserved local guides. Editorial routes have an independent server-rendered layout, a guest-first Try Foodedo action, article metadata and a live sitemap. They are excluded from the Capacitor export. No CMS schema or backend migration is involved. See [Web blog](./blog.md).

**Account allowances:** all accounts currently default to free, with a central server-enforced policy for 10 saved imported recipes, 20 import attempts per UTC calendar month and two simultaneous imports. The policy supports future expiring server-owned tier grants and feature flags; billing and upgrades are not enabled. See [Entitlements and limits](./entitlements-and-limits.md).

**Not initial build:** subscriptions, premium meal delivery, ads, a new CMS/editor, social.

## 4. Architecture philosophy

- **Feature boundaries** under `src/features/{capture,decide,plan,shop,cook,remember}`.
- **Strong TypeScript.** No `any`. Prefer Convex/generated types when the backend exists.
- **Server/client separation.** Default to Server Components. `"use client"` only for interaction.
- **Domain vs platform.** `src/lib/domain` is React-free. `src/lib/platform` holds web/Capacitor adapters.
- **Small composable components** when UI exists. No design-system install in the foundation.
- **Semantic Tailwind v4 tokens.** Role-based CSS variables such as `--foreground` remain available to plain CSS and are mapped through `@theme inline` to utilities such as `text-foreground`, `text-accent`, `bg-surface`, and `border-border`. Product markup should prefer those utilities over arbitrary CSS-variable colour expressions.
- Add component-specific tokens only when a genuinely recurring semantic role needs a distinct value. Typography/layout composition should not create speculative colour tokens.
- **Existing V2 code is not more authoritative than principles.** V1 is migration insight only.

Convex is the backend: queries/mutations/actions, indexes, custom authenticated functions—in a **separate project** from V1. Clerk provides identity; Convex validates its JWT and remains responsible for authorization. See [convex-migration.md](../knowledge/architecture/convex-migration.md), [data-model.md](../knowledge/architecture/data-model.md), and [the setup guide](./auth-and-backend-setup.md).

Personal recipes are private snapshots. Catalogue content, future publications, and canonical ingredient enrichment remain separate layers; see [recipes-and-ingredients.md](../knowledge/architecture/recipes-and-ingredients.md). Import processing runs in Convex Node actions rather than Next.js Route Handlers or Server Actions, preserving the static native route contract.

Detail and Cook use client-hydrated static shells: catalogue content uses `/recipes/view?slug=…` and `/recipes/cook?slug=…&servings=…`; owner-scoped personal content uses the same routes with `recipeId`. Cook session schema version 3 invalidates the retired method-variant session shape. Local cook recovery expires 24 hours after its last save; undated legacy records restart from preparation. `/recipes/edit?recipeId=…` provides the imported-recipe correction surface. A catalogue slug is distinct from the stable identity used by bookmarks and version-pinned plans. Convex is the sole runtime recipe source, so neither web nor Capacitor bundles embed meals or images. The native build generates `/sitemap.xml` at build time from a public catalogue query. The web sitemap assembles XML at request time, combining that query with a 60-second Sanity data cache and authenticated publish-webhook invalidation. Public web recipe pages at `/recipes/[slug]` and the `/recipes` listing share the product interface and render public catalogue content before account hydration, with initial HTML, metadata and Recipe structured data. Published recipes prebuild with 24-hour ISR; new slugs generate on demand. The directory and web sitemap share a 30-minute published catalogue cache. See [Public recipes](./public-recipes.md). See [recipes-and-ingredients.md](../knowledge/architecture/recipes-and-ingredients.md).

Meal-plan hydration treats plan/slot identity as durable even if a recipe reference is unexpectedly unavailable: the affected slot is returned as unavailable and the rest of the plan remains usable. Future recipe deletion must preserve referential integrity transactionally.

Catalogue size and current revisions are deployment data; the local migration review records 112 accepted candidates. Every published system meal has a storage-backed hero image. Stable IDs, slugs, and positions preserve deterministic product behavior. Each meal can be staged and published independently; retired meal revisions remain readable for pinned guest drafts and exact snapshot creation.

Guest mode is not unauthenticated personal storage. The guest draft is local and the standard catalogue is read from public Convex queries; persistent personal Convex access requires authentication. Standard catalogue meals are not auth-gated. Future premium meals require authentication plus a server-verified active subscription. See [ADR 0006](../knowledge/decisions/0006-guest-first-account-boundary.md) and [ADR 0007](../knowledge/decisions/0007-standard-meals-and-future-premium-entitlement.md).

The catalogue editorial workflow is at `/admin/recipes`, with existing-meal maintenance at `/admin/catalogue`, a static client shell backed by Convex administrator checks. It stores generated proposals outside public catalogue rows, requires text approval before image generation and separate image approval before publication, and preserves immutable catalogue revisions and personal snapshots. Existing AI Gateway, recipe validation and Convex storage are reused. Reviewed editorial metadata supports deterministic gap analysis; production scheduled generation runs Monday, Wednesday and Friday at 08:00 Europe/London with a five-proposal backlog limit; development scheduling remains disabled. Catalogue maintenance proposes scoped recipe improvements or image-only updates, publishes immutable revisions under the same stable identity/slug/position, and preserves historical/personal snapshots. See [catalogue-generation.md](./catalogue-generation.md).

## 5. Runtime: Next.js web → Capacitor iOS

1. Develop with `pnpm dev`. Next.js 16 uses Turbopack by default.
2. Production/preview web: Vercel. `pnpm build` explicitly uses webpack, as does the Capacitor build. The manifest (`display: standalone`, start URL `/`), icons, and Apple metadata make Add to Home Screen available as a progressive enhancement; Foodedo does not maintain a separate PWA channel. There is no service worker or general offline-web guarantee.
3. Production iOS: `pnpm build:ios:web` sets `CAPACITOR_BUILD=true`, enabling Next.js `output: 'export'` and generating `out/`. Capacitor packages those compiled assets through `webDir: 'out'`. It does not load the deployed website through `server.url`.

The dual build is deliberate. The Vercel build can use server-capable Next.js features; any route shipped inside iOS must also pass the static-export build. Dynamic native data should come from client-side Convex calls or an explicit external API. Cookies, Server Actions, request-dependent Route Handlers, and dynamic routes without `generateStaticParams` cannot be introduced into shared native routes accidentally.

The packaged iOS origin is `capacitor://localhost`, which must be allowlisted in Clerk. Web uses Clerk’s standard-browser mode. Packaged iOS uses the pinned official ClerkJS runtime in native mode with a Capacitor Keychain token adapter: requests omit browser cookies, include `_is_native=1`, and use Clerk’s opaque client JWT. Clerk owns issuance and rotation; Foodedo’s adapter only transfers the credential between Clerk and device-only Keychain storage. Social/SSO uses `ASWebAuthenticationSession` and the existing allowlisted HTTPS Convex bridge, which returns through `com.foodedo.app://callback`. Production Native API activation requires explicit approval and physical-device verification. See [ADR 0011](../knowledge/decisions/0011-ios-native-clerk-session.md).

Scripts: `build:ios:web`, `cap:sync:ios`, `cap:open:ios`, and development-only `cap:run:ios:live`. Android is not added. `server.url` may be supplied temporarily by Capacitor's live-reload CLI but must not be committed or shipped.

If the `ios/` native project is missing, a human runs `pnpm exec cap add ios` on a Mac with Xcode.

## 6. Quality standard

Fast, mobile-first, accessible (semantic HTML, contrast, 44px targets, safe areas, reduced motion). Resilient empty/loading states. Intentional hierarchy — not a card-grid dashboard. Interaction model in the UX principles doc.

## 7. Testing

See [testing.md](./testing.md). Playwright checks durable production behaviour in Chromium. Keep E2E assertions centred on navigation and real jobs rather than transient copy; keep unit tests for domain logic only. Bug-driven tests thereafter.

The importer has a fixed corpus under `tests/fixtures/recipe-import-corpus.json`, including compound measurements, incomplete-draft recovery and reported publisher URLs. Normal tests inject a model client and never call providers. Run `pnpm eval:recipe-import` with a local `AI_GATEWAY_API_KEY` for an opt-in live evaluation through the same source, schema, normalization, correction and persistence mapping used by production actions. It checks explicit ingredient/measurement expectations, plausible metadata, method/notes coverage, provider usage, latency and typed failures; any failed acceptance case exits non-zero. Inaccessible sources are reported separately by failure code. See [AI recipe import](./recipe-import.md).

## 8. V2 scope discipline

Focus the first slices on Capture and Decide, then Plan/Shop/Cook/Remember. Do not start with settings, households, discovery feeds, or dashboards.

Before expanding the product, manually prove the completed identity boundary end to end in release-like web and iOS builds: guest value, account prompt at the save boundary, email/Google authentication, automatic claim, retry/conflict behavior, and authenticated reload.

Do not touch `/Users/jackwakeham/Documents/Projects/foodedo` (V1), `foodedo-cms`, or V1 Convex.

## 9. Folder conventions

```
src/app/                 Shared root fonts, metadata and platform sitemap handlers
src/app/(product)/       Existing app routes and Clerk/Convex/AppShell layout
src/app/(editorial)/     Web-only blog routes and independent reading layout
src/components/          Shared UI later
src/features/            Job modules later
src/lib/domain/          Platform-independent logic
src/lib/platform/        Web / Capacitor adapters
docs/                    Technical specs
knowledge/               Principles, product, UX, architecture, ADRs, skills
ios/                     Capacitor iOS (generated)
out/                     Generated native web bundle (gitignored)
```

## 10. Coding conventions (foundation)

- pnpm only.
- Prettier for format; ESLint for Next + TS; Prettier config disables conflicting ESLint format rules.
- Await all promises in future Convex functions; validators on public functions; no `Date.now()` in queries.
- Never schedule public `api` functions — internal only, when Convex exists.
- Keep shared native routes static-export compatible; run both production builds after routing or data-access changes.
- Fail Next.js startup/build when required public Clerk or Convex configuration is missing; product components assume their providers exist.
- Use `pnpm exec convex dev` for Convex development; `deploy` is production only—and only for the **V2** project.

## 11. Related ADRs

- [0001 Separate Convex project](../knowledge/decisions/0001-separate-convex-project.md)
- [0002 Next.js web + Capacitor](../knowledge/decisions/0002-nextjs-web-capacitor-runtime.md)
- [0003 E2E-first testing](../knowledge/decisions/0003-e2e-first-testing.md)
- [0004 No auth/Convex in foundation](../knowledge/decisions/0004-no-auth-or-convex-in-foundation.md)
- [0005 Data model is not a V1 clone](../knowledge/decisions/0005-v2-data-model-not-v1-clone.md)
- [0006 Guest-first account boundary](../knowledge/decisions/0006-guest-first-account-boundary.md)
- [0007 Standard meals and future premium entitlement](../knowledge/decisions/0007-standard-meals-and-future-premium-entitlement.md)
- [0008 Convex and Clerk](../knowledge/decisions/0008-convex-and-clerk.md)
- [0009 Plan adjustments and preferences](../knowledge/decisions/0009-plan-adjustments-and-preferences.md)

Recipe edits keep active-plan shopping lists atomic; archived lists refresh through bounded background reconciliation after a small historical fast path. See [Entitlements and limits](./entitlements-and-limits.md) for the consistency and deletion contracts.
