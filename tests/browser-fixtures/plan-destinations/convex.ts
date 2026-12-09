import { getFunctionName, type FunctionReference } from "convex/server";
import {
  useQuery as useDiscoveryQuery,
  meals,
  fixturePlan,
} from "../discovery/convex";

const signals: unknown[] = [];
export function useQuery(
  reference: FunctionReference<"query">,
  args?: unknown,
) {
  const fallback = useDiscoveryQuery(reference, args);
  if (args === "skip") return undefined;
  switch (getFunctionName(reference)) {
    case "mealPlans:getCurrent": {
      if (new URLSearchParams(location.search).has("empty")) return null;
      const plan = fixturePlan(
        !!(args as { householdId?: string })?.householdId,
      );
      if (new URLSearchParams(location.search).has("full")) {
        plan.mealSlots = Array.from({ length: 7 }, (_, index) => ({
          ...plan.mealSlots[0],
          date: `2030-11-0${index + 1}`,
          catalogueMealId: `meal-${index}`,
          title: `Dinner ${index}`,
        }));
      }
      return plan;
    }

    case "mealPlans:getCatalogueSelectionSignals":
      return signals;
    case "catalogue:getMeals":
      return (
        args as {
          meals: { catalogueMealId: string; catalogueVersion: number }[];
        }
      ).meals.map((reference) => ({
        ...meals.find((meal) => meal.id === reference.catalogueMealId)!,
        version: reference.catalogueVersion,
      }));
    default:
      return fallback;
  }
}
export function useMutation(reference: FunctionReference<"mutation">) {
  return async (args: unknown) => {
    sessionStorage.setItem(
      "fixture:last-mutation",
      JSON.stringify({ name: getFunctionName(reference), args }),
    );
    return {
      status: new URLSearchParams(location.search).has("changed")
        ? "plan_changed"
        : "planned",
    };
  };
}
