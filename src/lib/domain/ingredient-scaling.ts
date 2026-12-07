import type { ServingTextAmount } from "./step-ingredient-amounts";
import {
  RECIPE_LIMITS,
  type RecipeContent,
  type RecipeIngredientLine,
  type RecipeSource,
} from "./recipes";

type ServingMetadata = Pick<
  RecipeContent,
  "servings" | "minimumServings" | "servingScaling"
> & {
  source?: Pick<RecipeSource, "type">;
  steps?: RecipeContent["steps"];
  notes?: RecipeContent["notes"];
};

/** Older private imports must keep their authored amounts until proven scalable. */
export function recipeServingScaling(
  recipe: Pick<ServingMetadata, "servingScaling" | "source" | "steps">,
) {
  // Scale fixed instruction amounts only when their prepared numeric spans are complete.
  // Cook consumes these mappings; it never discovers amounts in method prose.
  if (
    recipe.steps?.some(
      (step) =>
        step.ingredientMapping?.hasUnscalableAmounts ||
        ((step.ingredientMapping?.hasFixedAmounts ||
          step.ingredientMapping?.references.some(
            (reference) => reference.usage === "instruction_amount",
          )) &&
          step.ingredientMapping?.hasUnscalableAmounts !== false),
    )
  )
    return "source_only";
  return (
    recipe.servingScaling ??
    (recipe.source?.type === "import" ? "source_only" : "safe")
  );
}

export type ScaledIngredientLine = RecipeIngredientLine;

const fractionValues: Record<string, number> = {
  "¼": 0.25,
  "½": 0.5,
  "¾": 0.75,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
};

const fractionCharacters = Object.keys(fractionValues).join("");
const simpleAmount = new RegExp(`^(\\d+(?:\\.\\d+)?|[${fractionCharacters}])$`);

/** Whether the existing scaling renderer can safely interpret an authored amount. */
export function canScaleIngredientQuantity(quantity: string | undefined) {
  return (
    quantity !== undefined &&
    (simpleAmount.test(quantity.trim()) || /^to taste$/i.test(quantity.trim()))
  );
}

/** Safe cooking display scaling. Authoritative text remains untouched when ambiguous. */
export function scaleIngredientLine(
  line: RecipeIngredientLine,
  baseServings: number | undefined,
  servings: number,
): RecipeIngredientLine {
  if (!line.quantity || !baseServings || baseServings < 1) return line;
  const quantity = line.quantity.trim();
  if (!simpleAmount.test(quantity)) return line;
  const number = fractionValues[quantity] ?? Number(quantity);
  if (!Number.isFinite(number)) return line;
  const scaledQuantity = formatScaledNumber((number * servings) / baseServings);
  return {
    ...line,
    quantity: scaledQuantity,
    ...(line.amountText !== undefined && servings !== baseServings
      ? { amountText: [scaledQuantity, line.unit].filter(Boolean).join(" ") }
      : {}),
  };
}

export function scaleIngredients(
  ingredients: readonly RecipeIngredientLine[],
  baseServings: number | undefined,
  servings: number,
): ScaledIngredientLine[] {
  return ingredients.map((line) =>
    scaleIngredientLine(line, baseServings, servings),
  );
}

function formatScaledNumber(value: number) {
  const fractions: Array<[number, string]> = [
    [0.25, "¼"],
    [1 / 3, "⅓"],
    [0.5, "½"],
    [2 / 3, "⅔"],
    [0.75, "¾"],
  ];
  for (const [candidate, label] of fractions) {
    if (Math.abs(value - candidate) < 0.001) return label;
  }
  if (Number.isInteger(value)) return String(value);
  const rounded = Number(value.toFixed(2));
  if (value > 0 && rounded === 0) return String(value);
  return String(rounded);
}

function scaledText(
  text: string,
  amounts: readonly ServingTextAmount[] | undefined,
  factor: number,
) {
  const replacements = (amounts ?? []).map((amount) => ({
    ...amount,
    text: formatScaledNumber(amount.quantity * factor),
  }));
  let cursor = 0;
  let value = "";
  for (const amount of replacements) {
    value += text.slice(cursor, amount.start) + amount.text;
    cursor = amount.end;
  }
  value += text.slice(cursor);
  const offset = (position: number) =>
    position +
    replacements.reduce(
      (delta, amount) =>
        delta +
        (amount.end <= position
          ? amount.text.length - (amount.end - amount.start)
          : 0),
      0,
    );
  return { text: value, offset };
}

/** The same serving policy is used before displaying or buying any ingredients. */
export function resolveRecipeServings(
  recipe: ServingMetadata,
  requestedServings: number,
) {
  const requested =
    Number.isInteger(requestedServings) &&
    requestedServings >= 1 &&
    requestedServings <= RECIPE_LIMITS.servings
      ? requestedServings
      : (recipe.servings ?? 1);
  const canScale =
    recipe.servings !== undefined &&
    recipeServingScaling(recipe) !== "source_only";
  const cookingServings = canScale
    ? Math.max(requested, recipe.minimumServings ?? 1)
    : recipe.servings;
  return { requestedServings: requested, cookingServings, canScale };
}

export function recipeServingModel(
  recipe: ServingMetadata & Pick<RecipeContent, "ingredients">,
  requestedServings: number,
) {
  const resolved = resolveRecipeServings(recipe, requestedServings);
  const factor =
    resolved.canScale &&
    resolved.cookingServings !== undefined &&
    recipe.servings
      ? resolved.cookingServings / recipe.servings
      : 1;
  const support = new Map(
    recipe.steps?.[0]?.ingredientMapping?.supportingAmounts?.map((entry) => [
      `${entry.kind}:${entry.id}`,
      entry.amounts,
    ]),
  );
  return {
    ...resolved,
    ingredients: (resolved.canScale && resolved.cookingServings !== undefined
      ? scaleIngredients(
          recipe.ingredients,
          recipe.servings,
          resolved.cookingServings,
        )
      : [...recipe.ingredients]
    ).map((line) =>
      factor === 1 || !line.note
        ? line
        : {
            ...line,
            note: scaledText(
              line.note,
              support.get(`ingredient_note:${line.id}`),
              factor,
            ).text,
          },
    ),
    steps: recipe.steps?.map((step) => {
      if (factor === 1 || !step.ingredientMapping?.servingAmounts?.length)
        return step;
      const scaled = scaledText(
        step.text,
        step.ingredientMapping.servingAmounts,
        factor,
      );
      return {
        ...step,
        text: scaled.text,
        ingredientMapping: {
          ...step.ingredientMapping,
          servingAmounts: step.ingredientMapping.servingAmounts.map(
            (amount) => ({
              ...amount,
              start: scaled.offset(amount.start),
              end: scaled.offset(amount.end),
              quantity: amount.quantity * factor,
            }),
          ),
          references: step.ingredientMapping.references.map((reference) => ({
            ...reference,
            start: scaled.offset(reference.start),
            end: scaled.offset(reference.end),
          })),
        },
      };
    }),
    notes: recipe.notes?.map((note) =>
      factor === 1
        ? note
        : {
            ...note,
            text: scaledText(note.text, support.get(`note:${note.id}`), factor)
              .text,
          },
    ),
  };
}

/** Only a known minimum adjustment earns a leftover claim. */
export function minimumServingsNotice(
  recipe: ServingMetadata,
  requestedServings: number,
  actualCookingServings?: number,
) {
  const {
    cookingServings: resolvedServings,
    canScale,
    requestedServings: requested,
  } = resolveRecipeServings(recipe, requestedServings);
  const cookingServings = actualCookingServings ?? resolvedServings;
  if (
    !canScale ||
    cookingServings === undefined ||
    !recipe.minimumServings ||
    requested >= recipe.minimumServings
  )
    return null;
  const leftovers = cookingServings - requested;
  if (leftovers <= 0) return null;
  return `Makes ${cookingServings} portions for ${requested} ${requested === 1 ? "person" : "people"}. ${leftovers} ${leftovers === 1 ? "portion" : "portions"} left over.`;
}
