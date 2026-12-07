import { parseDisplayQuantity } from "./ingredient-amounts";
import type { PlanIngredient } from "./ingredient-helpers";
import { normaliseIngredientName } from "./ingredient-names";
import { recipeServingModel } from "./ingredient-scaling";
import { normaliseImportedDisplayAmount } from "./recipe-normalization";
import type { CatalogueMeal } from "./recipes";

// Only flag a meaningful surplus: at least 15% of the total amount bought.
const minimumSparePercent = 15;

// Example pack weights from UK retailer listings. Availability and sizes vary.
const packs = [
  {
    name: "Beef mince",
    packGrams: 500,
    aliases: ["minced beef", "lean beef mince", "beef steak mince"],
  },
  {
    name: "Chicken breast",
    packGrams: 650,
    aliases: [
      "chicken breasts",
      "chicken breast fillet",
      "chicken breast fillets",
      "boneless chicken breast",
      "skinless chicken breast",
      "skinless chicken breasts",
    ],
  },
  {
    name: "Chicken thigh fillets",
    packGrams: 600,
    aliases: [
      "chicken thigh fillet",
      "boneless chicken thigh",
      "boneless chicken thighs",
      "boneless skinless chicken thighs",
      "skinless boneless chicken thighs",
    ],
  },
  {
    name: "Bone-in chicken thighs",
    packGrams: 1000,
    aliases: ["bone-in chicken thigh", "chicken thighs, bone-in"],
  },
  {
    name: "Turkey mince",
    packGrams: 500,
    aliases: [
      "minced turkey",
      "turkey breast mince",
      "turkey thigh mince",
      "lean turkey mince",
    ],
  },
  {
    name: "Turkey breast steaks",
    packGrams: 380,
    aliases: ["turkey breast steak"],
  },
  {
    name: "Pork mince",
    packGrams: 500,
    aliases: ["minced pork", "lean pork mince"],
  },
  { name: "Pork loin steaks", packGrams: 400, aliases: ["pork loin steak"] },
];

const packsByName = new Map(
  packs.flatMap((pack) =>
    [pack.name, ...pack.aliases].map(
      (name) => [normaliseIngredientName(name), pack] as const,
    ),
  ),
);
const chickenThighNames = new Set(
  ["chicken thigh", "chicken thighs"].map(normaliseIngredientName),
);

const thighPackNames = ["Chicken thigh fillets", "Bone-in chicken thighs"];
const [fillets, boneInThighs] = thighPackNames.map(normaliseIngredientName);

function proteinName(item: PlanIngredient) {
  return item.shoppingCategory === "meat_and_fish"
    ? normaliseIngredientName(item.name)
    : "";
}

export function isPackProtein(item: PlanIngredient) {
  const name = proteinName(item);
  return packsByName.has(name) || chickenThighNames.has(name);
}

export function planPackLeftovers(
  recipes: readonly { meal: CatalogueMeal; requestedServings?: number }[],
  onHand: readonly PlanIngredient[] = [],
) {
  const have = new Set(
    onHand.flatMap((item) => {
      const name = proteinName(item);
      if (chickenThighNames.has(name)) return thighPackNames;
      const pack = packsByName.get(name);
      return pack ? [pack.name] : [];
    }),
  );
  const totals = new Map<string, number>();
  const uncertain = new Set<string>();
  for (const { meal, requestedServings } of recipes) {
    const { ingredients } = recipeServingModel(
      meal,
      requestedServings ?? meal.servings ?? 1,
    );
    for (const line of ingredients) {
      const name = proteinName(line);
      const detail = [line.note, line.sourceText].filter(Boolean).join(" ");
      const isGenericThigh = chickenThighNames.has(name);
      const boneless = /\bboneless\b/i.test(detail);
      const boneIn = /\bbone[- ]in\b/i.test(detail);
      if (isGenericThigh && boneless === boneIn) {
        thighPackNames.forEach((packName) => uncertain.add(packName));
        continue;
      }
      const pack = packsByName.get(
        isGenericThigh ? (boneless ? fillets : boneInThighs) : name,
      );
      if (!pack) continue;
      if (
        have.has(pack.name) ||
        /\b(cooked|frozen|tinned|canned|rehydrated|drained)\b/i.test(detail) ||
        (boneIn &&
          (pack.name === "Chicken breast" ||
            pack.name === thighPackNames[0])) ||
        (boneless && pack.name === thighPackNames[1])
      ) {
        uncertain.add(pack.name);
        continue;
      }
      const match =
        normaliseImportedDisplayAmount(line)?.match(/^(.+?)\s*(kg|g)$/i);
      const quantity = match ? parseDisplayQuantity(match[1].trim()) : null;
      const grams =
        quantity === null
          ? 0
          : match?.[2].toLowerCase() === "kg"
            ? Number((quantity * 1000).toFixed(6))
            : quantity;
      if (
        !Number.isFinite(grams) ||
        !Number.isSafeInteger(Math.ceil(grams)) ||
        grams <= 0
      ) {
        uncertain.add(pack.name);
        continue;
      }
      totals.set(pack.name, (totals.get(pack.name) ?? 0) + grams);
    }
  }
  return packs.flatMap(({ name, packGrams }) => {
    const requiredGrams = Math.ceil(totals.get(name) ?? 0);
    const count = Math.ceil(requiredGrams / packGrams);
    const spareGrams = count * packGrams - requiredGrams;
    return spareGrams > 0 &&
      spareGrams * 100 >= count * packGrams * minimumSparePercent &&
      !uncertain.has(name)
      ? [{ name, packGrams, requiredGrams, spareGrams, packs: count }]
      : [];
  });
}
