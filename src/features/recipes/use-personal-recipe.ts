"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";

import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { useFoodedoAuth } from "@/features/auth/use-foodedo-auth";
import { recipeAllergyEvidence } from "@/lib/domain/allergies";
import { reusableIngredientLines } from "@/lib/domain/ingredient-reuse";
import type {
  CatalogueMeal,
  RecipeReviewIssue,
  RecipeSource,
} from "@/lib/domain/recipes";

export type PersonalRecipeMeal = CatalogueMeal & {
  reuseIngredients?: CatalogueMeal["ingredients"];
  reviewIssues: RecipeReviewIssue[];
  source: RecipeSource;
  contentEditedAt?: number;
  householdSnapshot?: boolean;
};

type PersonalRecipeQueryResult = NonNullable<
  FunctionReturnType<typeof api.recipes.getMine>
>;

export function usePersonalRecipe(recipeId: string | null) {
  const { isAuthenticated } = useFoodedoAuth();
  const recipe = useQuery(
    api.recipes.getMine,
    isAuthenticated && recipeId
      ? { recipeId: recipeId as Id<"recipes"> }
      : "skip",
  );
  if (recipe === undefined || recipe === null) return recipe;
  return toPersonalRecipeMeal(recipe);
}

export function toPersonalRecipeMeal(
  recipe: PersonalRecipeQueryResult,
): PersonalRecipeMeal {
  return {
    ...recipeAllergyEvidence(recipe),
    id: recipe._id,
    planningKey:
      recipe.planningKey ??
      (recipe.source.type === "catalogue"
        ? `catalogue:${recipe.source.catalogueMealId}`
        : `recipe:${recipe._id}`),
    householdSnapshot: recipe.householdSnapshot,
    version: 1,
    slug: `personal-${recipe._id}`,
    position: 0,
    title: recipe.title,
    ...(recipe.description === undefined
      ? {}
      : { description: recipe.description }),
    ingredients: recipe.ingredients,
    reuseIngredients: reusableIngredientLines(recipe.ingredients),
    steps: recipe.steps,
    ...(recipe.servings === undefined ? {} : { servings: recipe.servings }),
    ...(recipe.minimumServings === undefined
      ? {}
      : { minimumServings: recipe.minimumServings }),
    ...(recipe.prepMinutes === undefined
      ? {}
      : { prepMinutes: recipe.prepMinutes }),
    ...(recipe.cookMinutes === undefined
      ? {}
      : { cookMinutes: recipe.cookMinutes }),
    proteinCategory: recipe.proteinCategory,
    ...(recipe.costBand === undefined ? {} : { costBand: recipe.costBand }),
    ...(recipe.preheat === undefined ? {} : { preheat: recipe.preheat }),
    ...(recipe.notes === undefined ? {} : { notes: recipe.notes }),
    ...(recipe.servingScaling === undefined
      ? {}
      : { servingScaling: recipe.servingScaling }),
    ...(recipe.imageSrc === undefined ? {} : { imageSrc: recipe.imageSrc }),
    reviewIssues: recipe.reviewIssues,
    source: recipe.source,
    ...(recipe.contentEditedAt === undefined
      ? {}
      : { contentEditedAt: recipe.contentEditedAt }),
  } satisfies PersonalRecipeMeal;
}
