"use client";

import { formatShoppingItemDisplayName } from "@/lib/domain/shopping-list";
import { shoppingSourceMealCount } from "@/lib/domain/ingredient-reuse";

import Link from "next/link";
import { track } from "@/lib/analytics";

import { SpaceHeader } from "@/components/space-header";
import { ContextSelector } from "@/features/household/context-selector";
import { useHouseholdSpace } from "@/features/household/household-context";

import { useMutation } from "convex/react";
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Info,
  Plus,
  ShoppingBasket,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { AccountConnectionError } from "@/components/account-connection-error";
import { Button, ButtonLink } from "@/components/ui/button";
import {
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { formatPlanDateRange } from "@/lib/domain/plan-display";
import { SHOPPING_CATEGORIES } from "@/lib/domain/recipes";
import type { ShoppingListCategory } from "@/lib/domain/shopping-list";
import { cn } from "@/lib/utils/cn";

import type {
  ReadyShoppingList,
  ShoppingItem,
  ShoppingListSummary,
  SelectedShoppingList,
} from "./shopping-list-types";
import {
  optimisticRemovedAt,
  optimisticallyUpdateShoppingItem,
} from "./optimistic-shopping-items";
import {
  IngredientSourcesDrawer,
  ShoppingListHistoryDrawer,
} from "./shopping-list-drawers";
import { useShoppingListPreparation } from "./use-shopping-list-preparation";
import { useShoppingListSelection } from "./use-shopping-list-selection";

const categoryOrder: ShoppingListCategory[] = [...SHOPPING_CATEGORIES];

const categoryLabels: Record<ShoppingListCategory, string> = {
  fruit_and_veg: "Fruit & veg",
  meat_and_fish: "Meat & fish",
  dairy_and_eggs: "Dairy & eggs",
  pantry: "Pantry",
  bakery: "Bakery",
  other: "Other",
};

export function ShoppingListPage() {
  const {
    status,
    isAuthenticated,
    spaceReady,
    current,
    recentLists,
    selectedList,
    requestedList,
    currentListId,
    selectList,
  } = useShoppingListSelection();

  if (
    status === "loading" ||
    !spaceReady ||
    (isAuthenticated && (current === undefined || recentLists === undefined))
  ) {
    return <ShoppingListLoading />;
  }

  if (status === "connection_error") {
    return <AccountConnectionError />;
  }

  if (!isAuthenticated) {
    return <NoActivePlan />;
  }

  if (current === undefined) {
    return <ShoppingListLoading />;
  }

  if (current.status === "active_plan_conflict") {
    return <ShoppingListUnavailable />;
  }

  const hasHistoricalLists = (recentLists?.length ?? 0) > 0;
  if (current.status === "no_active_plan" && !hasHistoricalLists) {
    return <NoActivePlan />;
  }

  if (
    requestedList !== undefined &&
    requestedList._id !== currentListId &&
    selectedList === undefined
  ) {
    return <ShoppingListLoading message="Loading that shopping list…" />;
  }

  return (
    <ReadyShoppingListPage
      current={current.status === "ready" ? current : null}
      recentLists={recentLists ?? []}
      selectedList={selectedList ?? null}
      onSelectList={selectList}
    />
  );
}

export function ShoppingListPageFallback() {
  return <ShoppingListLoading />;
}

function ReadyShoppingListPage({
  current,
  recentLists,
  selectedList,
  onSelectList,
}: {
  current: ReadyShoppingList | null;
  recentLists: ShoppingListSummary[];
  selectedList: SelectedShoppingList | null;
  onSelectList: (shoppingListId: Id<"shoppingLists"> | null) => void;
}) {
  const { spaceArgs, isHousehold } = useHouseholdSpace();
  const addExtra = useMutation(api.shoppingLists.addItem);
  const [extraOpen, setExtraOpen] = useState(false);
  const [extraName, setExtraName] = useState("");
  const [addingExtra, setAddingExtra] = useState(false);
  const setItemCheckedMutation = useMutation(api.shoppingLists.setItemChecked);
  const removeItemMutation = useMutation(api.shoppingLists.removeItem);
  const restoreItemMutation = useMutation(api.shoppingLists.restoreItem);
  const setStapleIncludedMutation = useMutation(
    api.shoppingLists.setStapleIncluded,
  );
  const includeAllStaples = useMutation(api.shoppingLists.includeAllStaples);
  const setItemChecked = useMemo(
    () =>
      setItemCheckedMutation.withOptimisticUpdate(
        (localStore, { itemId, checked }) => {
          optimisticallyUpdateShoppingItem(localStore, itemId, (item) => ({
            ...item,
            checked,
          }));
        },
      ),
    [setItemCheckedMutation],
  );
  const removeItem = useMemo(
    () =>
      removeItemMutation.withOptimisticUpdate((localStore, { itemId }) => {
        optimisticallyUpdateShoppingItem(localStore, itemId, (item) => ({
          ...item,
          deletedAt: optimisticRemovedAt,
        }));
      }),
    [removeItemMutation],
  );
  const restoreItem = useMemo(
    () =>
      restoreItemMutation.withOptimisticUpdate((localStore, { itemId }) => {
        optimisticallyUpdateShoppingItem(localStore, itemId, (item) => ({
          ...item,
          deletedAt: null,
        }));
      }),
    [restoreItemMutation],
  );
  const setStapleIncluded = useMemo(
    () =>
      setStapleIncludedMutation.withOptimisticUpdate(
        (localStore, { itemId, included }) => {
          optimisticallyUpdateShoppingItem(localStore, itemId, (item) => ({
            ...item,
            included,
            checked: included ? item.checked : false,
          }));
        },
      ),
    [setStapleIncludedMutation],
  );
  const { needsSync, isSyncing, syncError, retrySync } =
    useShoppingListPreparation(current);
  const [hideChecked, setHideChecked] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [selectedItemId, setSelectedItemId] =
    useState<Id<"shoppingListItems"> | null>(null);
  const currentList = current?.list ?? null;
  const list = selectedList ?? currentList;
  const viewedList = useRef<string | null>(null);
  const visibleListId = list?._id;
  useEffect(() => {
    if (visibleListId && viewedList.current !== visibleListId) {
      viewedList.current = visibleListId;
      track("shopping_list_viewed", {});
    }
  }, [visibleListId]);
  if (current !== null && (needsSync || current.list === null)) {
    return (
      <ShoppingListLoading
        message={syncError ?? "Preparing this plan’s shopping list…"}
        action={
          syncError ? (
            <Button className="mt-5" disabled={isSyncing} onClick={retrySync}>
              Try again
            </Button>
          ) : null
        }
      />
    );
  }

  if (list === null) {
    return (
      <HistoricalListPicker
        recentLists={recentLists}
        onOpenHistory={() => setHistoryOpen(true)}
        historyOpen={historyOpen}
        onHistoryOpenChange={setHistoryOpen}
        onSelectList={(shoppingListId) => {
          setHistoryOpen(false);
          onSelectList(shoppingListId);
        }}
      />
    );
  }

  const isPreviousList = selectedList !== null || currentList === null;
  const listStartDate = list.startDate;
  const listEndDate = list.endDate;
  const listMealCount = list.mealCount;
  const shoppingListId = list._id;
  const items = list.items;

  const activeItems = items.filter(
    (item) => item.deletedAt === null && item.included,
  );
  const stapleSuggestions = items.filter(
    (item) =>
      item.deletedAt === null &&
      item.treatment === "staple" &&
      !item.included &&
      !item.isFromIngredientsToUse,
  );
  const removedItems = items
    .filter((item) => item.deletedAt !== null)
    .toSorted((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));
  const checkedCount = activeItems.filter((item) => item.checked).length;
  const isComplete =
    activeItems.length > 0 && checkedCount === activeItems.length;
  const visibleItems = hideChecked
    ? activeItems.filter((item) => !item.checked)
    : activeItems;
  const selectedItem =
    items.find((item) => item._id === selectedItemId) ?? null;

  async function handleCheckedChange(item: ShoppingItem, checked: boolean) {
    try {
      const result = await setItemChecked({
        ...spaceArgs,
        itemId: item._id,
        checked,
      });
      if (result.status !== "updated") throw new Error("Item is unavailable");
    } catch (error) {
      console.error("Failed to update a shopping item.", error);
      toast.error("That item didn’t update. Try again.");
    }
  }

  async function handleRemoveItem(
    item: ShoppingItem,
    afterClose: Promise<void>,
  ) {
    setSelectedItemId(null);
    try {
      const result =
        item.treatment === "staple" && !item.isFromIngredientsToUse
          ? await setStapleIncluded({
              ...spaceArgs,
              itemId: item._id,
              included: false,
            })
          : await removeItem({ ...spaceArgs, itemId: item._id });
      if (result.status !== "updated") throw new Error("Item is unavailable");
      await afterClose;
      toast(
        `${item.displayName} removed · ${isHousehold ? "Household" : "Private"}`,
        {
          action: {
            label: "Undo",
            onClick: () => {
              void (async () => {
                const restored =
                  item.treatment === "staple" && !item.isFromIngredientsToUse
                    ? await setStapleIncluded({
                        ...spaceArgs,
                        itemId: item._id,
                        included: true,
                      })
                    : await restoreItem({ ...spaceArgs, itemId: item._id });
                if (restored.status !== "updated")
                  throw new Error("Item unavailable");
                if (
                  item.treatment === "staple" &&
                  !item.isFromIngredientsToUse &&
                  item.checked
                )
                  await setItemChecked({
                    ...spaceArgs,
                    itemId: item._id,
                    checked: true,
                  });
              })().catch(() => toast.error("That item could not be restored."));
            },
          },
        },
      );
    } catch (error) {
      console.error("Failed to remove a shopping item.", error);
      await afterClose;
      toast.error("That item couldn’t be removed. Try again.");
    }
  }

  async function handleIncludeStaple(item: ShoppingItem) {
    try {
      const result = await setStapleIncluded({
        ...spaceArgs,
        itemId: item._id,
        included: true,
      });
      if (result.status !== "updated") throw new Error("Item is unavailable");
    } catch (error) {
      console.error("Failed to add a household staple.", error);
      toast.error("That staple couldn’t be added. Try again.");
    }
  }

  async function handleIncludeAllStaples() {
    try {
      const result = await includeAllStaples({ ...spaceArgs, shoppingListId });
      if (result.status !== "updated") throw new Error("List is unavailable");
    } catch (error) {
      console.error("Failed to add household staples.", error);
      toast.error("Those staples couldn’t be added. Try again.");
    }
  }

  async function handleRestoreItem(item: ShoppingItem) {
    try {
      const result = await restoreItem({ ...spaceArgs, itemId: item._id });
      if (result.status !== "updated") throw new Error("Item is unavailable");
    } catch (error) {
      console.error("Failed to restore a shopping item.", error);
      toast.error("That item couldn’t be restored. Try again.");
    }
  }

  return (
    <>
      <main
        aria-labelledby="shopping-heading"
        className="mx-auto flex w-full max-w-175 flex-col px-page-inline pt-5 pb-8"
      >
        <ShoppingListIntro
          startDate={listStartDate}
          endDate={listEndDate}
          mealCount={listMealCount}
          itemCount={activeItems.length}
          checkedCount={checkedCount}
          hideChecked={hideChecked}
          isComplete={isComplete}
          isPreviousList={isPreviousList}
          hasHistory={recentLists.length > 1 || currentList === null}
          showReturnToCurrent={currentList !== null && isPreviousList}
          onOpenHistory={() => setHistoryOpen(true)}
          onReturnToCurrent={() => onSelectList(null)}
          onToggleCheckedVisibility={() => setHideChecked((hidden) => !hidden)}
        />

        <div aria-live="polite" className="sr-only">
          {checkedCount} of {activeItems.length} items picked up.
        </div>

        {visibleItems.some((item) => item.isFromIngredientsToUse) ? (
          <section
            aria-labelledby="shopping-at-home"
            className="mt-5 rounded-md bg-leaf-soft p-4"
          >
            <h2
              id="shopping-at-home"
              className="text-20 font-semibold text-ink"
            >
              You said you have
            </h2>
            <p className="mt-1 text-14 leading-5 text-graphite">
              Full amounts needed for your meals. Buy a top-up if needed, or
              remove an item if you have enough.
            </p>
            <ul className="mt-2">
              <ShoppingItemRows
                items={visibleItems.filter(
                  (item) => item.isFromIngredientsToUse,
                )}
                onCheckedChange={handleCheckedChange}
                onOpenItem={setSelectedItemId}
                atHome
              />
            </ul>
          </section>
        ) : null}

        {categoryOrder.map((category) => {
          const categoryItems = visibleItems.filter(
            (item) =>
              item.category === category && !item.isFromIngredientsToUse,
          );
          if (categoryItems.length === 0) return null;
          return (
            <ShoppingCategory
              key={category}
              category={category}
              items={categoryItems}
              onCheckedChange={handleCheckedChange}
              onOpenItem={setSelectedItemId}
            />
          );
        })}

        <Button
          variant="inline"
          className="mt-4 self-start text-leaf"
          onClick={() => setExtraOpen(true)}
        >
          Add an extra
        </Button>

        {stapleSuggestions.length > 0 ? (
          <CupboardStaplesSection
            items={stapleSuggestions}
            onIncludeItem={handleIncludeStaple}
            onIncludeAll={handleIncludeAllStaples}
          />
        ) : null}

        {removedItems.length > 0 ? (
          <RemovedItemsSection
            items={removedItems}
            onRestoreItem={handleRestoreItem}
          />
        ) : null}
      </main>

      <Drawer open={extraOpen} onOpenChange={setExtraOpen}>
        <DrawerContent>
          <DrawerHeader>
            <div>
              <DrawerTitle>Add an extra</DrawerTitle>
              <DrawerDescription>
                {isHousehold
                  ? "Add something to your household shopping list."
                  : "Add something to your private shopping list."}
              </DrawerDescription>
            </div>
          </DrawerHeader>
          <DrawerBody>
            <form
              className="flex flex-col gap-4"
              onSubmit={async (event) => {
                event.preventDefault();
                if (addingExtra || !extraName.trim()) return;
                setAddingExtra(true);
                try {
                  const result = await addExtra({
                    ...spaceArgs,
                    shoppingListId,
                    name: extraName,
                  });
                  if (result.status !== "added")
                    throw new Error("List unavailable");
                  setExtraName("");
                  setExtraOpen(false);
                } catch {
                  toast.error("That extra couldn’t be added. Try again.");
                } finally {
                  setAddingExtra(false);
                }
              }}
            >
              <label className="text-14 font-semibold">
                What do you need?
                <input
                  value={extraName}
                  maxLength={120}
                  onChange={(event) => setExtraName(event.target.value)}
                  className="mt-2 min-h-12 w-full rounded-sm border border-border px-3 text-16 font-normal"
                  placeholder="e.g. Milk for breakfast"
                />
              </label>
              <Button type="submit" disabled={addingExtra || !extraName.trim()}>
                {addingExtra ? "Adding…" : "Add to list"}
              </Button>
            </form>
          </DrawerBody>
        </DrawerContent>
      </Drawer>
      <IngredientSourcesDrawer
        item={selectedItem}
        open={selectedItem !== null && selectedItem.deletedAt === null}
        onOpenChange={(open) => {
          if (!open) setSelectedItemId(null);
        }}
        onRemoveItem={handleRemoveItem}
      />
      <ShoppingListHistoryDrawer
        open={historyOpen}
        lists={recentLists}
        selectedListId={list._id}
        onOpenChange={setHistoryOpen}
        onSelect={(shoppingListId) => {
          setHistoryOpen(false);
          setHideChecked(false);
          onSelectList(
            currentList !== null && shoppingListId === currentList._id
              ? null
              : shoppingListId,
          );
        }}
      />
    </>
  );
}

function CupboardStaplesSection({
  items,
  onIncludeItem,
  onIncludeAll,
}: {
  items: ShoppingItem[];
  onIncludeItem: (item: ShoppingItem) => void | Promise<void>;
  onIncludeAll: () => void | Promise<void>;
}) {
  return (
    <section aria-labelledby="shopping-staples" className="pt-6 pb-1">
      <div className="flex min-h-11 items-center justify-between gap-4">
        <div>
          <h2
            id="shopping-staples"
            className="text-12 font-bold tracking-label text-graphite uppercase"
          >
            Check your cupboards
          </h2>
          <p className="mt-1 text-13 text-graphite">
            Everyday basics you may already have.
          </p>
        </div>
        <button
          type="button"
          className="flex min-h-11 shrink-0 items-center text-13 font-semibold text-leaf focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cadmium"
          onClick={() => void onIncludeAll()}
        >
          Add all
        </button>
      </div>
      <ul className="mt-1 rounded-sm bg-mist/50 px-3">
        {items.map((item) => (
          <li
            key={item._id}
            className="flex min-h-14 items-center gap-3 border-b border-border last:border-b-0"
          >
            <span className="min-w-0 flex-1 truncate text-15 font-medium text-graphite">
              {item.displayName}
            </span>
            <button
              type="button"
              aria-label={`Add ${item.displayName} to the shopping list`}
              className="flex min-h-11 shrink-0 items-center gap-1 text-13 font-semibold text-leaf focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cadmium"
              onClick={() => void onIncludeItem(item)}
            >
              <Plus aria-hidden="true" className="size-4" />
              Add
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ShoppingListIntro({
  startDate,
  endDate,
  mealCount,
  itemCount,
  checkedCount,
  hideChecked,
  isComplete,
  isPreviousList,
  hasHistory,
  showReturnToCurrent,
  onOpenHistory,
  onReturnToCurrent,
  onToggleCheckedVisibility,
}: {
  startDate: string;
  endDate: string;
  mealCount: number;
  itemCount: number;
  checkedCount: number;
  hideChecked: boolean;
  isComplete: boolean;
  isPreviousList: boolean;
  hasHistory: boolean;
  showReturnToCurrent: boolean;
  onOpenHistory: () => void;
  onReturnToCurrent: () => void;
  onToggleCheckedVisibility: () => void;
}) {
  const { isHousehold, household } = useHouseholdSpace();
  const progress = itemCount === 0 ? 0 : (checkedCount / itemCount) * 100;
  return (
    <section className="flex flex-col gap-2 pb-5 pt-2">
      <SpaceHeader
        headingId="shopping-heading"
        title={
          isHousehold ? "Our shopping" : household ? "My shopping" : "Shopping"
        }
        summary={
          hasHistory ? (
            <button
              type="button"
              className="flex min-h-11 max-w-full items-center gap-1 text-left text-14 font-medium leading-5 text-graphite focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cadmium"
              aria-label="Choose a recent shopping list"
              onClick={onOpenHistory}
            >
              <span>
                {isPreviousList ? "Previous list" : "This week"} ·{" "}
                {formatPlanDateRange({ startDate, endDate })}
              </span>
              <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
            </button>
          ) : (
            <p className="text-14 leading-5 text-graphite">
              This week · {formatPlanDateRange({ startDate, endDate })}
            </p>
          )
        }
        context={household ? <ContextSelector /> : null}
        action={
          showReturnToCurrent ? (
            <button
              type="button"
              className="flex min-h-11 shrink-0 items-center text-13 font-semibold leading-5 text-leaf focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cadmium"
              onClick={onReturnToCurrent}
            >
              Current list
            </button>
          ) : (
            <Link
              href="/week"
              className="flex min-h-11 shrink-0 items-center gap-1.5 text-13 font-semibold leading-5 text-leaf focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cadmium"
            >
              View week <ArrowRight aria-hidden="true" className="size-4" />
            </Link>
          )
        }
      />
      <div className="flex min-h-11 items-center justify-between gap-3 text-14">
        {hideChecked && checkedCount > 0 ? (
          <button
            type="button"
            className="min-h-11 font-semibold text-leaf focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cadmium"
            onClick={onToggleCheckedVisibility}
          >
            Show checked ({checkedCount})
          </button>
        ) : isComplete ? (
          <span className="font-semibold text-leaf">
            Everything’s picked up
          </span>
        ) : checkedCount > 0 ? (
          <button
            type="button"
            className="min-h-11 font-semibold text-leaf focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cadmium"
            onClick={onToggleCheckedVisibility}
          >
            Hide checked
          </button>
        ) : (
          <span className="font-medium text-ink">
            {itemCount} items · {mealCount} meals
          </span>
        )}
        <span className="shrink-0 text-graphite">
          {isComplete
            ? `${itemCount} of ${itemCount} items`
            : `${checkedCount} of ${itemCount} picked up`}
        </span>
      </div>
      <div className="h-1 overflow-hidden rounded-full bg-mist">
        <div
          className="h-full rounded-full bg-leaf transition-[width] motion-reduce:transition-none"
          style={{ width: `${progress}%` }}
        />
      </div>
    </section>
  );
}

function ShoppingCategory({
  category,
  items,
  onCheckedChange,
  onOpenItem,
}: {
  category: ShoppingListCategory;
  items: ShoppingItem[];
  onCheckedChange: (
    item: ShoppingItem,
    checked: boolean,
  ) => void | Promise<void>;
  onOpenItem: (itemId: Id<"shoppingListItems">) => void;
}) {
  return (
    <section aria-labelledby={`shopping-${category}`} className="pt-2.5 pb-1">
      <h2
        id={`shopping-${category}`}
        className="flex h-7 items-center text-12 font-bold tracking-label text-leaf uppercase"
      >
        {categoryLabels[category]}
      </h2>
      <ul>
        <ShoppingItemRows
          items={items}
          onCheckedChange={onCheckedChange}
          onOpenItem={onOpenItem}
        />
      </ul>
    </section>
  );
}

function RemovedItemsSection({
  items,
  onRestoreItem,
}: {
  items: ShoppingItem[];
  onRestoreItem: (item: ShoppingItem) => void | Promise<void>;
}) {
  return (
    <section aria-labelledby="shopping-removed" className="pt-6 pb-1">
      <h2
        id="shopping-removed"
        className="flex h-7 items-center text-12 font-bold tracking-label text-graphite uppercase"
      >
        Removed items
      </h2>
      <ul>
        {items.map((item) => (
          <li
            key={item._id}
            className="flex h-14 items-center border-b border-border"
          >
            <span className="min-w-0 flex-1 truncate text-16 font-medium text-graphite line-through">
              {item.displayName}
            </span>
            <button
              type="button"
              className="flex h-14 shrink-0 items-center pl-3 text-13 font-semibold text-leaf focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cadmium"
              onClick={() => void onRestoreItem(item)}
            >
              Restore
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function HistoricalListPicker({
  recentLists,
  historyOpen,
  onOpenHistory,
  onHistoryOpenChange,
  onSelectList,
}: {
  recentLists: ShoppingListSummary[];
  historyOpen: boolean;
  onOpenHistory: () => void;
  onHistoryOpenChange: (open: boolean) => void;
  onSelectList: (shoppingListId: Id<"shoppingLists">) => void;
}) {
  return (
    <>
      <main
        aria-labelledby="shopping-heading"
        className="mx-auto flex min-h-[calc(100dvh-var(--app-header-height)-var(--app-nav-height))] w-full max-w-175 flex-col px-page-inline pt-5 pb-8"
      >
        <h1
          id="shopping-heading"
          className="font-display text-32 font-bold tracking-title text-ink"
        >
          Shopping
        </h1>
        <p className="mt-1 text-14 text-graphite">
          No active plan right now. Open a previous list to keep shopping.
        </p>
        <div className="flex flex-1 flex-col items-center justify-center pb-12 text-center">
          <Button className="mt-7 w-full" onClick={onOpenHistory}>
            Choose a previous list
          </Button>
          <ButtonLink href="/week" variant="secondary" className="mt-3 w-full">
            Plan my week
          </ButtonLink>
        </div>
      </main>
      <ShoppingListHistoryDrawer
        open={historyOpen}
        lists={recentLists}
        selectedListId={null}
        onOpenChange={onHistoryOpenChange}
        onSelect={onSelectList}
      />
    </>
  );
}

function NoActivePlan() {
  const { isHousehold, household } = useHouseholdSpace();
  return (
    <main
      aria-labelledby="shopping-heading"
      className="mx-auto flex min-h-[calc(100dvh-var(--app-header-height)-var(--app-nav-height))] w-full max-w-175 flex-col px-page-inline pt-5 pb-8"
    >
      <SpaceHeader
        headingId="shopping-heading"
        title={
          isHousehold ? "Our shopping" : household ? "My shopping" : "Shopping"
        }
        context={household ? <ContextSelector /> : null}
        summary={
          <p className="text-14 leading-5 text-graphite">
            Your list is created from your active meal plan.
          </p>
        }
      />
      <div className="flex flex-1 flex-col items-center justify-center pb-12 text-center">
        <div className="flex items-center gap-3 text-ink" aria-hidden="true">
          <span className="flex size-14 items-center justify-center rounded-compact bg-mist">
            <CalendarDays className="size-6" />
          </span>
          <ArrowRight className="size-5" />
          <span className="flex size-18 items-center justify-center rounded-full bg-leaf-soft text-leaf">
            <ShoppingBasket className="size-8" />
          </span>
        </div>
        <h2 className="mt-7 max-w-80 font-display text-24 font-bold tracking-title text-ink">
          Your shopping list starts with a plan
        </h2>
        <p className="mt-2 max-w-80 text-16 leading-relaxed text-graphite">
          Plan your meals and Foodedo will combine everything you need into one
          clean list.
        </p>
        <ButtonLink href="/week" className="mt-7 w-full">
          Plan my week <ArrowRight aria-hidden="true" className="size-4.5" />
        </ButtonLink>
        <p className="mt-4 flex max-w-76 items-start gap-2 text-left text-13 text-graphite">
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Every saved meal plan keeps its own shopping list.
        </p>
      </div>
    </main>
  );
}

function ShoppingListLoading({
  message = "Loading your shopping list…",
  action = null,
}: {
  message?: string;
  action?: ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-175 px-page-inline pt-7" aria-busy>
      <div className="h-10 w-40 rounded-sm bg-mist" />
      <div className="mt-2 h-5 w-56 rounded-sm bg-mist" />
      <p className="mt-8 text-14 text-graphite">{message}</p>
      {action}
      <div className="mt-6 space-y-3">
        <div className="h-12 rounded-sm bg-mist" />
        <div className="h-12 rounded-sm bg-mist" />
        <div className="h-12 rounded-sm bg-mist" />
      </div>
    </main>
  );
}

function ShoppingListUnavailable() {
  return (
    <main className="mx-auto flex min-h-[45vh] w-full max-w-175 flex-col items-start justify-center px-page-inline py-10">
      <h1 className="font-display text-30 font-semibold tracking-title text-ink">
        Shopping is temporarily unavailable
      </h1>
      <p className="mt-2 text-15 text-graphite">
        Your account has conflicting active plans. Your saved data is unchanged.
      </p>
      <ButtonLink href="/week" className="mt-5">
        Review my week
      </ButtonLink>
    </main>
  );
}

function ShoppingItemRows({
  items,
  onCheckedChange,
  onOpenItem,
  atHome = false,
}: {
  items: ShoppingItem[];
  onCheckedChange: (
    item: ShoppingItem,
    checked: boolean,
  ) => void | Promise<void>;
  onOpenItem: (itemId: Id<"shoppingListItems">) => void;
  atHome?: boolean;
}) {
  return (
    <>
      {items.map((item) => (
        <li
          key={item._id}
          className={cn(
            "flex min-h-14 items-center border-b border-border",
            atHome && "last:border-b-0",
          )}
        >
          <label className="flex min-h-14 min-w-0 flex-1 cursor-pointer items-center py-2 text-left">
            <input
              type="checkbox"
              checked={item.checked}
              className="peer sr-only"
              onChange={(event) =>
                void onCheckedChange(item, event.currentTarget.checked)
              }
            />
            <span className="flex h-14 w-12.5 shrink-0 items-center peer-focus-visible:outline-2 peer-focus-visible:-outline-offset-2 peer-focus-visible:outline-cadmium">
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-7 items-center justify-center rounded-full border-[1.5px] transition-colors",
                  item.checked
                    ? "border-leaf bg-leaf text-paper"
                    : "border-control-muted bg-paper text-transparent",
                )}
              >
                <Check className="size-4" strokeWidth={2} />
              </span>
            </span>
            <span
              className={cn(
                "min-w-0 flex-1 text-16 font-medium text-ink",
                item.checked && "text-graphite line-through",
              )}
            >
              {atHome
                ? item.name.charAt(0).toUpperCase() + item.name.slice(1)
                : item.displayName}
              {atHome ? (
                <span className="mt-0.5 block text-14 font-normal leading-5 text-graphite">
                  {formatShoppingItemDisplayName("", item.sources).trim() ||
                    item.sources
                      .map(
                        (source) => source.amount || "See recipe for quantity",
                      )
                      .join(" + ")}{" "}
                  needed · {shoppingSourceMealCount(item.sources)}{" "}
                  {shoppingSourceMealCount(item.sources) === 1
                    ? "meal"
                    : "meals"}
                </span>
              ) : null}
              {!atHome && shoppingSourceMealCount(item.sources) > 1 ? (
                <span className="block text-12 font-normal leading-4 text-graphite">
                  Used in {shoppingSourceMealCount(item.sources)} meals
                </span>
              ) : null}
            </span>
          </label>
          <Button
            type="button"
            variant="ghost"
            size="rowIcon"
            aria-label={`View details for ${item.displayName}`}
            className="justify-end focus-visible:-outline-offset-2"
            onClick={() => onOpenItem(item._id)}
          >
            <ChevronRight aria-hidden="true" className="size-4" />
          </Button>
        </li>
      ))}
    </>
  );
}
