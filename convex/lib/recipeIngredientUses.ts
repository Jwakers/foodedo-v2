import { z } from "zod";

/** Shared strict model contract. No model-supplied character offsets. */
export const ingredientUsesSchema = z
  .array(
    z.object({
      ingredientId: z.string().min(1).max(64),
      quote: z.string().min(1).max(2000),
      occurrence: z.number().int().min(1).max(32),
      usage: z.enum([
        "whole",
        "recipe_total",
        "remaining",
        "optional",
        "instruction_amount",
      ]),
      optional: z.boolean(),
    }),
  )
  .max(32);

export const INGREDIENT_USE_AUTHORING_POLICY = `Author ingredientUses for EVERY method step, including [] for steps with no direct ingredient mentions. Each use links an exact verbatim quote in that step's final text to one stable ingredientId from the ingredients array. occurrence is the ONE-BASED occurrence of that exact quote at whole-word boundaries in the step; include every repeated mention separately. Do not output character offsets. Short references such as "panko", "sugar", "lettuce" and "lime juice" must link to their actual ingredient line even when its name differs. Use full phrases where possible. Choose the correct component-specific line for duplicate ingredients (e.g. 5 g pickle sugar vs 10 g meatball sugar vs 20 g dressing sugar); never merge their quantities or link multiple lines to one quote. Read the entire method and ingredient notes to resolve context. Use usage=whole only when the full line is used here; recipe_total for divided, repeated, already-cooked or partial uses; remaining for a remaining portion; instruction_amount when the prose specifies a fixed amount; optional for optional uses. optional is independently true for optional uses. Preserve quantities in prose; ingredientUses contains links, not invented amounts. Do not link explicit exclusions, equipment names or prepared mixtures to a single raw ingredient. An action such as "oil the tray" MUST link the word "oil" when the ingredient list supplies oil for that purpose; grammatical verbs can still identify a real ingredient use. Do not link unlisted process water (boiling, soaking or rinsing) to a measured water line intended for a different component. Generic collective/prepared-component references ("the dressing", "the spices") can stay unlinked when they do not identify one ingredient line. Never invent an ingredient or guess an uncertain line; flag unresolved direct references for review. Ingredient IDs must be unique and remain stable through corrections; update quotes and occurrences whenever the method changes, and update affected uses when an ingredient is removed or replaced.`;

export const INGREDIENT_USE_REVIEW_POLICY = `Audit ingredientUses independently against the full method and ingredient list. Check every direct ingredient mention, including abbreviations and repeated mentions, has the right quote, occurrence and component-specific ingredientId. Missing direct mentions, wrong ingredient identities, dangling IDs, overlapping quotes or incorrect amount/optional usage are blocking findings. Quantity usage follows the authoring contract: instruction_amount is for a fixed measured quantity such as 15 ml or 5 g; relative halves, divided/repeated and already-cooked uses are recipe_total, not instruction_amount. A remaining portion without a fixed measured quantity is remaining. Do not demand inferred partial-quantity arithmetic. Apply the same identity rules as authoring: "oil the tray" requires a link when a listed oil line is supplied for the tray; equipment names and unlisted process water do not require links. Never map noodle-soaking or rinsing water to a measured dressing-water line. Empty [] is correct only when there are no direct ingredient mentions to link. Never approve merely because the links are structurally valid.`;
