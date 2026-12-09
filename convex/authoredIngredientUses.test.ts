import { convexTest } from "../tests/convex-test";
import { expect, test } from "vitest";
import { authoredIngredientRecipe } from "../tests/fixtures/authored-ingredient-recipe";
import { prepareRecipeContent } from "../src/lib/domain/recipes";
import { api, internal } from "./_generated/api";
import { recipeFingerprint } from "../src/lib/domain/catalogue-generation";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

test("reviewed backfill metadata overrides legacy mappings without changing immutable recipes", async () => {
  const t = convexTest(schema, modules);
  const legacy = prepareRecipeContent({
    ...authoredIngredientRecipe,
    steps: authoredIngredientRecipe.steps.map((step) => {
      const result = { ...step };
      delete result.ingredientUses;
      return result;
    }),
  });
  const mealId = await t.run(async (ctx) => {
    const imageStorageId = await ctx.storage.store(
      new Blob(["image"], { type: "image/webp" }),
    );
    return ctx.db.insert("catalogueMeals", {
      ...legacy,
      catalogueMealId: "backfill-source",
      version: 1,
      status: "published",
      slug: "backfill-source",
      position: 0,
      imageStorageId,
      createdAt: 1,
      publishedAt: 2,
    });
  });
  const ownerId = await t.run((ctx) =>
    ctx.db.insert("users", {
      authSubject: "existing-plan-owner",
      name: null,
      email: null,
      createdAt: 1,
      updatedAt: 1,
    }),
  );
  await t
    .withIdentity({ subject: "existing-plan-owner" })
    .mutation(api.recipes.saveCatalogueMeal, {
      catalogueMealId: "backfill-source",
      catalogueVersion: 1,
    });
  await t.run(async (ctx) => {
    const snapshot = (await ctx.db.query("recipes").collect())[0];
    const mealPlanId = await ctx.db.insert("mealPlans", {
      ownerId,
      startDate: "2026-12-08",
      endDate: "2026-12-14",
      status: "active",
      servings: 2,
      createdAt: 1,
      updatedAt: 1,
    });
    await ctx.db.insert("mealSlots", {
      mealPlanId,
      ownerId,
      date: "2026-12-08",
      recipeId: snapshot._id,
      status: "planned",
      servingsOverride: 3,
      createdAt: 1,
      updatedAt: 1,
    });
  });
  const personalBefore = await t.run(async (ctx) => ({
    recipes: await ctx.db.query("recipes").collect(),
    plans: await ctx.db.query("mealPlans").collect(),
    slots: await ctx.db.query("mealSlots").collect(),
  }));
  const before = await t.run((ctx) => ctx.db.get(mealId));
  const args = {
    mealId,
    sourceFingerprint: await recipeFingerprint(legacy),
    authoringVersion: "authored-links-v1",
    authoringModel: "test-model",
    steps: authoredIngredientRecipe.steps.map((step) => ({
      id: step.id,
      ingredientUses: step.ingredientUses!,
    })),
  };
  await expect(
    t.mutation(internal.catalogueIngredientLinks.apply, {
      ...args,
      sourceFingerprint: "stale",
    }),
  ).rejects.toThrow("revision changed");
  expect(
    await t.mutation(internal.catalogueIngredientLinks.promote, {
      recipes: [
        {
          catalogueMealId: "backfill-source",
          version: 1,
          sourceFingerprint: args.sourceFingerprint,
          authoringVersion: args.authoringVersion,
          authoringModel: args.authoringModel,
          steps: args.steps,
        },
      ],
    }),
  ).toEqual({ recipes: 1, references: 8 });
  expect(
    await t.run(async (ctx) => ({
      recipes: await ctx.db.query("recipes").collect(),
      plans: await ctx.db.query("mealPlans").collect(),
      slots: await ctx.db.query("mealSlots").collect(),
    })),
  ).toEqual(personalBefore);
  expect(await t.run((ctx) => ctx.db.get(mealId))).toEqual(before);
  const view = await t.query(api.catalogue.getMeal, {
    catalogueMealId: "backfill-source",
    catalogueVersion: 1,
  });
  expect(view?.steps[0].ingredientMapping).toMatchObject({
    origin: "deterministic",
    references: [{ ingredientIds: ["pickle-sugar"] }],
  });
  await t.mutation(internal.catalogue.backfillIngredientMappings, {
    paginationOpts: { cursor: null, numItems: 25 },
  });
  const stored = await t.run((ctx) =>
    ctx.db.query("catalogueIngredientMappings").collect(),
  );
  expect(stored).toHaveLength(1);
  expect(stored[0].authoredSourceFingerprint).toBe(args.sourceFingerprint);
  expect(
    (await t.query(internal.catalogueIngredientLinks.payload, { mealId }))
      ?.alreadyAccepted,
  ).toBe(true);
});

test("catalogue reads and account snapshots preserve the authored component links", async () => {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    await ctx.db.insert("users", {
      authSubject: "author-owner",
      name: null,
      email: null,
      createdAt: 1,
      updatedAt: 1,
    });
    const imageStorageId = await ctx.storage.store(
      new Blob(["image"], { type: "image/webp" }),
    );
    await ctx.db.insert("catalogueMeals", {
      ...prepareRecipeContent(authoredIngredientRecipe),
      catalogueMealId: "authored-meatballs",
      version: 1,
      status: "published",
      slug: "authored-meatballs",
      position: 0,
      imageStorageId,
      createdAt: 1,
      publishedAt: 2,
    });
  });
  const args = { catalogueMealId: "authored-meatballs", catalogueVersion: 1 };
  const publicMeal = await t.query(api.catalogue.getMeal, args);
  expect(publicMeal?.steps[0]).toMatchObject({
    ingredientUses: [{ ingredientId: "pickle-sugar" }],
    ingredientMapping: {
      origin: "deterministic",
      references: [{ ingredientIds: ["pickle-sugar"] }],
    },
  });
  await expect(
    t.mutation(api.recipes.saveCatalogueMeal, args),
  ).rejects.toThrow();
  const owner = t.withIdentity({ subject: "author-owner" });
  await owner.mutation(api.recipes.saveCatalogueMeal, args);
  const saved = await t.run((ctx) => ctx.db.query("recipes").collect());
  expect(saved).toHaveLength(1);
  expect(saved[0].steps.map((step) => step.ingredientUses)).toEqual(
    publicMeal?.steps.map((step) => step.ingredientUses),
  );
  expect(
    saved[0].steps[2].ingredientMapping?.references[0].ingredientIds,
  ).toEqual(["dressing-fish-sauce"]);
  expect(saved[0].steps[0].ingredientMapping?.origin).toBe("authored");
  const savedView = await owner.query(api.recipes.getMine, {
    recipeId: saved[0]._id,
  });
  expect(savedView?.steps[0].ingredientMapping?.origin).toBe("deterministic");
  expect(savedView?.steps[0].ingredientMapping?.references).toEqual(
    saved[0].steps[0].ingredientMapping?.references,
  );
});

test("promotion is atomic, idempotent and refuses stale or conflicting reviewed data", async () => {
  const t = convexTest(schema, modules);
  const content = prepareRecipeContent({
    ...authoredIngredientRecipe,
    steps: authoredIngredientRecipe.steps.map((step) => {
      const legacy = { ...step };
      delete legacy.ingredientUses;
      return legacy;
    }),
  });
  await t.run(async (ctx) => {
    for (const id of ["one", "two"])
      await ctx.db.insert("catalogueMeals", {
        ...content,
        catalogueMealId: id,
        version: 1,
        status: "published",
        slug: id,
        position: id === "one" ? 0 : 1,
        createdAt: 1,
      });
  });
  const fingerprint = await recipeFingerprint(content);
  const recipes = ["one", "two"].map((catalogueMealId) => ({
    catalogueMealId,
    version: 1,
    sourceFingerprint: fingerprint,
    authoringVersion: "test",
    authoringModel: "test",
    steps: authoredIngredientRecipe.steps.map((step) => ({
      id: step.id,
      ingredientUses: step.ingredientUses!,
    })),
  }));
  await expect(
    t.mutation(internal.catalogueIngredientLinks.promote, {
      recipes: [recipes[0], { ...recipes[1], sourceFingerprint: "stale" }],
    }),
  ).rejects.toThrow("revision changed");
  expect(
    await t.run((ctx) => ctx.db.query("catalogueIngredientMappings").collect()),
  ).toEqual([]);
  expect(
    await t.mutation(internal.catalogueIngredientLinks.promote, { recipes }),
  ).toEqual({ recipes: 2, references: 16 });
  const accepted = await t.run((ctx) =>
    ctx.db.query("catalogueIngredientMappings").collect(),
  );
  await t.mutation(internal.catalogueIngredientLinks.promote, { recipes });
  expect(
    await t.run((ctx) => ctx.db.query("catalogueIngredientMappings").collect()),
  ).toEqual(accepted);
  const changed = structuredClone(recipes[0]);
  changed.steps[0].ingredientUses[0].ingredientId = "meatball-sugar";
  await expect(
    t.mutation(internal.catalogueIngredientLinks.promote, {
      recipes: [changed],
    }),
  ).rejects.toThrow("Existing reviewed links differ");
  await t.run(async (ctx) => {
    const row = await ctx.db
      .query("catalogueMeals")
      .withIndex("by_meal_id_and_version", (q) =>
        q.eq("catalogueMealId", "one").eq("version", 1),
      )
      .unique();
    await ctx.db.patch(row!._id, { status: "retired" });
  });
  await expect(
    t.mutation(internal.catalogueIngredientLinks.promote, {
      recipes: [recipes[0]],
    }),
  ).rejects.toThrow("no longer the published");
});
