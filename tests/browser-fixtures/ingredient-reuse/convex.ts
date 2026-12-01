import { getFunctionName, type FunctionReference } from "convex/server";
import { recipes } from "./data";
import { recordPreviewQuery } from "../recipe-preview-requests";
export function useQuery(ref: FunctionReference<"query">, args: unknown) {
  if (args === "skip") return undefined;
  const path = getFunctionName(ref);
  recordPreviewQuery(path, args);
  const mode = new URLSearchParams(location.search).get("preview");
  if (mode === "loading") return undefined;
  if (mode === "missing") return null;
  if (path === "catalogue:getMeal") {
    const query = args as { catalogueMealId: string; catalogueVersion: number };
    return (
      recipes.find(
        (recipe) =>
          recipe.id === query.catalogueMealId &&
          recipe.version === query.catalogueVersion,
      ) ?? null
    );
  }
  if (path === "recipes:getMine") {
    const recipe = recipes[0]!;
    return {
      ...recipe,
      _id: "saved-2026-11-01",
      _creationTime: 1,
      reviewIssues: [],
      source: {
        type: "catalogue",
        catalogueMealId: recipe.id,
        catalogueVersion: recipe.version,
      },
      steps: [{ id: "cook", text: "Saved snapshot instructions." }],
    };
  }
  throw new Error(`Unexpected preview query ${path}`);
}
export function useMutation() {
  throw new Error("A recipe preview must not mutate data.");
}
