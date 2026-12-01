"use client";

import type { ReactNode } from "react";
import { DrawerBody } from "@/components/ui/drawer";
import { DrawerStackHeader } from "@/components/ui/drawer-stack-header";
import { RecipeDetailContent } from "./recipe-detail-content";
import type { CatalogueMeal, RecipeSource } from "@/lib/domain/recipes";

/** Common recipe presentation for both choosing a meal and read-only inspection. */
export function RecipePreviewPane({
  meal,
  source,
  requestedServings,
  householdSnapshot,
  onBack,
  footer,
}: {
  meal: CatalogueMeal;
  source?: RecipeSource;
  requestedServings?: number;
  householdSnapshot?: boolean;
  onBack?: () => void;
  footer?: ReactNode;
}) {
  return (
    <>
      <DrawerStackHeader
        title="Recipe details"
        closeLabel="Close recipe details"
        onBack={onBack}
      />
      <DrawerBody className="flex min-h-0 flex-1 flex-col gap-0 overflow-y-auto px-0 pb-0">
        <RecipeDetailContent
          meal={meal}
          source={source}
          initialServings={requestedServings}
          planServings={requestedServings}
          householdSnapshot={householdSnapshot}
          presentation="preview"
        />
      </DrawerBody>
      {footer}
    </>
  );
}
