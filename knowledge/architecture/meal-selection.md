# Meal selection

Meal selection is a pure domain policy shared by local guest drafts and
authenticated Convex mutations. Callers adapt their own recipe records into
candidate facts; the selector never reads storage, authentication, time, or
random state.

## First-pass policy

Each candidate has a stable key, protein category, saved status, optional opaque household-member preference keys, and a dismissal count. A request
contains excluded keys, up to four newest-first plan histories, the saved
preference, and a stable variation key. Rules contribute independently:

- saved recipe: `+20` when requested;
- household consensus: `+10` for the second distinct saving member, `+20` for three or more (capped);
- household balance: up to `+12`, averaging `12 / (1 + already selected favourites)` over the candidate's distinct saving members;
- previous individual dismissals: `-6` each, capped at `-18`, independently of the saved-preference switch;
- protein not yet represented in the generated plan: `+30`;
- exact meal in history positions 1–4: `-60`, `-35`, `-20`, `-10`;
- historical protein occurrence: `-4`, capped at `-16`; and
- forced repetition in a small pool: `-100`.

Selection first uses unique non-excluded meals, then relaxes exclusions, then
repeats only when necessary. Stable hashing of the variation key orders tied
candidates, so retries reproduce a proposal while separate plan attempts can
explore credible alternatives.

The selector itself truncates supplied history to four plans. This keeps the
policy bounded even if an adapter accidentally provides more data, and keeps
the client and server on the same recency model.

## Ingredient reuse

The approved [Paper ingredient-reuse journey](https://app.paper.design/file/01M0FD2K4HNTJZ5MET5T0CNYP7/p-7-0)
adds a small automatic preference, shared by guest and authenticated selection.
Each confidently matched perishable already represented by exactly one distinct
meal earns `+6`, capped at `+12` per candidate. A third use earns no extra score.
Protein variety (`+30`), saved preferences and existing eligibility rules remain
independent. Allergy filtering happens before automatic selection; reuse cannot
reintroduce an excluded meal.

`ingredient-reuse.ts` owns a deliberately narrow whole-name allowlist, using
Shopping's existing alias and category identities. Chicken breast and breast
fillets now share an explicit identity and qualify for reuse alongside the
existing produce and dairy allowlist. Conflicting frozen, dried,
tinned and other product-form qualifiers are excluded. Unknown ingredients stay
valid without earning reuse points. Read models carry only matching ingredient
lines as optional derived `reuseIngredients`; authored recipes, plan storage and
schema are unchanged. Saved plans use their owned recipe snapshots, including
imports and catalogue snapshots, rather than public revisions for quantities.

Review and Week expose one **Shared ingredients** sheet when at least two
distinct meals share a recognised ingredient. Totals use the existing serving
model and Shopping aggregation, including minimum servings and `source_only`.
Incompatible quantities stay separate. Repeated copies of the same meal do not
manufacture a reuse claim. Swap results show named ingredients from the plan’s selected ingredients and rank loaded
recommended results by protein variety and the same bounded reuse preference;
explicit time/cost sorts retain server order. No pantry, expiry, pack-size, cost
saving or actual-waste inference is made.

Saved-plan changes may request a small undo receipt. `undoMealChange` validates
space access, exact plan revision, owned snapshot and the corresponding latest
dismissal before restoring and reconciling Shopping atomically. Undo cancels the
old rejection without recording a new dislike of the replacement. Receipts are
local UI data; no undo table is needed.

The approved [ingredient helpers](./ingredient-helpers.md) also prioritise explicit
plan-local ingredients: `+75` for each newly covered ingredient (up to three),
plus `+15` for each matching ingredient (up to three). Coverage takes precedence
over the smaller automatic reuse preference. Eligibility and allergy assistance
remain separate constraints. Quantities and inventory are never inferred.

Single-meal choices and extensions include the meals being
retained as scoring context. Their protein categories and represented members
count toward variety and household balance, but they are not returned as new
selections. A manually pinned first meal uses the same context before filling
the other meal slots.

## Boundaries

Plan records do not store a seed, score, or recommendation metadata. Guest
drafts derive variation from their existing timestamps and revisions. Convex
mutations use plan identity, revision, target, and proposal variant. The client
history query is owner-scoped and catalogue-only; server mutations may also use
private recipe keys already available in their candidate pools.

[Allergy assistance](./allergies.md) filters candidate pools before scoring. Variety, saved status and repeat fallback can never reintroduce a filtered allergen match.

Future rules may add cooked-history, broader dietary preferences, explicit time
or cost preferences, and richer personal-recipe generation. Add each as a
small deterministic rule with tests; do not turn the selector into a generic
settings document or an opaque external service.

## Household preferences and privacy

`convex/lib/mealSelection.ts` adapts storage into preference facts. Private
planning uses the acting account's saved recipes; Household aggregates saved
catalogue meals from every current member. A member contributes one vote per
stable catalogue meal ID regardless of saved versions or copies. The balance
rule reduces the contribution of members whose favourites have already been
selected, so a larger library does not gain extra votes. Members without saves
contribute no invented preferences. Membership changes affect the next selection
without copying private libraries into the household.

The client's catalogue-only signal query validates space access and returns
public meal IDs, opaque within-space member keys and dismissal counts. It never
returns another member's imported/manual recipe, saved snapshot, author or
library. Household server candidates use current public catalogue content and
already-shared non-catalogue snapshots, not another member's private imports.
Saved imported recipes are manual choices only; neither private imports nor
explicitly shared imported snapshots enter automatic swaps, extensions or replans.
The saved Week recipe picker switches between Foodedo meals and the acting
account’s saved imports, reusing search, filters and recipe preview. Choosing an
import validates library membership and ownership before writing; household plans
receive an independent snapshot. Slot changes reconcile shopping lists atomically.
Guest/local draft planning remains catalogue-only. Explicitly
sharing a recipe into a plan retains a stable internal selection key across
snapshot copies. Existing snapshots need no migration.

The existing saved-preference switch controls saved, consensus and balance
rules together; dismissal feedback remains independent. Days, servings and the
choice to use favourites still come from the initiating user's plan setup.

## Accepted and dismissed outcomes

The feedback table stores observed choices. Selection signals are the derived
ranking inputs, combining that feedback with saved favourites and membership.

`mealSelectionFeedback` stores one outcome per space, plan, date and stable
candidate key, with the acting account and update time. `kept` means accepted
into a saved plan, not cooked, eaten or explicitly liked. It does not yet earn
a positive score or trigger save prompts. Cooking/liking prompts remain later
work, as does the dismissible Home explanation of saved favourites.

Successful individual swaps, chosen replacements and removals mark the old
meal `dismissed`; the replacement is `kept`. Choosing the same meal is not a
rejection. Re-selecting a meal on the same plan day changes its outcome back
to `kept`. Failed/stale edits write nothing. Previewing alternatives, replacing
an entire plan, shortening/rebasing a week and undoing a whole-plan replacement
are not recipe-specific dislikes.

Draft edits accumulate up to 100 unique day/meal rejections locally. They
survive refresh, extension and date rebasing; guest access performs no backend
writes. Explicitly saving/claiming the draft records these outcomes atomically
with the accepted plan, under the claim's existing idempotency guard. Abandoned
drafts are not uploaded. Old drafts/clients remain valid because the field is
optional. No historical behaviour is inferred or backfilled.

Ranking reads the newest 200 outcomes in the selected space. Older feedback
falls outside that bounded window as new plans are accepted. Dismissal is always
a mild capped score contribution; it never excludes a candidate or prevents
manual selection. Private and Household feedback stay separate. Account deletion
removes the user's feedback, including household attribution.

## Flexible meals within a dated plan

Plan dates identify an approximate planning window, not a cooking schedule. Stored slot dates remain stable ordering and edit identifiers for compatibility with saved plans, guest drafts and feedback; no storage migration is required. All active meals remain visible and editable after the range ends. Home offers a visual selector of readable meals in stable slot order, without weekday labels. No completion is inferred or tracked.

Whole-plan regeneration has no date-cutoff argument: preview and application consider every occupied slot, preserve empty slots and retain the original full date range, including empty edges. Stale-write checks, explicit approval, shopping-state carryover and undo still apply. The next-plan action gains emphasis from the day before the end date onward without expiring the active plan. Plan-level ranges remain available in setup and history.

## Home meal selector

The approved Paper 13A–13F exploration is implemented as one selector. Embla Carousel v8 owns photograph swiping and snapping; thumbnails scroll independently with native horizontal overflow. Selecting a thumbnail or photo arrow updates the photograph, full title, time, servings, description and both recipe/Cook links together. On mobile, the thumbnail strip bleeds to the viewport edges while its first and last items retain the normal content inset. Selection smoothly brings the chosen thumbnail toward the start of the strip, clamped naturally near the end, without scrolling the page. Photo arrows slide between neighbours; direct thumbnail choices jump to the corresponding photo. Reduced-motion preferences disable these transitions. “View plan” opens the existing Week view. One readable meal needs no arrows or thumbnail strip; unavailable slots remain in the plan but are omitted here.

Thumbnails use the actual recipe title at 14px in a fixed 128px item, with two-line visual truncation and a full accessible button name. Selection has a green outline and heavier text, with `aria-pressed` rather than completion semantics. The main title is never clamped; descriptions are capped at two lines and omitted when missing. There is no numbered progress badge, autoplay or sticky Cook action. Shopping, latest recipes and discovery retain their existing roles below the selector.

An explicit Home selection is tab-local UI state, scoped to the signed-in space and plan, stored in sessionStorage with an in-memory fallback. It survives recipe/Cook navigation and reload in that tab. Persist the slot identity (with a date fallback for older view contracts), not recipe identity, so repeated meals remain independently selectable and a changed plan start date does not reset the choice. A new plan starts at its first readable meal; an unavailable or removed selection falls back to the first readable meal. Recipe and Cook openings do not write completion, history or preference signals. Suggested defaults based on those interactions remain future work and must never override an active explicit choice or reorder/hide alternatives.

## Recipe-page planning destinations

“Plan this meal” adds directly to an existing draft or current plan. It uses the first empty slot, or extends a shorter plan by one meal. Only a full plan asks which meal to replace. If both a current plan and unfinished device-local draft exist, the drawer asks which of those two to update; it does not offer a new plan alongside them.

With neither plan present, the drawer asks to create a plan. Confirmation creates a device-local draft containing the selected recipe with the remaining slots empty, then opens Week. It does not suggest other recipes or write personal backend data. Opening or cancelling the drawer never creates a draft. Completed claims are excluded, concurrent draft creation is preserved, and household/account switches dismiss the old destination. Existing plans are unchanged until explicitly edited or a reviewed draft is saved.
