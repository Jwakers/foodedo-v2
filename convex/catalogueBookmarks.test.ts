import { expect, test } from "vitest";
import { convexTest } from "../tests/convex-test";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { planIngredientKey } from "../src/lib/domain/ingredient-helpers";
import { getPlanningCandidates } from "./lib/mealPlans/selection";

const modules = import.meta.glob("./**/*.ts");
const content = {
  title: "Original recipe",
  proteinCategory: "chicken" as const,
  servings: 4,
  ingredients: [
    {
      id: "rice",
      name: "rice",
      quantity: "100",
      unit: "g",
      shoppingCategory: "pantry" as const,
    },
  ],
  steps: [{ id: "cook", text: "Cook the rice." }],
};
async function setup(legacyRows = 0) {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const ownerId = await ctx.db.insert("users", {
      authSubject: "bookmark-owner",
      name: null,
      email: null,
      createdAt: 1,
      updatedAt: 1,
    });
    const otherId = await ctx.db.insert("users", {
      authSubject: "bookmark-other",
      name: null,
      email: null,
      createdAt: 1,
      updatedAt: 1,
    });
    const imageStorageId = await ctx.storage.store(
      new Blob(["image"], { type: "image/webp" }),
    );
    const mealId = await ctx.db.insert("catalogueMeals", {
      ...content,
      catalogueMealId: "meal",
      version: 1,
      status: "published",
      slug: "meal",
      position: 0,
      imageStorageId,
      createdAt: 1,
      publishedAt: 1,
    });
    for (let i = 0; i < legacyRows; i++)
      await ctx.db.insert("recipes", {
        ...content,
        ownerId,
        source: {
          type: "catalogue",
          catalogueMealId: "meal",
          catalogueVersion: i + 1,
        },
        savedAt: i + 1,
        updatedAt: 1,
      });
    return { ownerId, otherId, mealId, imageStorageId };
  });
  return {
    t,
    ...ids,
    owner: t.withIdentity({ subject: "bookmark-owner" }),
    other: t.withIdentity({ subject: "bookmark-other" }),
  };
}
async function migrate(t: ReturnType<typeof convexTest>) {
  let result;
  do {
    result = await t.mutation(
      internal.catalogueBookmarkMigration.migrateBatch,
      {},
    );
  } while (!result.complete);
  return result;
}

test("cutover requires complete migration; bookmark saves create no private copies and stay private", async () => {
  const { t, owner, other } = await setup();
  await expect(
    t.mutation(internal.catalogueBookmarkMigration.setMode, {
      mode: "bookmarks",
    }),
  ).rejects.toThrow("Complete");
  await migrate(t);
  await t.mutation(internal.catalogueBookmarkMigration.setMode, {
    mode: "bookmarks",
  });
  const args = { catalogueMealId: "meal", catalogueVersion: 1, saved: true };
  await expect(
    t.mutation(api.recipes.setCatalogueMealSaved, args),
  ).rejects.toThrow();
  await expect(
    owner.mutation(api.recipes.setCatalogueMealSaved, {
      ...args,
      catalogueVersion: 99,
    }),
  ).rejects.toThrow();
  await owner.mutation(api.recipes.setCatalogueMealSaved, args);
  await owner.mutation(api.recipes.setCatalogueMealSaved, args);
  expect(await t.run((ctx) => ctx.db.query("recipes").collect())).toEqual([]);
  expect(await owner.query(api.recipes.listSavedCatalogueMeals, {})).toEqual([
    { catalogueMealId: "meal" },
  ]);
  await t.mutation(internal.catalogueBookmarkMigration.setMode, {
    mode: "bridge",
  });
  expect(await owner.query(api.recipes.listSavedCatalogueMeals, {})).toEqual([
    { catalogueMealId: "meal" },
  ]);
  await t.mutation(internal.catalogueBookmarkMigration.setMode, {
    mode: "bookmarks",
  });
  expect(await other.query(api.recipes.listSavedCatalogueMeals, {})).toEqual(
    [],
  );
  const options = {
    savedOnly: true,
    paginationOpts: { cursor: null, numItems: 10 },
  };
  expect((await owner.query(api.catalogue.list, options)).page).toHaveLength(1);
  expect(
    (
      await owner.query(api.catalogue.list, {
        ...options,
        sharedIngredientKeys: [
          planIngredientKey({ name: "rice", shoppingCategory: "pantry" }),
        ],
      })
    ).page,
  ).toHaveLength(1);
  expect((await other.query(api.catalogue.list, options)).page).toEqual([]);
  await other.mutation(api.recipes.setCatalogueMealSaved, {
    ...args,
    saved: false,
  });
  expect(
    await owner.query(api.recipes.listSavedCatalogueMeals, {}),
  ).toHaveLength(1);
  await owner.mutation(api.recipes.setCatalogueMealSaved, {
    ...args,
    saved: false,
  });
  expect(await owner.query(api.recipes.listSavedCatalogueMeals, {})).toEqual(
    [],
  );
});

test("migration is resumable and unsaves during migration cannot resurrect favourites", async () => {
  const { t, owner } = await setup(21);
  expect(
    await owner.query(api.recipes.listSavedCatalogueMeals, {}),
  ).toHaveLength(1);
  const first = await t.mutation(
    internal.catalogueBookmarkMigration.migrateBatch,
    {},
  );
  expect(first).toMatchObject({ complete: false, scanned: 20, created: 1 });
  await expect(
    t.mutation(internal.catalogueBookmarkMigration.setMode, {
      mode: "bookmarks",
    }),
  ).rejects.toThrow();
  await owner.mutation(api.recipes.setCatalogueMealSaved, {
    catalogueMealId: "meal",
    catalogueVersion: 1,
    saved: false,
  });
  expect(await migrate(t)).toMatchObject({
    complete: true,
    scanned: 21,
    created: 1,
  });
  expect(await owner.query(api.recipes.listSavedCatalogueMeals, {})).toEqual(
    [],
  );
  expect(
    await t.run((ctx) => ctx.db.query("catalogueBookmarks").collect()),
  ).toEqual([]);
  const before = await t.run((ctx) => ctx.db.query("recipes").collect());
  expect(before).toHaveLength(21);
  await t.mutation(internal.catalogueBookmarkMigration.migrateBatch, {});
  expect(await t.run((ctx) => ctx.db.query("recipes").collect())).toEqual(
    before,
  );
});

test("new planning and Saved use current catalogue content while existing plans retain their snapshots", async () => {
  const { t, owner, ownerId, mealId, imageStorageId } = await setup(1);
  const pinned = await t.run(async (ctx) => {
    const recipe = (await ctx.db.query("recipes").collect())[0];
    const planId = await ctx.db.insert("mealPlans", {
      ownerId,
      startDate: "2026-12-08",
      endDate: "2026-12-08",
      status: "active",
      createdAt: 1,
      updatedAt: 1,
    });
    const slotId = await ctx.db.insert("mealSlots", {
      ownerId,
      mealPlanId: planId,
      date: "2026-12-08",
      recipeId: recipe._id,
      status: "planned",
      servingsOverride: 2,
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.patch(mealId, { status: "retired" });
    await ctx.db.insert("catalogueMeals", {
      ...content,
      title: "Corrected current recipe",
      ingredients: [{ ...content.ingredients[0], quantity: "150" }],
      catalogueMealId: "meal",
      version: 2,
      status: "published",
      slug: "meal",
      position: 0,
      imageStorageId,
      createdAt: 2,
      publishedAt: 2,
    });
    return {
      recipe,
      plan: await ctx.db.get(planId),
      slot: await ctx.db.get(slotId),
    };
  });
  await migrate(t);
  const before = await t.run((ctx) =>
    ctx.db.query("catalogueBookmarks").collect(),
  );
  await t.mutation(internal.catalogueBookmarkMigration.migrateBatch, {});
  expect(
    await t.run((ctx) => ctx.db.query("catalogueBookmarks").collect()),
  ).toEqual(before);
  await t.mutation(internal.catalogueBookmarkMigration.setMode, {
    mode: "bookmarks",
  });
  const saved = await owner.query(api.catalogue.list, {
    savedOnly: true,
    paginationOpts: { cursor: null, numItems: 10 },
  });
  expect(saved.page[0].title).toBe("Corrected current recipe");
  const candidate = await owner.run(async (ctx) =>
    (await getPlanningCandidates(ctx, ownerId)).byKey.get("catalogue:meal"),
  );
  expect(candidate?.recipe).toEqual({
    type: "catalogue",
    catalogueMealId: "meal",
    catalogueVersion: 2,
  });
  expect(candidate?.isSaved).toBe(true);
  expect(
    await t.run(async (ctx) => ({
      recipe: await ctx.db.get(pinned.recipe._id),
      plan: await ctx.db.get(pinned.plan!._id),
      slot: await ctx.db.get(pinned.slot!._id),
    })),
  ).toEqual(pinned);
  await t.mutation(internal.catalogueBookmarkMigration.setMode, {
    mode: "bridge",
  });
  expect(
    await owner.query(api.recipes.listSavedCatalogueMeals, {}),
  ).toHaveLength(1);
});

test("legacy snapshot-returning API remains available after bookmark cutover", async () => {
  const { t, owner } = await setup();
  await migrate(t);
  await t.mutation(internal.catalogueBookmarkMigration.setMode, {
    mode: "bookmarks",
  });
  const result = await owner.mutation(api.recipes.saveCatalogueMeal, {
    catalogueMealId: "meal",
    catalogueVersion: 1,
  });
  expect(result.status).toBe("saved");
  expect(
    await owner.query(api.recipes.listSavedCatalogueMeals, {}),
  ).toHaveLength(1);
  expect(await t.run((ctx) => ctx.db.query("recipes").collect())).toHaveLength(
    1,
  );
});

test("account deletion removes its bookmarks and migration never recreates deleted memberships", async () => {
  const { t, owner, other, ownerId, otherId } = await setup();
  const args = { catalogueMealId: "meal", catalogueVersion: 1, saved: true };
  await owner.mutation(api.recipes.setCatalogueMealSaved, args);
  await other.mutation(api.recipes.setCatalogueMealSaved, args);
  await t.mutation(internal.users.deleteFromClerk, {
    authSubject: "bookmark-owner",
  });
  expect(await t.run((ctx) => ctx.db.get(ownerId))).toBeNull();
  await migrate(t);
  const bookmarks = await t.run((ctx) =>
    ctx.db.query("catalogueBookmarks").collect(),
  );
  expect(bookmarks).toHaveLength(1);
  expect(bookmarks[0].ownerId).toBe(otherId);
});
