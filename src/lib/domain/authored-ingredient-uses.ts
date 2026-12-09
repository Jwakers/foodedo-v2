import {
  ingredientTextTokens,
  MAXIMUM_STEP_REFERENCES,
  type AuthoredIngredientUse,
  type StepIngredientReference,
} from "./step-ingredient-references";
import type { RecipeContent } from "./recipes";

/** Owner edits have no model call. Unchanged links remain authoritative; edited
 * instructions/ingredient identities return to the legacy fallback until they
 * are authored again. Never retain stale metadata or make the edit unsavable. */
export function invalidateEditedIngredientUses(
  previous: RecipeContent,
  next: RecipeContent,
): RecipeContent {
  const previousSteps = new Map(previous.steps.map((step) => [step.id, step]));
  const previousLines = new Map(
    previous.ingredients.map((line) => [line.id, line]),
  );
  // Adding, removing or renaming lines can change previously empty coverage.
  // Reconsider it even when no existing use points at the changed ID.
  const coverageChanged =
    next.ingredients.length !== previous.ingredients.length ||
    next.ingredients.some((line) => {
      const before = previousLines.get(line.id);
      return (
        !before || before.name !== line.name || before.group !== line.group
      );
    });
  const changedLines = new Set(
    next.ingredients
      .filter((line) => {
        const before = previousLines.get(line.id);
        return (
          !before ||
          before.name !== line.name ||
          before.group !== line.group ||
          before.note !== line.note
        );
      })
      .map((line) => line.id),
  );
  const currentIds = new Set(next.ingredients.map((line) => line.id));
  for (const line of previous.ingredients)
    if (!currentIds.has(line.id)) changedLines.add(line.id);
  return {
    ...next,
    steps: next.steps.map((step) => {
      const before = previousSteps.get(step.id);
      if (
        !before?.ingredientUses ||
        !step.ingredientUses ||
        JSON.stringify(before.ingredientUses) !==
          JSON.stringify(step.ingredientUses)
      )
        return step;
      if (
        !coverageChanged &&
        before.text === step.text &&
        before.group === step.group &&
        !step.ingredientUses.some((use) => changedLines.has(use.ingredientId))
      )
        return step;
      const result = { ...step };
      delete result.ingredientUses;
      delete result.ingredientMapping;
      return result;
    }),
  };
}

export class AuthoredIngredientUseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthoredIngredientUseError";
  }
}

/** Structural acceptance only. Culinary review establishes semantic correctness
 * and coverage; matching never substitutes a different ingredient line. */
export function authoredIngredientReferences(
  text: string,
  uses: readonly AuthoredIngredientUse[],
  ingredientIds: ReadonlySet<string>,
): StepIngredientReference[] {
  if (uses.length > MAXIMUM_STEP_REFERENCES)
    throw new AuthoredIngredientUseError(
      "Too many authored ingredient uses in a step.",
    );
  const tokens = ingredientTextTokens(text);
  const starts = new Set(tokens.map((token) => token.start));
  const ends = new Set(tokens.map((token) => token.end));
  const usages = new Set([
    "whole",
    "recipe_total",
    "remaining",
    "optional",
    "instruction_amount",
  ]);
  const references = uses
    .map((use) => {
      if (
        !ingredientIds.has(use.ingredientId) ||
        !use.quote.trim() ||
        use.quote !== use.quote.trim() ||
        !Number.isInteger(use.occurrence) ||
        use.occurrence < 1 ||
        use.occurrence > MAXIMUM_STEP_REFERENCES ||
        !usages.has(use.usage) ||
        typeof use.optional !== "boolean"
      )
        throw new AuthoredIngredientUseError(
          "Invalid authored ingredient use: check ingredient ID, quote, occurrence and usage.",
        );
      let start = -1;
      let found = 0;
      for (
        let at = text.indexOf(use.quote);
        at >= 0;
        at = text.indexOf(use.quote, at + 1)
      ) {
        if (starts.has(at) && ends.has(at + use.quote.length)) {
          found++;
          if (found === use.occurrence) {
            start = at;
            break;
          }
        }
      }
      if (start < 0)
        throw new AuthoredIngredientUseError(
          `Authored ingredient quote occurrence was not found: ${use.quote.slice(0, 80)}.`,
        );
      return {
        start,
        end: start + use.quote.length,
        ingredientIds: [use.ingredientId],
        status: "resolved" as const,
        usage: use.usage,
        optional: use.optional,
      };
    })
    .sort((a, b) => a.start - b.start);
  if (
    references.some(
      (reference, index) => reference.start < (references[index - 1]?.end ?? 0),
    )
  )
    throw new AuthoredIngredientUseError(
      "Authored ingredient uses must not overlap or repeat the same mention.",
    );
  return references;
}
