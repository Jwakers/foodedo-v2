import { getFunctionName, type FunctionReference } from "convex/server";
import { recordPreviewQuery } from "../recipe-preview-requests";
import { updateItem } from "./state";
export function useMutation(ref: FunctionReference<"mutation">) {
  const name = getFunctionName(ref);
  const mutate = async (args: { itemId?: string; checked?: boolean }) => {
    if (
      name === "shoppingLists:removeItem" &&
      new URLSearchParams(location.search).has("remove-fails")
    )
      throw new Error("Removal failed");
    if (name === "shoppingLists:setItemChecked")
      updateItem(args.itemId, { checked: args.checked });
    else if (name === "shoppingLists:removeItem")
      updateItem(args.itemId, { deletedAt: Date.now() });
    else if (name === "shoppingLists:restoreItem")
      updateItem(args.itemId, { deletedAt: null });
    else throw new Error(`Unexpected mutation ${name}`);
    return { status: "updated" };
  };
  mutate.withOptimisticUpdate = () => mutate;
  return mutate;
}
export function useQuery(ref: FunctionReference<"query">, args: unknown) {
  if (args === "skip") return undefined;
  const path = getFunctionName(ref);
  if (path !== "recipes:getMine")
    throw new Error(`Unexpected preview query ${path}`);
  recordPreviewQuery(path, args);
  const mode = new URLSearchParams(location.search).get("preview");
  if (mode === "loading") return undefined;
  if (mode === "missing") return null;
  return {
    _id: "recipe-1",
    _creationTime: 1,
    title: "Chickpea curry",
    ingredients: [
      {
        id: "spinach",
        name: "spinach",
        shoppingCategory: "fruit_and_veg",
        quantity: "500",
        unit: "g",
      },
    ],
    steps: [{ id: "cook", text: "Use the household recipe snapshot." }],
    servings: 4,
    servingScaling: "safe",
    proteinCategory: "meat-free",
    reviewIssues: [],
    householdSnapshot: true,
    source: { type: "import", method: "text", importedAt: 1 },
  };
}
