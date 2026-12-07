import {
  excludedIngredient,
  ingredientSentenceAt,
} from "./step-ingredient-language";

// Identify fixed prose amounts and prepare numeric spans before rendering.
// The shared serving model scales only complete, supported metadata.
const quantity = String.raw`(?:\d+(?:[.,]\d+)?(?:\s+\d+\s*\/\s*\d+|\s*\/\s*\d+|[¼½¾⅓⅔])?|[¼½¾⅓⅔]|(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:\s+and\s+a\s+half)?|(?:half|quarter)(?:\s+(?:a|an))?|an|a)`;
const unit = String.raw`(?:kg|mg|g|ml|l|litres?|liters?|millilitres?|milliliters?|grams?|kilograms?|tsp|tbsp|teaspoons?|tablespoons?|cups?|pints?|fl\.?\s*oz|oz|ounces?|lbs?|pounds?|cloves?|tins?|cans?|packets?|packs?|bunch(?:es)?|handfuls?)`;
const modifiers = String.raw`(?:(?:large|medium|small|finely|roughly|thinly|chopped|diced|sliced|minced|crushed|grated|peeled|remaining|reserved)\s+)*`;
const measured = new RegExp(
  String.raw`(?:^|[^\p{L}\p{N}])${quantity}\s*[-–]?\s*${unit}\b`,
  "giu",
);
const beforeIngredient = new RegExp(
  String.raw`(?:^|[^\p{L}\p{N}])${quantity}\s*(?:${unit}\.?\s+)?(?:of\s+)?(?:the\s+)?${modifiers}$`,
  "iu",
);

function operationalAmountAfter(after: string) {
  if (/^\s+each\s+of\b/i.test(after)) return false;
  const process = after.match(
    /^\s*((?:[\p{L}-]+\s+){0,5}?)(at a time|per (?:batch|person|portion|serving)|for each|for every(?=\s+\d)|each)\b/iu,
  );
  const variableTarget =
    process?.[2] !== "for each" ||
    /^\s+(?:the\s+)?(?:batch|person|portion|serving|piece|fillet|breast|ball|pancake)\b/i.test(
      after.slice(process[0].length),
    );
  return (
    (process !== null &&
      variableTarget &&
      !/\b(?:and|then|with|into|to|for|before|after|stir|toss|add|mix|cook|fry|roast)\b/i.test(
        process[1]!,
      )) ||
    /^\s+(?:balls|patties|meatballs)\b/i.test(after)
  );
}

function proportionalAmountBefore(before: string) {
  return /\b(?:per|for each|for every)\s*$/i.test(before);
}

export function hasIngredientAmountBefore(before: string) {
  return beforeIngredient.test(before);
}

export function hasExplicitIngredientAmountBefore(before: string, after = "") {
  if (operationalAmountAfter(after)) return false;
  // A share of the existing quantity is relative, rather than a fixed spoonful.
  if (
    /(?:\b(?:half|quarter|third)|\d+\s*\/\s*\d+|[¼½¾⅓⅔])\s+(?:of\s+)?the\s*(?:(?:reserved|remaining|prepared)\s+)*$/iu.test(
      before,
    )
  )
    return false;
  const match = beforeIngredient.exec(before);
  return (
    match !== null && !proportionalAmountBefore(before.slice(0, match.index))
  );
}

export function hasFixedIngredientAmounts(text: string) {
  // matchAll clones the global expression, so repeated calls have no lastIndex state.
  return Array.from(text.matchAll(measured)).some((match) => {
    const after = text.slice(match.index + match[0].length);
    const start = match.index + (/^[^\p{L}\p{N}¼½¾⅓⅔]/u.test(match[0]) ? 1 : 0);
    const numeric = amountSpan(text, start);
    if (
      numeric &&
      /^[a-z]/i.test(text.slice(numeric.start, numeric.end)) &&
      !/[\s-]/.test(text[numeric.end] ?? "")
    )
      return false;
    const sentence = ingredientSentenceAt(
      text,
      match.index,
      match.index + match[0].length,
    );
    if (excludedIngredient(sentence.before, sentence.after)) return false;
    if (
      operationalAmountAfter(after) ||
      proportionalAmountBefore(sentence.before)
    )
      return false;
    // Equipment capacity is not an instruction to measure an ingredient.
    return !/^\s*[-–]?\s*(?:capacity\s+)?(?:pan|saucepan|pot|bowl|jug|dish|tray)\b/i.test(
      after,
    );
  });
}

/** Prepared once with ingredient mappings, never discovered by Cook rendering. */
export type ServingTextAmount = {
  start: number;
  end: number;
  quantity: number;
};
const numberWords: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  half: 0.5,
  quarter: 0.25,
};
function amountNumber(value: string) {
  if (numberWords[value.toLowerCase()] !== undefined)
    return numberWords[value.toLowerCase()];
  const fractions: Record<string, number> = {
    "¼": 0.25,
    "½": 0.5,
    "¾": 0.75,
    "⅓": 1 / 3,
    "⅔": 2 / 3,
  };
  if (fractions[value] !== undefined) return fractions[value];
  if (/^\d+(?:\.\d+)?$/.test(value)) return Number(value);
  const fraction = value.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/);
  return fraction && Number(fraction[3]) > 0
    ? Number(fraction[1] ?? 0) + Number(fraction[2]) / Number(fraction[3])
    : null;
}
const quantityAtStart = new RegExp(`^(${quantity})`, "iu");
function amountSpan(text: string, start: number): ServingTextAmount | null {
  const match = quantityAtStart.exec(text.slice(start));
  if (!match) return null;
  const value = amountNumber(match[1]);
  return value !== null && value > 0
    ? { start, end: start + match[1].length, quantity: value }
    : null;
}
export function servingTextAmounts(text: string) {
  const amounts: ServingTextAmount[] = [];
  let complete = true;
  for (const match of text.matchAll(measured)) {
    const sentence = ingredientSentenceAt(
      text,
      match.index,
      match.index + match[0].length,
    );
    const after = text.slice(match.index + match[0].length);
    if (
      excludedIngredient(sentence.before, sentence.after) ||
      operationalAmountAfter(after) ||
      proportionalAmountBefore(sentence.before) ||
      /^\s*[-–]?\s*(?:capacity\s+)?(?:pan|saucepan|pot|bowl|jug|dish|tray)\b/i.test(
        after,
      )
    )
      continue;
    const offset =
      match.index + (/^[^\p{L}\p{N}¼½¾⅓⅔]/u.test(match[0]) ? 1 : 0);
    // Ranges, multipacks and ratio instructions need editorial interpretation.
    const prefix = text.slice(Math.max(0, offset - 32), offset);
    if (
      /^\s*(?:tins?|cans?|jars?|packs?|packets?|bottles?|cartons?|blocks?)\b/i.test(
        after,
      )
    ) {
      complete = false;
      continue;
    }
    if (
      /(?:\d+(?:\.\d+)?|[¼½¾⅓⅔]|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half|quarter)\s*(?:[-–×x]|to|or|and)\s*$/i.test(
        prefix,
      ) ||
      /\b(?:ratio|dilut|per)\w*\b/i.test(sentence.before)
    ) {
      complete = false;
      continue;
    }
    const span = amountSpan(text, offset);
    if (
      span &&
      /^[a-z]/i.test(text.slice(span.start, span.end)) &&
      !/[\s-]/.test(text[span.end] ?? "")
    )
      continue;
    if (amounts.length >= 64) {
      complete = false;
      break;
    }
    if (span) amounts.push(span);
    else complete = false;
  }
  return { amounts, complete };
}
export function instructionServingAmount(before: string) {
  const match = beforeIngredient.exec(before);
  if (!match) return null;
  const offset = match.index + (/^[^\p{L}\p{N}¼½¾⅓⅔]/u.test(match[0]) ? 1 : 0);
  const prefix = before.slice(Math.max(0, offset - 32), offset);
  if (
    /(?:\d+(?:\.\d+)?|[¼½¾⅓⅔]|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half|quarter)\s*(?:[-–×x]|to|or|and)\s*$/i.test(
      prefix,
    )
  )
    return null;
  return amountSpan(before, offset);
}
