"use client";

import { useEffect, useMemo, useRef } from "react";
import { track } from "@/lib/analytics";
import { useQueries } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { InfoBox } from "@/components/ui/info-box";
import { useFoodedoAuth } from "@/features/auth/use-foodedo-auth";
import { toPersonalRecipeMeal } from "@/features/recipes/use-personal-recipe";
import {
  isPackProtein,
  planPackLeftovers,
} from "@/lib/domain/plan-pack-leftovers";
import type { CatalogueMeal } from "@/lib/domain/recipes";
import {
  useIngredientReusePlan,
  usePlanIngredients,
  usePlanRecipePreviews,
} from "./plan-ingredient-reuse";

export function PlanPackGuidance() {
  const rows = useIngredientReusePlan();
  const hasPackProtein = rows.some(
    (row) =>
      row.kind === "planned" &&
      (row.meal.ingredientNames?.some(isPackProtein) ??
        ["beef", "chicken", "turkey", "pork"].includes(
          row.meal.proteinCategory,
        )),
  );
  return hasPackProtein ? <PlanPackLeftovers /> : null;
}

function PlanPackLeftovers() {
  const rows = useIngredientReusePlan();
  const onHand = usePlanIngredients();
  const planned = useMemo(
    () => rows.filter((row) => row.kind === "planned"),
    [rows],
  );
  const previews = usePlanRecipePreviews();
  const { isAuthenticated } = useFoodedoAuth();
  // Convex keys its subscriptions by the identity of the query map.
  const planQueries = useMemo(() => {
    const queries: Parameters<typeof useQueries>[0] = {};
    for (const row of planned) {
      const target = previews.get(row.date);
      if (target?.type === "personal" && isAuthenticated) {
        queries[row.date] = {
          query: api.recipes.getMine,
          args: { recipeId: target.recipeId as Id<"recipes"> },
        };
      } else if (target?.type === "catalogue") {
        queries[row.date] = {
          query: api.catalogue.getMeal,
          args: {
            catalogueMealId: target.catalogueMealId,
            catalogueVersion: target.catalogueVersion,
          },
        };
      }
    }
    return queries;
  }, [planned, previews, isAuthenticated]);
  const queries = useQueries(planQueries);
  const resolved = planned.flatMap((row) => {
    const recipe = queries[row.date];
    if (!recipe || recipe instanceof Error) return [];
    const meal: CatalogueMeal =
      previews.get(row.date)?.type === "personal"
        ? toPersonalRecipeMeal(recipe)
        : recipe;
    return [{ meal, requestedServings: row.requestedServings }];
  });
  const leftovers =
    resolved.length === planned.length
      ? planPackLeftovers(resolved, onHand)
      : [];
  const shown = useRef(false);
  useEffect(() => {
    if (!leftovers.length || shown.current) return;
    shown.current = true;
    track("pack_leftovers_shown", { protein_count: leftovers.length });
  }, [leftovers.length]);
  if (!leftovers.length) return null;

  return (
    <InfoBox
      title="Possible leftovers"
      className="mt-4"
      dismissible
      onDismiss={() =>
        track("pack_leftovers_dismissed", { protein_count: leftovers.length })
      }
    >
      <p className="mt-1 text-13 leading-5 text-graphite">
        Check pack sizes at your shop. These amounts are based on example packs.
      </p>
      <ul className="mt-2 flex flex-col gap-1.5 text-14 leading-5 text-ink">
        {leftovers.map(
          ({ name, packs, packGrams, requiredGrams, spareGrams }) => (
            <li key={name}>
              <span className="font-semibold">{name}</span> · {requiredGrams}g
              needed. If you buy {packs} × {packGrams}g{" "}
              {packs === 1 ? "pack" : "packs"}, {spareGrams}g spare.
            </li>
          ),
        )}
      </ul>
    </InfoBox>
  );
}
