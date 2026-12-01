import type { Redirect } from "next/dist/lib/load-custom-routes";

/** Permanent redirects for merged and removed editorial posts. */
export const blogRedirects: Redirect[] = [
  {
    source: "/blog/meal-planning-busy-families-simple-weekly-system",
    destination: "/blog/tips-for-planning-family-friendly-weekly-meal-plan",
    permanent: true,
  },
  {
    source: "/blog/overcoming-meal-planning-challenges-busy-families",
    destination: "/blog/tips-for-planning-family-friendly-weekly-meal-plan",
    permanent: true,
  },
  {
    source: "/blog/quick-weeknight-dinners-busy-families",
    destination: "/blog/tips-for-planning-family-friendly-weekly-meal-plan",
    permanent: true,
  },
  {
    source: "/blog/stop-asking-whats-for-dinner-foodedo",
    destination:
      "/blog/why-deciding-whats-for-dinner-is-harder-than-cooking-it",
    permanent: true,
  },
  {
    source: "/blog/eliminate-weekly-food-decisions-meal-planning",
    destination:
      "/blog/why-deciding-whats-for-dinner-is-harder-than-cooking-it",
    permanent: true,
  },
  {
    source: "/blog/simplified-meal-planning-for-those-who-hate-it",
    destination:
      "/blog/why-deciding-whats-for-dinner-is-harder-than-cooking-it",
    permanent: true,
  },
  {
    source: "/blog/efficiently-organise-recipe-collection",
    destination: "/blog/how-to-save-and-organise-recipes-from-websites",
    permanent: true,
  },
  {
    source: "/blog/weekly-meal-plan-family-of-4-shopping-list",
    destination: "/blog/tips-for-planning-family-friendly-weekly-meal-plan",
    permanent: true,
  },
  {
    source: "/blog/what-to-cook-this-week-meal-plan-generator",
    destination: "/blog/tips-for-planning-family-friendly-weekly-meal-plan",
    permanent: true,
  },
  {
    source: "/blog/use-foodedo-for-stress-free-family-dinners",
    destination: "/blog/tips-for-planning-family-friendly-weekly-meal-plan",
    permanent: true,
  },
  {
    source: "/blog/best-family-meal-planner-apps",
    destination: "/blog/how-to-choose-a-meal-planner",
    permanent: true,
  },
  {
    source: "/blog/best-weekly-meal-planner-apps",
    destination: "/blog/how-to-choose-a-meal-planner",
    permanent: true,
  },
  {
    source: "/blog/best-meal-planner-apps-with-a-shopping-list",
    destination: "/blog/how-to-choose-a-meal-planner",
    permanent: true,
  },
  {
    source: "/blog/best-digital-recipe-book-apps",
    destination: "/blog/how-to-choose-a-meal-planner",
    permanent: true,
  },
  {
    source: "/blog/best-apps-to-save-recipes-from-social-media",
    destination: "/blog/how-to-choose-a-meal-planner",
    permanent: true,
  },
  {
    source: "/blog/best-apps-to-turn-recipes-into-a-shopping-list",
    destination: "/blog/how-to-choose-a-meal-planner",
    permanent: true,
  },
  {
    source: "/blog/why-you-need-a-rice-cooker-for-family-meal-planning",
    destination: "/blog",
    permanent: true,
  },
  {
    source: "/blog/keeping-kitchen-cupboards-organised",
    destination: "/blog",
    permanent: true,
  },
  {
    source: "/blog/key-principles-cooking-delicious-meals",
    destination: "/blog",
    permanent: true,
  },
  {
    source: "/blog/how-to-cook-chicken-thighs-perfectly-every-time",
    destination: "/blog",
    permanent: true,
  },
  // Merged or renamed posts (1 December 2026)
  {
    source: "/blog/best-meal-planner-apps",
    destination: "/blog/how-to-choose-a-meal-planner",
    permanent: true,
  },
  {
    source: "/blog/best-shopping-list-apps",
    destination: "/blog/how-to-choose-a-meal-planner",
    permanent: true,
  },
  {
    source: "/blog/best-apps-to-save-recipes",
    destination: "/blog/how-to-choose-a-meal-planner",
    permanent: true,
  },
  {
    source: "/blog/why-foodedo-is-best-choice-over-paprika",
    destination: "/blog/foodedo-vs-paprika",
    permanent: true,
  },
  {
    source: "/blog/involve-kids-meal-planning-busy-families",
    destination: "/blog/tips-for-planning-family-friendly-weekly-meal-plan",
    permanent: true,
  },
  {
    source: "/blog/meal-planning-for-busy-families",
    destination: "/blog/tips-for-planning-family-friendly-weekly-meal-plan",
    permanent: true,
  },
  {
    source: "/blog/sneak-healthy-foods-into-kids-meals",
    destination: "/blog/tips-for-planning-family-friendly-weekly-meal-plan",
    permanent: true,
  },
];

export default blogRedirects;
