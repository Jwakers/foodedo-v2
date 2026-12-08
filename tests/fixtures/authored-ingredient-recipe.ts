import type { RecipeContent } from "../../src/lib/domain/recipes";
import type { AuthoredIngredientUse } from "../../src/lib/domain/step-ingredient-references";

export const ingredientUse = (
  ingredientId: string,
  quote: string,
  occurrence = 1,
): AuthoredIngredientUse => ({
  ingredientId,
  quote,
  occurrence,
  usage: "recipe_total",
  optional: false,
});

/** Independently assigned links from the reported Vietnamese meatball cases. */
export const authoredIngredientRecipe: RecipeContent = {
  title: "Vietnamese-style meatball ingredient references",
  proteinCategory: "pork",
  servings: 4,
  prepMinutes: 10,
  cookMinutes: 20,
  ingredients: [
    {
      id: "pickle-sugar",
      name: "light brown sugar",
      quantity: "5",
      unit: "g",
      note: "for the quick pickle",
      shoppingCategory: "pantry",
    },
    {
      id: "meatball-sugar",
      name: "light brown sugar",
      quantity: "10",
      unit: "g",
      note: "for the meatballs",
      shoppingCategory: "pantry",
    },
    {
      id: "dressing-sugar",
      name: "light brown sugar",
      quantity: "20",
      unit: "g",
      note: "for the dressing",
      shoppingCategory: "pantry",
    },
    {
      id: "panko",
      name: "panko breadcrumbs",
      quantity: "50",
      unit: "g",
      shoppingCategory: "pantry",
    },
    {
      id: "meatball-fish-sauce",
      name: "fish sauce",
      quantity: "15",
      unit: "ml",
      note: "for the meatballs",
      shoppingCategory: "pantry",
    },
    {
      id: "dressing-fish-sauce",
      name: "fish sauce",
      quantity: "30",
      unit: "ml",
      note: "for the dressing",
      shoppingCategory: "pantry",
    },
    {
      id: "limes",
      name: "limes",
      quantity: "2",
      note: "juiced",
      shoppingCategory: "fruit_and_veg",
    },
  ],
  steps: [
    {
      id: "pickle",
      text: "Toss with 5 g of the sugar.",
      ingredientUses: [ingredientUse("pickle-sugar", "sugar")],
    },
    {
      id: "meatballs",
      text: "Mix the panko, 15 ml fish sauce and 10 g sugar.",
      ingredientUses: [
        ingredientUse("panko", "panko"),
        ingredientUse("meatball-fish-sauce", "fish sauce"),
        ingredientUse("meatball-sugar", "sugar"),
      ],
    },
    {
      id: "dressing",
      text: "Stir 30 ml fish sauce, the lime juice and 20 g sugar until the sugar dissolves.",
      ingredientUses: [
        ingredientUse("dressing-fish-sauce", "fish sauce"),
        ingredientUse("limes", "lime juice"),
        ingredientUse("dressing-sugar", "sugar"),
        ingredientUse("dressing-sugar", "sugar", 2),
      ],
    },
  ],
};
