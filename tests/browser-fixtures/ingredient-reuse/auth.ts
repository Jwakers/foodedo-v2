export function useFoodedoAuth() {
  return { isAuthenticated: new URLSearchParams(location.search).has("saved") };
}
