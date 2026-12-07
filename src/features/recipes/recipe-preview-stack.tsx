"use client";

import { useRef, useState, type ReactNode } from "react";
import {
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerTrigger,
} from "@/components/ui/drawer";
import {
  DrawerStack,
  DrawerStackView,
  useDrawerStack,
} from "@/components/ui/drawer-stack";
import { DrawerStackHeader } from "@/components/ui/drawer-stack-header";
import { useCatalogueMeal } from "./use-catalogue";
import {
  usePersonalRecipe,
  type PersonalRecipeMeal,
} from "./use-personal-recipe";
import { RecipePreviewPane } from "./recipe-preview-pane";
import type { CatalogueMeal } from "@/lib/domain/recipes";

export type RecipePreviewTarget = (
  | { type: "personal"; recipeId: string }
  | { type: "catalogue"; catalogueMealId: string; catalogueVersion: number }
) & { requestedServings?: number };

type OpenRecipePreview = (
  target: RecipePreviewTarget,
  trigger: HTMLElement,
) => void;

export function RecipePreviewDrawer({
  target,
  trigger,
}: {
  target: RecipePreviewTarget;
  trigger: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Drawer open={open} onOpenChange={setOpen}>
      <DrawerTrigger asChild>{trigger}</DrawerTrigger>
      <DrawerContent className="h-[min(92dvh,52rem)]">
        {open ? (
          <DrawerStack rootId="recipe">
            <DrawerStackView id="recipe" layout="fill">
              {target.type === "personal" ? (
                <PersonalPreview target={target} />
              ) : (
                <CataloguePreview target={target} />
              )}
            </DrawerStackView>
          </DrawerStack>
        ) : null}
      </DrawerContent>
    </Drawer>
  );
}

/** Keeps the breakdown mounted so Back restores its scroll position and focus. */
export function RecipePreviewStack({
  children,
}: {
  children: (openRecipe: OpenRecipePreview) => ReactNode;
}) {
  const [target, setTarget] = useState<RecipePreviewTarget | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  function restoreFocus() {
    requestAnimationFrame(
      () =>
        trigger.current?.isConnected &&
        trigger.current.focus({ preventScroll: true }),
    );
  }
  return (
    <DrawerStack rootId="breakdown">
      <DrawerStackView id="breakdown" layout="fill">
        <BreakdownPane
          onSelect={(next, button) => {
            trigger.current = button;
            setTarget(next);
          }}
        >
          {children}
        </BreakdownPane>
      </DrawerStackView>
      <DrawerStackView id="recipe" layout="fill">
        {target ? (
          <LoadedRecipePreview target={target} onReturn={restoreFocus} />
        ) : null}
      </DrawerStackView>
    </DrawerStack>
  );
}

function BreakdownPane({
  children,
  onSelect,
}: {
  children: (openRecipe: OpenRecipePreview) => ReactNode;
  onSelect: OpenRecipePreview;
}) {
  const { push } = useDrawerStack();
  return children((target, trigger) => {
    onSelect(target, trigger);
    push("recipe");
  });
}

function LoadedRecipePreview({
  target,
  onReturn,
}: {
  target: RecipePreviewTarget;
  onReturn: () => void;
}) {
  const { pop } = useDrawerStack();
  function back() {
    pop();
    onReturn();
  }
  return target.type === "personal" ? (
    <PersonalPreview target={target} onBack={back} />
  ) : (
    <CataloguePreview target={target} onBack={back} />
  );
}

function PersonalPreview({
  target,
  onBack,
}: {
  target: Extract<RecipePreviewTarget, { type: "personal" }>;
  onBack?: () => void;
}) {
  const meal = usePersonalRecipe(target.recipeId);
  return (
    <PreviewResult
      meal={meal}
      requestedServings={target.requestedServings}
      onBack={onBack}
    />
  );
}
function CataloguePreview({
  target,
  onBack,
}: {
  target: Extract<RecipePreviewTarget, { type: "catalogue" }>;
  onBack?: () => void;
}) {
  const meal = useCatalogueMeal(
    target.catalogueMealId,
    target.catalogueVersion,
  );
  return (
    <PreviewResult
      meal={meal}
      requestedServings={target.requestedServings}
      onBack={onBack}
    />
  );
}
function PreviewResult({
  meal,
  requestedServings,
  onBack,
}: {
  meal: CatalogueMeal | PersonalRecipeMeal | null | undefined;
  requestedServings?: number;
  onBack?: () => void;
}) {
  if (meal)
    return (
      <RecipePreviewPane
        meal={meal}
        requestedServings={requestedServings}
        source={"source" in meal ? meal.source : undefined}
        householdSnapshot={
          "householdSnapshot" in meal ? meal.householdSnapshot : undefined
        }
        onBack={onBack}
      />
    );
  return (
    <>
      <DrawerStackHeader
        title="Recipe details"
        closeLabel="Close recipe details"
        onBack={onBack}
      />
      <DrawerBody>
        <p className="py-6 text-15 text-graphite" role="status">
          {meal === undefined
            ? "Loading recipe…"
            : "This recipe is no longer available."}
        </p>
      </DrawerBody>
    </>
  );
}
