# Targeted ingredient linking during generation — 9 December 2026

The local experiment supports separating ingredient linking from recipe writing. Across three paired briefs, the split process used about 46% less elapsed time and 55% less model spend for recipe text generation and review. On identical final texts, checked direct-mention coverage was 88/93 for the targeted matcher and 89/93 for the current process. This is a small, exploratory sample; it does not establish a production-wide performance guarantee.

## Method

Generated each of three explicit briefs twice: lemon-garlic chicken with divided ingredients, panko tofu bowls with separate oil entries, and white fish with separate sauce/potato butter entries. Six recipes were generated locally, without database writes, images, deployments or publication.

The current arm uses the existing `generateProposal` implementation, GPT-5.4 configuration, authored-link schema, culinary review and bounded full-recipe repair path. The experimental arm wraps that same implementation locally, removes ingredient-link fields/policies during writing and culinary review, supplies empty link arrays internally, and runs one GPT-4.1 mini structured extraction call after the culinary text is final. Recipe quality, safety, timer and deterministic validation remain in place. Its links use conservative recipe-total quantity labels rather than step-specific quantity classification; this deliberately reduces metadata detail.

Both arms use the same explicit brief and an empty comparison catalogue, isolating recipe writing/review from novelty checks. Concept selection and image generation are excluded from these measurements. The two variants generate different recipe text, so the end-to-end comparison includes generation variability. Up to two recipe runs execute concurrently; the table reports individual request-to-result time, including waiting for model responses, rather than batch wall time.

Additionally, ran the cheap matcher on each current-arm final recipe, giving a same-text comparison. Manually labelled 93 direct ingredient mentions across these three texts, excluding prepared-mixture names, safety warnings and component qualifiers inside other ingredient references. Matching counts require both the correct source span and ingredient identity; quote lengths may differ.

## Time and spend

| Brief   | Current time | Split time | Current cost | Split cost, including links |
| ------- | -----------: | ---------: | -----------: | --------------------------: |
| Chicken |      337.7 s |    112.5 s |    $0.397978 |                   $0.105199 |
| Tofu    |      270.0 s |    213.3 s |    $0.292092 |                   $0.209283 |
| Fish    |      245.2 s |    131.2 s |    $0.291039 |                   $0.131781 |
| Mean    |      284.3 s |    152.3 s |    $0.327036 |                   $0.148754 |

All six completed successfully. The three split-arm linking calls took 5.6–7.7 seconds and cost $0.000924–$0.001103 each. Total experiment spend was **$1.4303039**, including the three extra same-text matcher calls. Costs are reported Gateway usage, with all call costs present.

Current-arm recipes each needed a full-recipe repair. Chicken was blocked solely over a prepared-component link; tofu was blocked solely over quantity/optional link labels; fish had both link-label and timer findings. The split arm needed one repair, for tofu timer cues. Its fish review retained nonblocking timing and method-clarity suggestions. Even excluding repair calls, the split arm's writing/review plus linking used approximately 30% less time and 39% less cost in this sample; repair avoidance therefore does not explain the entire observed difference.

## Link quality on identical text

| Recipe  | Manually labelled mentions | Current correct | Targeted correct |
| ------- | -------------------------: | --------------: | ---------------: |
| Chicken |                         31 |              31 |               29 |
| Tofu    |                         30 |              26 |               27 |
| Fish    |                         32 |              32 |               32 |
| Total   |                         93 |      89 (95.7%) |       88 (94.6%) |

Neither retained a wrong ingredient identity or an extra annotation against this checked set after local filter correction. The targeted matcher missed two chicken-recipe potato references, and tofu-recipe salt, crumbs and a narrative tofu reference. Current-arm misses were four repeated/synonymous tofu-recipe mentions. Component-specific lemon, oil, parsley and butter assignments in the checked examples were correct. Manual inspection of the separate split-arm recipes also confirmed the dedicated oil and butter entries were matched to the appropriate components; those different texts were not included in the 93-mention score.

Initial targeted outputs exposed two filter problems. A broad prepared-component filter removed valid phrases such as “butter for the sauce” and “parsley for the salad.” It also allowed annotations inside a compound prepared-sauce name. Reprocessed the saved outputs locally, without model calls, to distinguish purpose qualifiers from prepared components and exclude those compound names. Initial and adjusted results are retained. Because the filter was adjusted against this same small sample and the manual labels were not blinded, these quality scores are exploratory rather than an independent holdout evaluation. Do not interpret zero observed wrong identities as proof of universal correctness.

## Recommendation and verification

Use a dedicated cheap-model ingredient-matching pass after final culinary edits, keeping the stronger recipe writer, culinary review and timer checks. Validate IDs, exact quotes, occurrences, overlaps and serving scaling in code. Keep the quantity labels conservative initially, tolerate uncertain/unmatched mentions, and keep annotation defects out of full-recipe culinary repairs. Exercise the corrected qualifier/compound filters and duplicate-component cases in regression tests before changing the deployed generation path; check additional unseen recipes when integrating it.

All six generated recipes and three same-text rematches passed structural reference and original/doubled-serving validation. Source recipe content was unchanged by rematching or local filtering. No application/backend source code changed, and development/production data and generation configuration were not written. Temporary evaluation scripts were removed after verification.

Durable local evidence is in the ignored `.catalogue-generation-evaluation/targeted-links-2026-12-09/` directory: paired sample JSON with raw outputs, phase telemetry and review findings; `manual-gold.json`; `quality-score.json`; `final-summary.json`; `validation.json`; and `sample-recipes.md` with annotated split-arm recipes for inspection.

## Implementation verified on development

Implemented the separate phase as `ingredient_matching` in catalogue-v18 / culinary-v9. The writer/revision schemas omit ingredient annotations; culinary review receives source content without link caches. The existing Gateway client routes matching to the separately snapshotted optional `ingredientLinkModel`, with a 60-second/5,000-token cap, no reasoning options or automatic retries, and the shared five-call run budget. Invalid individual matches are omitted. An empty extraction or provider failure retains culinary work with compatibility highlighting and a nonblocking editorial finding. Unchanged reviews preserve their existing links; interrupted revision checkpoints retain compatibility highlighting. No import or published-catalogue backfill path changes are included.

The real development admin workflow generated **Turkey, Courgette and Dill Patties with Lemony Bulgur and Tomato Salad**, retained as an unpublished `pending_review` proposal. Its four calls were writing, culinary review, culinary repair and ingredient matching. The matching call successfully used GPT-4.1 mini, taking 4,844 ms and costing $0.0010276. Total recorded run cost was $0.1955151. All 31 saved links passed original two-serving and adjusted four-serving validation. Integration status, proposal, usage and validation evidence are retained beside the evaluation files. No photograph or publication was requested.

Verification passed: 561 backend tests, lint, typecheck, the web build and Capacitor iOS web build. Development `bold-walrus-818` is synced; production generation remains unchanged. The optional config field keeps existing run snapshots valid and requires no recipe-data migration. Approval and publication still require the existing administrator workflow.
