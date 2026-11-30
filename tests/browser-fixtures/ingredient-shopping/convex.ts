import { getFunctionName, type FunctionReference } from "convex/server";
import { updateItem } from "./state";
export function useMutation(ref: FunctionReference<"mutation">) {
  const name = getFunctionName(ref);
  const mutate = async (args: { itemId?: string; checked?: boolean }) => {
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
export function useQuery() {
  return undefined;
}
