import type { RecipeStep } from "../../src/lib/domain/recipes";

/** v1 clients only accept "deterministic" for compiled reference ranges.
 * Preserve authored provenance internally and keep the existing wire contract. */
export function clientRecipeSteps(steps: RecipeStep[]): RecipeStep[] {
  return steps.map((step) =>
    step.ingredientMapping?.origin === "authored"
      ? {
          ...step,
          ingredientMapping: {
            ...step.ingredientMapping,
            origin: "deterministic",
          },
        }
      : step,
  );
}
