import { useSyncExternalStore } from "react";
import type { Id } from "../../../convex/_generated/dataModel";
import type { ShoppingItem } from "../../../src/features/shop/shopping-list-types";
const listeners = new Set<() => void>();
const item = (
  id: string,
  name: string,
  amount: string,
  atHome: boolean,
): ShoppingItem => ({
  _id: id as Id<"shoppingListItems">,
  name,
  displayName: `${amount} ${name}`,
  category: "fruit_and_veg",
  detailLines: [],
  sources: [
    {
      recipeId: "recipe-1" as Id<"recipes">,
      recipeTitle: "Chickpea curry",
      date: "2026-11-30",
      amount,
      requestedServings: 2,
    },
  ],
  origin: "derived",
  treatment: "required",
  included: true,
  checked: false,
  deletedAt: null,
  order: 0,
  isFromIngredientsToUse: atHome,
});
let items = [
  item("spinach", "spinach", "250 g", true),
  item("pepper", "red pepper", "2", true),
  item("carrots", "carrots", "2", false),
];
export function useItems() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => items,
    () => items,
  );
}
export function updateItem(
  id: string | undefined,
  patch: Partial<ShoppingItem>,
) {
  items = items.map((item) => (item._id === id ? { ...item, ...patch } : item));
  listeners.forEach((listener) => listener());
}
