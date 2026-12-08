import { convexTest } from "../tests/convex-test";
import { afterEach, expect, test, vi } from "vitest";
import { authoredIngredientRecipe } from "../tests/fixtures/authored-ingredient-recipe";
import { internal } from "./_generated/api";
import schema from "./schema";

const model = vi.hoisted(() => ({ text: vi.fn() }));
vi.mock("./lib/catalogueGeneration/models", async (original) => ({
  ...(await original<typeof import("./lib/catalogueGeneration/models")>()),
  gatewayGenerationClient: vi.fn((_config, _deadline, telemetry) => ({
    text: async (...args: unknown[]) => {
      await telemetry({
        role: args[0],
        outcome: "timed_out",
        durationMs: 240000,
      });
      return model.text(...args);
    },
  })),
}));
const modules = import.meta.glob("./**/*.ts");
afterEach(() => {
  vi.unstubAllEnvs();
  model.text.mockReset();
});
async function setup() {
  const t = convexTest(schema, modules);
  const mealId = await t.run((ctx) =>
    ctx.db.insert("catalogueMeals", {
      ...authoredIngredientRecipe,
      catalogueMealId: "pilot",
      version: 1,
      status: "retired",
      slug: "pilot",
      position: 0,
      createdAt: 1,
    }),
  );
  return { t, mealId };
}
test("failed authoring returns safe diagnostics and saves no accepted metadata", async () => {
  vi.stubEnv(
    "CONVEX_CLOUD_URL",
    "https://bold-walrus-818.eu-west-1.convex.cloud",
  );
  model.text.mockRejectedValue(new Error("private provider response"));
  const { t, mealId } = await setup();
  const before = await t.run((ctx) => ctx.db.get(mealId));
  const result = await t.action(internal.catalogueIngredientLinkActions.run, {
    mealId,
  });
  expect(result).toMatchObject({
    status: "failed",
    references: 0,
    calls: 1,
    costUsd: null,
    outcomes: [
      {
        role: "ingredient_link_authoring",
        outcome: "timed_out",
        durationMs: 240000,
      },
    ],
  });
  expect(JSON.stringify(result)).not.toContain("private provider response");
  expect(await t.run((ctx) => ctx.db.get(mealId))).toEqual(before);
  expect(
    (await t.query(internal.catalogueIngredientLinks.payload, { mealId }))
      ?.alreadyAccepted,
  ).toBe(false);
});
test("AI backfill refuses production before any model call", async () => {
  vi.stubEnv("CONVEX_CLOUD_URL", "https://moonlit-perch-843.convex.cloud");
  const { t, mealId } = await setup();
  await expect(
    t.action(internal.catalogueIngredientLinkActions.run, { mealId }),
  ).rejects.toThrow("restricted to Foodedo V2 development");
  await expect(
    t.mutation(internal.catalogueIngredientLinks.enqueue, { mealId }),
  ).rejects.toThrow("restricted to Foodedo V2 development");
  expect(model.text).not.toHaveBeenCalled();
});
