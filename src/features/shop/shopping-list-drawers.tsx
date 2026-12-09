"use client";

import { useCallback, useRef, useState } from "react";

import {
  shoppingSourceMealCount,
  shoppingSourceGroups,
  shoppingSourceAmounts,
} from "@/lib/domain/ingredient-reuse";
import { Check, ChevronRight } from "lucide-react";
import type { Id } from "../../../convex/_generated/dataModel";
import { useHouseholdSpace } from "@/features/household/household-context";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
  DrawerBody,
} from "@/components/ui/drawer";
import { formatPlanDateRange } from "@/lib/domain/plan-display";
import { RecipePreviewStack } from "@/features/recipes/recipe-preview-stack";
import { cn } from "@/lib/utils/cn";
import type { ShoppingItem, ShoppingListSummary } from "./shopping-list-types";

export function ShoppingListHistoryDrawer({
  open,
  lists,
  selectedListId,
  onOpenChange,
  onSelect,
}: {
  open: boolean;
  lists: ShoppingListSummary[];
  selectedListId: Id<"shoppingLists"> | null;
  onOpenChange: (open: boolean) => void;
  onSelect: (shoppingListId: Id<"shoppingLists">) => void;
}) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[min(85dvh,38rem)]">
        <DrawerHeader className="flex-col items-stretch gap-1 pt-1 pb-4">
          <DrawerTitle>Recent shopping lists</DrawerTitle>
          <DrawerDescription>
            Pick up where you left off. Recent lists stay editable.
          </DrawerDescription>
        </DrawerHeader>
        <DrawerBody className="px-0 pb-[max(20px,env(safe-area-inset-bottom))]">
          <ul className="border-t border-border">
            {lists.map((list) => {
              const isSelected = list._id === selectedListId;
              const progressLabel =
                list.itemCount === 0
                  ? "Empty"
                  : `${list.checkedCount} of ${list.itemCount} picked up`;
              return (
                <li key={list._id} className="border-b border-border">
                  <button
                    type="button"
                    className={cn(
                      "flex min-h-18 w-full items-center px-page-inline text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cadmium",
                      isSelected && "bg-leaf-soft",
                    )}
                    aria-current={isSelected ? "true" : undefined}
                    onClick={() => onSelect(list._id)}
                  >
                    <span className="min-w-0 flex-1 pr-3">
                      <span className="block text-15 font-semibold text-ink">
                        {list.status === "active"
                          ? "Current list"
                          : "Previous list"}
                      </span>
                      <span className="mt-0.5 block text-13 text-graphite">
                        {formatPlanDateRange(list)} · {progressLabel}
                      </span>
                    </span>
                    <span className="flex w-6 shrink-0 justify-end text-leaf">
                      {isSelected ? (
                        <Check aria-hidden="true" className="size-5" />
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="px-page-inline pt-4 text-12 leading-relaxed text-graphite">
            Lists are kept for up to 30 days without activity.
          </p>
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  );
}

export function IngredientSourcesDrawer({
  item,
  open,
  onOpenChange,
  onRemoveItem,
}: {
  item: ShoppingItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRemoveItem: (
    item: ShoppingItem,
    afterClose: Promise<void>,
  ) => void | Promise<void>;
}) {
  const { isHousehold } = useHouseholdSpace();
  // Keep the selected content in place until the exit animation finishes.
  const [lastItem, setLastItem] = useState(item);
  if (item && item !== lastItem) setLastItem(item);
  const displayedItem = item ?? lastItem;
  const resolveClosed = useRef<(() => void) | null>(null);
  const contentRef = useCallback((node: HTMLDivElement | null) => {
    if (node === null) {
      // Radix unmounts the content after its exit animation, or on navigation.
      resolveClosed.current?.();
      resolveClosed.current = null;
    }
  }, []);
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent ref={contentRef} className="max-h-[min(92dvh,52rem)]">
        {displayedItem ? (
          <RecipePreviewStack key={displayedItem._id}>
            {(openRecipe) => (
              <>
                <DrawerHeader className="flex-col items-stretch gap-1.5 pt-1 pb-5">
                  <p className="text-12 font-bold tracking-label text-leaf uppercase">
                    Used for
                  </p>
                  <DrawerTitle className="text-32 font-bold">
                    {displayedItem.displayName}
                  </DrawerTitle>
                  <DrawerDescription className="text-14">
                    {shoppingSourceMealCount(displayedItem.sources) === 1
                      ? "Used by 1 meal in this week’s plan."
                      : `Combined from ${shoppingSourceMealCount(displayedItem.sources)} meals in this week’s plan.`}
                  </DrawerDescription>
                </DrawerHeader>
                <DrawerBody className="pb-7">
                  {displayedItem.isFromIngredientsToUse ? (
                    <p className="pb-4 text-14 leading-5 text-graphite">
                      You said you have this. The quantities are the full recipe
                      amounts. Check what you have and buy a top-up if needed.
                    </p>
                  ) : null}
                  <ul className="-mx-page-inline border-t border-border">
                    {shoppingSourceGroups(displayedItem.sources).map(
                      (sources, index) => {
                        const source = sources[0]!;
                        const amounts = shoppingSourceAmounts(
                          displayedItem.name,
                          sources,
                        );
                        return (
                          <li
                            key={`${source.recipeId}:${source.date ?? index}`}
                            className="border-b border-border"
                          >
                            <button
                              type="button"
                              onClick={(event) =>
                                openRecipe(
                                  {
                                    type: "personal",
                                    recipeId: source.recipeId,
                                    requestedServings: source.requestedServings,
                                  },
                                  event.currentTarget,
                                )
                              }
                              className="flex min-h-17 w-full items-center gap-3 px-page-inline py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cadmium"
                            >
                              <span className="min-w-0 flex-1">
                                <span className="block text-16 font-semibold leading-6 text-ink">
                                  {source.recipeTitle}
                                </span>
                                <span className="mt-0.5 block text-13 text-graphite">
                                  {amounts.length
                                    ? amounts.join(" + ")
                                    : "See recipe for quantity"}
                                </span>
                              </span>
                              <ChevronRight
                                aria-hidden="true"
                                className="size-4 shrink-0 text-graphite"
                              />
                            </button>
                          </li>
                        );
                      },
                    )}
                  </ul>
                  {isHousehold ? (
                    <p className="mt-4 text-14 text-graphite">
                      Removes it for everyone. You can undo.
                    </p>
                  ) : null}
                  <Button
                    variant="secondary"
                    className="mt-5 w-full"
                    onClick={() => {
                      if (resolveClosed.current) return;
                      const afterClose = new Promise<void>((resolve) => {
                        resolveClosed.current = resolve;
                      });
                      void onRemoveItem(displayedItem, afterClose);
                    }}
                  >
                    Remove from list
                  </Button>
                </DrawerBody>
              </>
            )}
          </RecipePreviewStack>
        ) : null}
      </DrawerContent>
    </Drawer>
  );
}
