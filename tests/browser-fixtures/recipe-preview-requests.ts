declare global {
  interface Window {
    recipePreviewRequests: Array<{ path: string; args: unknown }>;
  }
}
export function recordPreviewQuery(path: string, args: unknown) {
  window.recipePreviewRequests ??= [];
  window.recipePreviewRequests.push({ path, args });
}
