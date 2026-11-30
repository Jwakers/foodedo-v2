import { useItems } from "./state";
export function useShoppingListSelection() {
  const items = useItems();
  const list = {
    _id: "list",
    mealPlanId: "plan",
    startDate: "2026-11-30",
    endDate: "2026-12-02",
    mealCount: 3,
    needsSync: false,
    items,
  };
  return {
    status: "authenticated",
    isAuthenticated: true,
    spaceReady: true,
    current: {
      status: "ready",
      currentMealPlanId: "plan",
      startDate: list.startDate,
      endDate: list.endDate,
      mealCount: 3,
      list,
    },
    recentLists: [],
    selectedList: null,
    requestedList: undefined,
    currentListId: "list",
    selectList: () => {},
  };
}
