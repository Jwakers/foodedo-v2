import { v } from "convex/values";
import { PROTEIN_CATEGORIES } from "../../src/lib/domain/recipes";
import {
  RECIPE_IMPORT_FAILURE_CODES,
  RECIPE_IMPORT_FAILURE_DETAILS,
} from "./recipeImport/contracts";

export const recipeImportFailureCodeValidator = v.union(
  ...RECIPE_IMPORT_FAILURE_CODES.map((code) => v.literal(code)),
);
export const recipeImportFailureDetailValidator = v.union(
  ...RECIPE_IMPORT_FAILURE_DETAILS.map((detail) => v.literal(detail)),
);

export const shoppingCategoryValidator = v.union(
  v.literal("fruit_and_veg"),
  v.literal("meat_and_fish"),
  v.literal("dairy_and_eggs"),
  v.literal("pantry"),
  v.literal("bakery"),
  v.literal("other"),
);

export const recipeIngredientValidator = v.object({
  id: v.string(),
  name: v.string(),
  shoppingCategory: shoppingCategoryValidator,
  quantity: v.optional(v.string()),
  unit: v.optional(v.string()),
  note: v.optional(v.string()),
  sourceText: v.optional(v.string()),
  amountText: v.optional(v.string()),
  group: v.optional(v.string()),
  noteRefs: v.optional(v.array(v.string())),
});

export const recipeIngredientInputValidator = v.object({
  id: v.string(),
  name: v.string(),
  shoppingCategory: shoppingCategoryValidator,
  quantity: v.optional(v.string()),
  unit: v.optional(v.string()),
  note: v.optional(v.string()),
  sourceText: v.optional(v.string()),
  amountText: v.optional(v.string()),
  group: v.optional(v.string()),
  noteRefs: v.optional(v.array(v.string())),
});

const servingTextAmountsValidator = v.array(
  v.object({ start: v.number(), end: v.number(), quantity: v.number() }),
);

export const authoredIngredientUseValidator = v.object({
  ingredientId: v.string(),
  quote: v.string(),
  occurrence: v.number(),
  usage: v.union(
    v.literal("whole"),
    v.literal("recipe_total"),
    v.literal("remaining"),
    v.literal("optional"),
    v.literal("instruction_amount"),
  ),
  optional: v.boolean(),
});

export const stepIngredientMappingValidator = v.object({
  version: v.literal(1),
  inputSignature: v.string(),
  origin: v.union(v.literal("deterministic"), v.literal("authored")),
  hasFixedAmounts: v.optional(v.boolean()),
  hasUnscalableAmounts: v.optional(v.boolean()),
  servingAmounts: v.optional(servingTextAmountsValidator),
  supportingAmounts: v.optional(
    v.array(
      v.object({
        kind: v.union(v.literal("note"), v.literal("ingredient_note")),
        id: v.string(),
        amounts: servingTextAmountsValidator,
      }),
    ),
  ),
  status: v.union(v.literal("complete"), v.literal("partial")),
  references: v.array(
    v.object({
      start: v.number(),
      end: v.number(),
      ingredientIds: v.array(v.string()),
      optional: v.optional(v.boolean()),
      status: v.union(v.literal("resolved"), v.literal("ambiguous")),
      usage: v.union(
        v.literal("whole"),
        v.literal("recipe_total"),
        v.literal("remaining"),
        v.literal("optional"),
        v.literal("instruction_amount"),
      ),
    }),
  ),
});

export const recipeStepValidator = v.object({
  id: v.string(),
  text: v.string(),
  group: v.optional(v.string()),
  timerCues: v.optional(
    v.array(
      v.object({
        id: v.string(),
        label: v.string(),
        durationSeconds: v.number(),
      }),
    ),
  ),
  sourceText: v.optional(v.string()),
  noteRefs: v.optional(v.array(v.string())),
  ingredientMapping: v.optional(stepIngredientMappingValidator),
  ingredientUses: v.optional(v.array(authoredIngredientUseValidator)),
});

export const recipeNoteValidator = v.object({
  id: v.string(),
  label: v.optional(v.string()),
  text: v.string(),
  sourceText: v.optional(v.string()),
});

export const recipePreheatValidator = v.object({
  appliance: v.literal("oven"),
  temperatureC: v.number(),
});

export const proteinCategoryValidator = v.union(
  ...PROTEIN_CATEGORIES.map((category) => v.literal(category)),
);

export const costBandValidator = v.union(
  v.literal("budget"),
  v.literal("standard"),
  v.literal("premium"),
);

export const recipeContentFields = {
  title: v.string(),
  cuisines: v.optional(v.array(v.string())),
  description: v.optional(v.string()),
  ingredients: v.array(recipeIngredientValidator),
  steps: v.array(recipeStepValidator),
  servings: v.optional(v.number()),
  minimumServings: v.optional(v.number()),
  prepMinutes: v.optional(v.number()),
  cookMinutes: v.optional(v.number()),
  proteinCategory: proteinCategoryValidator,
  costBand: v.optional(costBandValidator),
  preheat: v.optional(recipePreheatValidator),
  notes: v.optional(v.array(recipeNoteValidator)),
  servingScaling: v.optional(
    v.union(v.literal("safe"), v.literal("source_only")),
  ),
};

export const recipeContentValidator = v.object(recipeContentFields);

export const importDraftIssueValidator = v.object({
  area: v.union(
    v.literal("ingredients"),
    v.literal("method"),
    v.literal("metadata"),
    v.literal("notes"),
  ),
  code: v.union(
    v.literal("ambiguous"),
    v.literal("unresolved_reference"),
    v.literal("source_conflict"),
    v.literal("partial_coverage"),
  ),
  targetId: v.union(v.string(), v.null()),
  message: v.string(),
  blocking: v.boolean(),
});

export const recipeMetadataOriginValidator = v.union(
  v.literal("published"),
  v.literal("derived"),
  v.literal("estimated"),
);

export const recipeMetadataProvenanceValidator = v.object({
  servings: v.optional(recipeMetadataOriginValidator),
  minimumServings: v.optional(recipeMetadataOriginValidator),
  prepMinutes: v.optional(recipeMetadataOriginValidator),
  cookMinutes: v.optional(recipeMetadataOriginValidator),
});

export const importDraftValidator = v.object({
  recipe: recipeContentValidator,
  issues: v.array(importDraftIssueValidator),
  resolvedIssueIndexes: v.array(v.number()),
  revision: v.number(),
  sourceName: v.optional(v.string()),
  sourceAuthor: v.optional(v.string()),
  sourceImageUrls: v.optional(v.array(v.string())),
  metadataProvenance: v.optional(recipeMetadataProvenanceValidator),
});

export const recipeNormalizationWarningValidator = v.object({
  area: v.union(
    v.literal("ingredients"),
    v.literal("method"),
    v.literal("notes"),
    v.literal("metadata"),
  ),
  code: v.union(
    v.literal("ambiguous"),
    v.literal("unresolved_reference"),
    v.literal("source_conflict"),
    v.literal("partial_coverage"),
  ),
  targetId: v.optional(v.string()),
});

export const recipeSourceValidator = v.union(
  v.object({ type: v.literal("manual") }),
  v.object({
    type: v.literal("catalogue"),
    catalogueMealId: v.string(),
    catalogueVersion: v.number(),
  }),
  v.object({
    type: v.literal("import"),
    method: v.union(v.literal("url"), v.literal("text")),
    importedAt: v.number(),
    sourceUrl: v.optional(v.string()),
    sourceName: v.optional(v.string()),
    sourceAuthor: v.optional(v.string()),
    normalizationVersion: v.optional(v.number()),
    contentFingerprint: v.optional(v.string()),
    metadataProvenance: v.optional(recipeMetadataProvenanceValidator),
    normalizationWarnings: v.optional(
      v.array(recipeNormalizationWarningValidator),
    ),
  }),
);

export const recipeReviewIssueValidator = v.union(
  v.literal("servings"),
  v.literal("prep_minutes"),
  v.literal("cook_minutes"),
);

export const recipeViewValidator = v.object({
  planningKey: v.optional(v.string()),
  householdSnapshot: v.optional(v.boolean()),
  _id: v.id("recipes"),
  _creationTime: v.number(),
  ...recipeContentFields,
  imageSrc: v.optional(v.string()),
  source: recipeSourceValidator,
  reviewIssues: v.array(recipeReviewIssueValidator),
  savedAt: v.optional(v.number()),
  contentEditedAt: v.optional(v.number()),
  updatedAt: v.number(),
});

export const catalogueMealStatusValidator = v.union(
  v.literal("staging"),
  v.literal("published"),
  v.literal("retired"),
);

export const allergyEvidenceFields = {
  allergenIds: v.optional(v.array(v.string())),
  possibleAllergenIds: v.optional(v.array(v.string())),
};

export const planIngredientValidator = v.object({
  name: v.string(),
  shoppingCategory: shoppingCategoryValidator,
});

export const catalogueMealSummaryValidator = v.object({
  ingredientNames: v.optional(v.array(planIngredientValidator)),
  reuseIngredients: v.optional(v.array(recipeIngredientValidator)),
  ...allergyEvidenceFields,
  id: v.string(),
  version: v.number(),
  slug: v.string(),
  position: v.number(),
  title: v.string(),
  description: v.optional(v.string()),
  servings: v.optional(v.number()),
  minimumServings: v.optional(v.number()),
  servingScaling: v.optional(
    v.union(v.literal("safe"), v.literal("source_only")),
  ),
  prepMinutes: v.optional(v.number()),
  cookMinutes: v.optional(v.number()),
  proteinCategory: proteinCategoryValidator,
  costBand: v.optional(costBandValidator),
  imageSrc: v.optional(v.string()),
});

export const catalogueMealViewValidator = v.object({
  ingredientNames: v.optional(v.array(planIngredientValidator)),
  reuseIngredients: v.optional(v.array(recipeIngredientValidator)),
  ...allergyEvidenceFields,
  id: v.string(),
  version: v.number(),
  slug: v.string(),
  position: v.number(),
  ...recipeContentFields,
  imageSrc: v.optional(v.string()),
});

export const catalogueViewValidator = v.object({
  meals: v.array(catalogueMealSummaryValidator),
});
