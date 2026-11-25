import { formatRecipeHeading } from "@/lib/domain/recipe-headings";
import type { Metadata } from "next";
import type { CatalogueMeal } from "@/lib/domain/recipes";
import {
  formatIngredientAmount,
  formatIngredientNote,
  formatIngredientName,
} from "@/lib/domain/recipe-display";
import { siteUrl } from "@/lib/seo/site-url";
import { publicRecipePath } from "@/lib/routing/recipes";
import {
  recipeStepAnchor,
  recipeStepName,
} from "@/lib/domain/recipe-step-display";

export function recipeDescription(recipe: CatalogueMeal) {
  return (
    recipe.description?.trim() ||
    `Ingredients and step-by-step instructions for ${formatRecipeHeading(recipe.title)}.`
  );
}

export function recipeMetadata(recipe: CatalogueMeal): Metadata {
  const title = `${formatRecipeHeading(recipe.title)} | Foodedo`;
  const description = recipeDescription(recipe);
  const url = siteUrl(publicRecipePath(recipe.slug));
  const imageUrl = recipe.imageSrc ? `${url}/social-image` : undefined;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      siteName: "Foodedo",
      locale: "en_GB",
      type: "article",
      images: imageUrl
        ? [
            {
              url: imageUrl,
              width: 1200,
              height: 630,
              type: "image/jpeg",
              alt: formatRecipeHeading(recipe.title),
            },
          ]
        : undefined,
    },
    twitter: {
      card: recipe.imageSrc ? "summary_large_image" : "summary",
      title,
      description,
      images: imageUrl ? [imageUrl] : undefined,
    },
  };
}

function duration(minutes: number | undefined) {
  return minutes === undefined ? undefined : `PT${minutes}M`;
}

export function recipeStructuredData(
  recipe: CatalogueMeal,
  canonicalUrl = siteUrl(publicRecipePath(recipe.slug)),
) {
  const hasCompleteTiming =
    recipe.prepMinutes !== undefined && recipe.cookMinutes !== undefined;
  return {
    "@context": "https://schema.org",
    "@type": "Recipe",
    name: formatRecipeHeading(recipe.title),
    identifier: recipe.id,
    version: recipe.version,
    description: recipeDescription(recipe),
    url: canonicalUrl,
    // The public catalogue is curated for evening meals (product principles).
    recipeCategory: "Dinner",
    image: recipe.imageSrc
      ? new URL(recipe.imageSrc, canonicalUrl).toString()
      : undefined,
    recipeYield:
      recipe.servings === undefined ? undefined : String(recipe.servings),
    // Google expects prepTime/cookTime together. Keep partial authored timing
    // visible in the UI, but never invent the missing duration for markup.
    prepTime: hasCompleteTiming ? duration(recipe.prepMinutes) : undefined,
    cookTime: hasCompleteTiming ? duration(recipe.cookMinutes) : undefined,
    totalTime:
      recipe.prepMinutes !== undefined && recipe.cookMinutes !== undefined
        ? duration(recipe.prepMinutes + recipe.cookMinutes)
        : undefined,
    recipeIngredient: recipe.ingredients.map((ingredient) => {
      const amount = formatIngredientAmount(ingredient);
      const note = formatIngredientNote(ingredient);
      return [
        amount === "—" ? undefined : amount,
        formatIngredientName(ingredient),
        note ? `(${note})` : undefined,
      ]
        .filter(Boolean)
        .join(" ");
    }),
    recipeInstructions: recipe.steps.map((step, index) => ({
      "@type": "HowToStep",
      name: recipeStepName(step.text),
      url: `${canonicalUrl}#${recipeStepAnchor(index)}`,
      text: step.text,
    })),
  };
}
