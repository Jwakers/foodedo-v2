export function useShoppingListPreparation() {
  return {
    needsSync: false,
    isSyncing: false,
    syncError: null,
    retrySync: () => {},
  };
}
