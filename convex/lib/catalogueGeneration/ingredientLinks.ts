"use node";
import { z } from "zod";
import { enrichStepIngredients } from "../../../src/lib/domain/step-ingredients";
import type { RecipeContent } from "../../../src/lib/domain/recipes";
import {
  authoredIngredientReferences,
  AuthoredIngredientUseError,
} from "../../../src/lib/domain/authored-ingredient-uses";
import {
  ingredientUsesSchema,
  INGREDIENT_USE_AUTHORING_POLICY,
  INGREDIENT_USE_REVIEW_POLICY,
} from "../recipeIngredientUses";
import { reviewSchema, type GenerationClient } from "./models";

export const INGREDIENT_LINK_AUTHORING_VERSION = "authored-links-v1";
export const ingredientLinkOutputSchema = z.object({
  steps: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        ingredientUses: ingredientUsesSchema,
      }),
    )
    .max(100),
});

export function acceptIngredientLinks(
  recipe: RecipeContent,
  output: z.infer<typeof ingredientLinkOutputSchema>,
) {
  const byId = new Map(
    output.steps.map((step) => [step.id, step.ingredientUses]),
  );
  if (
    output.steps.length !== recipe.steps.length ||
    byId.size !== recipe.steps.length ||
    recipe.steps.some((step) => !byId.has(step.id))
  )
    throw new Error(
      "Return exactly one ingredient-use list for every original step ID, without changing IDs.",
    );
  const ingredientIds = new Set(recipe.ingredients.map((line) => line.id));
  for (const step of recipe.steps) {
    try {
      authoredIngredientReferences(
        step.text,
        byId.get(step.id)!,
        ingredientIds,
      );
    } catch (error) {
      if (error instanceof AuthoredIngredientUseError)
        throw new AuthoredIngredientUseError(
          `Step ${step.id}: ${error.message}`,
        );
      throw error;
    }
  }
  return enrichStepIngredients({
    ...recipe,
    steps: recipe.steps.map((step) => ({
      ...step,
      ingredientUses: byId.get(step.id)!,
    })),
  });
}

/** Metadata-only authoring and independent review. At most four text calls. */
export async function authorIngredientLinks(
  client: GenerationClient,
  recipe: RecipeContent,
) {
  // Legacy inferred caches are neither evidence nor instructions for new links.
  const source = {
    title: recipe.title,
    servings: recipe.servings,
    ingredients: recipe.ingredients,
    steps: recipe.steps.map(({ id, text, group }) => ({ id, text, group })),
    notes: recipe.notes,
  };
  let feedback: unknown = undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    const output = await client.text(
      attempt === 0 ? "ingredient_link_authoring" : "ingredient_link_repair",
      ingredientLinkOutputSchema,
      `Author ingredient links for this existing recipe. The recipe's text, quantities, ingredient IDs, step IDs and order are immutable. Return only the requested step IDs and ingredientUses, never rewritten recipe content. ${INGREDIENT_USE_AUTHORING_POLICY}`,
      { recipe: source, feedback },
    );
    let linked: RecipeContent;
    try {
      linked = acceptIngredientLinks(recipe, output);
    } catch (error) {
      if (attempt === 1) throw error;
      feedback = {
        structuralError:
          error instanceof Error ? error.message : "Invalid links",
        previous: output,
      };
      continue;
    }
    const review = await client.text(
      "ingredient_link_review",
      reviewSchema,
      `Independently review ingredient links against the original immutable recipe. Do not request recipe rewrites, culinary improvements or quantity changes. Review identity, direct-mention coverage, usage and optionality. ${INGREDIENT_USE_REVIEW_POLICY} Structural validation has ALREADY PROVED every exact whole-token quote occurrence and range, ingredient-ID existence and non-overlap constraint. Treat those code-verified facts as authoritative: do not recount occurrences or reject a valid quote position. An exact quote such as "the salmon" also occurs inside "the salmon fillets". ID existence does not prove the chosen ingredient identity is correct. Focus this review on semantic identity, missing mentions and quantity meaning.`,
      { recipe: source, proposed: output },
    );
    if (!review.findings.some((finding) => finding.blocking)) return linked;
    if (attempt === 1)
      throw new Error(
        `Ingredient links failed independent review: ${review.findings
          .filter((finding) => finding.blocking)
          .map((finding) => finding.message)
          .join(" ")
          .slice(0, 800)}`,
      );
    feedback = { findings: review.findings, previous: output };
  }
  throw new Error("Ingredient-link repair budget exhausted.");
}
