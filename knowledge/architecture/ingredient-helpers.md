# Ingredient helpers

Approved design: [Foodedo V2 / Ingredient helpers](https://app.paper.design/file/01M0FD2K4HNTJZ5MET5T0CNYP7/p-7-0).

## Plan-local ingredients

Setup's optional **Cook from what you have** picker searches recognised ingredient
names from the current catalogue. Users explicitly apply up to ten choices.
Cancelling discards changes. Choices belong to this plan, not future preferences
or an inventory; no quantities are requested or inferred. They persist through
guest drafts, sign-in claim, saved-plan edits and regeneration. Legacy plans and
drafts without the optional field continue to work.

`ingredient-helpers.ts` uses Shopping's whole-name alias and category identity.
Product forms remain distinct; unsupported matches are omitted rather than
invented. Chicken breast/breasts and chicken breast fillet/fillets share one
explicit identity. The shared-ingredient summary includes this cut alongside its
existing produce/dairy list; other cuts and cooked, frozen or prepared meat do
not gain an inferred match. Recipe wording remains authored; equivalent Shopping
quantities use the common identity and retain separate recipe sources. Catalogue summaries carry derived ingredient names; saved slots use
owned recipe snapshots. Automatic selection favours ingredient coverage while
retaining eligibility, allergy assistance and the existing selection rules.
The active week’s **Edit this week** drawer reuses the picker in an internal pane.
It uses the same `DrawerStack`, `DrawerStackView` and pushed-pane header as
recipe filters/sorting, with shared sliding transitions and inactive panes inert.
The standalone setup picker continues to open its own drawer.
Ingredient edits stay local until **Apply changes**, use the reviewed plan revision,
and update plan tags, planning filters and Shopping atomically. Existing meals
stay in place; any added days use the updated choices. Ingredients never become
future defaults. Back discards picker changes; closing the outer drawer discards
all unapplied adjustments. The shared-meal summary uses a neutral link icon and
grey background; the leaf and green treatment identify ingredients the user has.

The review states when selected ingredients did not fit the plan. Editing the
review's choices returns to setup; regeneration remains explicit.

Plan meal rows and planning recipe results show a decorative leaf plus actual
matching ingredient names, with accessible descriptions. They do not label a
meal “You have” or “Shared”. The existing automatic reuse explanation remains
available beneath the meals.

## Manual planning

Only the meal-planning recipe drawer exposes these independent filters:

- **Uses what you have** matches any selected ingredient.
- **Shares ingredients with your plan** matches any ingredient in another retained
  meal, excluding the slot being replaced and Shopping’s cupboard staples
  (such as salt, pepper and cooking oils). A neutral “Shares N ingredients” tag
  appears only while this filter is active and counts distinct matching ingredients.

Manual replacement results exclude every recipe already in the plan before
pagination, using the same stable recipe identity for catalogue versions and
copies of imported recipes. Filter counts use the same exclusions.

When sharing is active, the server orders all matching recipes by the fraction
of each recipe's distinct non-staple ingredients already present in retained
meals. Equal fractions use matching ingredient count, then stable recipe ID.
Staples appear in neither the numerator nor denominator. Unmatched product forms
still count in the denominator because the recipe still requires them. The UI shows this
ordering and restores the prior sort choice when sharing is cleared. Results
are ranked before pagination, with rank-based cursors and pinned end boundaries
for reactive pages. Catalogue ranking uses the existing complete-read limit;
personal matches are owner-scoped with the same explicit 1,000-result bound,
which throws rather than silently truncating. No stored scores or new tables.

Each filter uses OR within its ingredient set; active filters combine with AND,
including text and existing facets. Filtering happens before pagination for both
catalogue and the acting user's saved imports. Existing recipe ownership checks
remain in force. General Recipes browsing receives neither filter.

## Shopping

Matching generated items appear once in **You said you have**, outside their
normal aisle. Full serving-scaled recipe totals remain visible, including separate
source quantities where aggregation is unsafe. Users decide whether to buy a
top-up, check an item or remove it. No ingredient is automatically checked or
subtracted. Selected staple ingredients are initially included in this section.
Manual extras retain their usual treatment.

The section reuses normal rows and the existing recipe-source drawer, including
removal and Undo. Dividers appear only between visible rows. Existing checked or
removed state is preserved during reconciliation unless the required total for
an on-hand ingredient changes; then the item returns unchecked for review.
For quantities that cannot be safely totalled, reconciliation preserves every
required occurrence and ignores source ordering. Display deduplication never
determines whether an item stays checked or removed.
The optional on-hand flag is derived from the parent plan, not stored on items.

## Verification

Domain tests cover aliases, product forms, bounded selection, coverage and draft
persistence. Convex integration tests cover full-catalogue filtering before
pagination, combined filters, private recipe access, claim, full shopping totals,
reconciliation and authorization. Browser checks exercise drawer cancellation,
focus restoration, named tags, narrow-screen layout, visible-row dividers and
shopping removal/Undo. Both web and Capacitor export builds are required.

## Recipe inspection from breakdowns

Shopping's ingredient-source rows and the shared-ingredient breakdown push a
read-only recipe preview inside the existing drawer. `RecipePreviewStack` keeps
the breakdown mounted, reuses the standard sliding stack, and restores focus
without scrolling on Back. Closing and reopening starts at the breakdown.
Loading and unavailable recipes retain Back and Close controls.

`RecipePreviewPane` is shared with manual meal replacement, using the existing
`RecipeDetailContent`; only meal replacement supplies a swap-action footer.
Inspection never changes meals or shopping checks and has no cooking/edit actions.
Recipe serving adjustments within the preview are local to that preview.

Targets are typed recipe references, not parsed routes. Shopping and saved weeks
use their owned recipe snapshot IDs through the existing access-checked query.
Unsaved plans use the exact catalogue ID and version. Plan serving counts are
preserved, including minimum batches and authored quantities for unsafe scaling.
