import { expect, test } from "@playwright/test";
import type { CatalogueMeal } from "../../src/lib/domain/recipes";
import {
  recipeMetadata,
  recipeStructuredData,
} from "../../src/features/public-recipes/metadata";
import { jsonLd } from "../../src/features/blog/metadata";
import { recipeStepName } from "../../src/lib/domain/recipe-step-display";

const recipe: CatalogueMeal = {
  id: "meal-one",
  version: 3,
  slug: "one-pot-dinner",
  position: 1,
  title: "One-pot dinner",
  description: "A quick dinner.",
  proteinCategory: "meat-free",
  servings: 2,
  prepMinutes: 10,
  cookMinutes: 20,
  ingredients: [
    {
      id: "beans",
      name: "beans",
      quantity: "400",
      unit: "g",
      note: "drained",
      shoppingCategory: "pantry",
    },
  ],
  steps: [{ id: "cook", text: "Cook the beans." }],
};

test("recipe metadata and structured data use authored facts and the public canonical", () => {
  expect(recipeMetadata(recipe).alternates?.canonical).toBe(
    "https://www.foodedo.com/recipes/one-pot-dinner",
  );
  expect(recipeMetadata(recipe).title).toBe("One-pot dinner | Foodedo");
  const data = JSON.parse(jsonLd(recipeStructuredData(recipe)));
  expect(data).toMatchObject({
    "@type": "Recipe",
    name: recipe.title,
    recipeYield: "2",
    prepTime: "PT10M",
    cookTime: "PT20M",
    totalTime: "PT30M",
    recipeCategory: "Dinner",
    recipeIngredient: ["400 g beans (drained)"],
    recipeInstructions: [
      {
        "@type": "HowToStep",
        name: "Cook the beans.",
        text: "Cook the beans.",
        url: "https://www.foodedo.com/recipes/one-pot-dinner#step-1",
      },
    ],
  });
  for (const missing of [
    "datePublished",
    "dateModified",
    "author",
    "aggregateRating",
    "video",
    "nutrition",
  ])
    expect(data).not.toHaveProperty(missing);
});

test("optional timings, servings and images are omitted rather than fabricated", () => {
  const data = JSON.parse(
    jsonLd(
      recipeStructuredData({
        ...recipe,
        servings: undefined,
        prepMinutes: undefined,
        imageSrc: undefined,
      }),
    ),
  );
  for (const missing of ["recipeYield", "prepTime", "totalTime", "image"])
    expect(data).not.toHaveProperty(missing);
  expect(data).not.toHaveProperty("cookTime");
  expect(
    jsonLd(
      recipeStructuredData({
        ...recipe,
        title: "</script><script>unsafe</script>",
      }),
    ),
  ).not.toContain("</script>");
});

test("hydrated schema preserves the server canonical and resolves image URLs", () => {
  const canonical = "https://preview.example/recipes/one-pot-dinner";
  expect(
    recipeStructuredData({ ...recipe, imageSrc: "/photo.jpg" }, canonical),
  ).toMatchObject({
    url: canonical,
    image: "https://preview.example/photo.jpg",
    recipeInstructions: [{ url: `${canonical}#step-1` }],
  });
});

test("step names describe existing instructions without inventing actions", () => {
  expect(recipeStepName("  Heat the oil.\n Add the onions. ")).toBe(
    "Heat the oil.",
  );
  expect(recipeStepName("Add 1.5 litres of water. Bring to the boil.")).toBe(
    "Add 1.5 litres of water.",
  );
  expect(recipeStepName("Mix everything until smooth")).toBe(
    "Mix everything until smooth",
  );
  const long =
    "Put the rice in a saucepan with cold water and a pinch of salt and bring it gently to the boil before covering with a tight-fitting lid.";
  const name = recipeStepName(long);
  expect(name.length).toBeLessThanOrEqual(101);
  expect(name).toMatch(/\S…$/);
  expect(long.startsWith(name.slice(0, -1) + " ")).toBe(true);
});

test("social previews use a compact recipe-specific JPEG while schema keeps the original photo", () => {
  const withImage = { ...recipe, imageSrc: "https://images.example/large.png" };
  const metadata = recipeMetadata(withImage);
  expect(metadata.openGraph).toMatchObject({
    images: [
      {
        url: "https://www.foodedo.com/recipes/one-pot-dinner/social-image",
        width: 1200,
        height: 630,
        type: "image/jpeg",
        alt: recipe.title,
      },
    ],
  });
  expect(metadata.twitter).toMatchObject({
    card: "summary_large_image",
    images: ["https://www.foodedo.com/recipes/one-pot-dinner/social-image"],
  });
  expect(recipeStructuredData(withImage).image).toBe(withImage.imageSrc);
  expect(recipeMetadata(recipe).openGraph).toMatchObject({ images: undefined });
});

test("structured data shares the page's counted ingredient plurals and fractions", () => {
  const ingredients = [
    {
      id: "tomato",
      name: "tomato",
      quantity: "2",
      shoppingCategory: "fruit_and_veg" as const,
    },
    {
      id: "lime",
      name: "lime",
      quantity: "2",
      shoppingCategory: "fruit_and_veg" as const,
    },
    {
      id: "courgette",
      name: "courgette",
      quantity: "2",
      shoppingCategory: "fruit_and_veg" as const,
    },
    {
      id: "spice",
      name: "cumin",
      quantity: "0.5",
      unit: "tsp",
      shoppingCategory: "pantry" as const,
    },
    {
      id: "can",
      name: "chopped tomatoes",
      quantity: "1",
      unit: "400 g can",
      shoppingCategory: "pantry" as const,
    },
  ];
  expect(
    recipeStructuredData({ ...recipe, ingredients }).recipeIngredient,
  ).toEqual([
    "2 tomatoes",
    "2 limes",
    "2 courgettes",
    "½ tsp cumin",
    "1 x 400 g can chopped tomatoes",
  ]);
});
