"use client";

import { formatRecipeHeading } from "@/lib/domain/recipe-headings";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DrawerFooter } from "@/components/ui/drawer";
import { RecipePreviewPane } from "@/features/recipes/recipe-preview-pane";
import type { CatalogueMeal, RecipeSource } from "@/lib/domain/recipes";

export function PlanMealRecipePreview({
  meal,
  source,
  requestedServings,
  isSwapping = false,
  onSwap,
}: {
  meal: CatalogueMeal;
  source?: RecipeSource;
  requestedServings?: number;
  isSwapping?: boolean;
  onSwap: () => void;
}) {
  return (
    <RecipePreviewPane
      meal={meal}
      source={source}
      requestedServings={requestedServings}
      footer={
        <DrawerFooter>
          <Button
            className="w-full"
            disabled={isSwapping}
            aria-busy={isSwapping || undefined}
            onClick={onSwap}
          >
            <span className="truncate">
              Swap in {formatRecipeHeading(meal.title)}
            </span>
            <ArrowRight aria-hidden="true" className="size-4.5 shrink-0" />
          </Button>
        </DrawerFooter>
      }
    />
  );
}
