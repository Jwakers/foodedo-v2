import { recipeSelectionKey } from "./lib/mealSelection";
import { invalidateEditedIngredientUses } from "../src/lib/domain/authored-ingredient-uses";
import { clientRecipeSteps } from "./lib/clientRecipeSteps";
import { stream } from "convex-helpers/server/stream";
import { withStepIngredientMappings } from "../src/lib/domain/step-ingredients";
import schema from "./schema";
import { internal } from "./_generated/api";
import {
  validateIngredientListingFilters,
  sharedRecipePage,
  listingFilterArgs,
  listingPaginationOptions,
  matchesRecipeListing,
  personalRecipeBrowseKeys,
} from "./lib/recipeListing";
import { syncShoppingListsForRecipe } from "./lib/shoppingListSync";
import { recipeServingScaling } from "../src/lib/domain/ingredient-scaling";
import { retireIntroductions } from "./lib/onboarding";
import { retiredIntroductionIds } from "../src/lib/domain/onboarding";
import {
  paginationOptsValidator,
  paginationResultValidator,
} from "convex/server";
import { ConvexError, v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { canReadSpace } from "./lib/spaces";
import { requireUserId } from "./lib/auth";
import {
  proteinCategoryValidator,
  recipeIngredientInputValidator,
  recipeContentFields,
  recipeViewValidator,
} from "./lib/recipeValidators";
import {
  RECIPE_LIMITS,
  getRecipeReviewIssues,
  prepareRecipeContent,
  type RecipeMetadataProvenance,
  type RecipeSource,
  RecipeValidationError,
} from "../src/lib/domain/recipes";
import {
  getSavedCatalogueRecipes,
  getOrCreateCatalogueRecipe,
} from "./lib/catalogueRecipes";
import { getCatalogueMeal } from "./lib/catalogue";
import { culinaryContentChanged } from "../src/lib/domain/catalogue-generation";

export const create = mutation({
  args: {
    recipe: v.object({
      ...recipeContentFields,
      ingredients: v.array(recipeIngredientInputValidator),
      proteinCategory: proteinCategoryValidator,
    }),
  },
  returns: v.id("recipes"),
  handler: async (ctx, { recipe }) => {
    const ownerId = await requireUserId(ctx);
    const content = prepareRecipeOrThrow(recipe);
    const savedAt = Date.now();

    return await ctx.db.insert("recipes", {
      ownerId,
      ...content,
      ...personalRecipeBrowseKeys(content),
      source: { type: "manual" },
      savedAt,
      updatedAt: savedAt,
    });
  },
});

export const saveCatalogueMeal = mutation({
  args: {
    catalogueMealId: v.string(),
    catalogueVersion: v.number(),
  },
  returns: v.union(
    v.object({
      status: v.literal("saved"),
      recipeId: v.id("recipes"),
      created: v.boolean(),
    }),
    v.object({ status: v.literal("catalogue_unsupported") }),
  ),
  handler: async (ctx, { catalogueMealId, catalogueVersion }) => {
    const ownerId = await requireUserId(ctx);
    if (
      (await getCatalogueMeal(ctx, catalogueMealId, catalogueVersion)) === null
    ) {
      return { status: "catalogue_unsupported" } as const;
    }

    const savedRecipe = await getOrCreateCatalogueRecipe(ctx, {
      ownerId,
      catalogueMealId,
      catalogueVersion,
      saveToLibrary: true,
    });
    await retireIntroductions(ctx, ownerId, ["recipes"]);
    return { status: "saved", ...savedRecipe } as const;
  },
});

/** Explicit desired state lets queued optimistic taps safely reverse a save. */
export const setCatalogueMealSaved = mutation({
  args: {
    catalogueMealId: v.string(),
    catalogueVersion: v.number(),
    saved: v.boolean(),
    // Older web tabs and native releases must not consume feedback they cannot show.
    supportsSaveConfirmation: v.optional(v.boolean()),
  },
  returns: v.object({ showSavedConfirmation: v.boolean() }),
  handler: async (
    ctx,
    { catalogueMealId, catalogueVersion, saved, supportsSaveConfirmation },
  ) => {
    const ownerId = await requireUserId(ctx);
    let showSavedConfirmation = false;
    if (saved) {
      if (
        (await getCatalogueMeal(ctx, catalogueMealId, catalogueVersion)) ===
        null
      )
        throw new ConvexError("This recipe can’t be saved right now.");
      await getOrCreateCatalogueRecipe(ctx, {
        ownerId,
        catalogueMealId,
        catalogueVersion,
        saveToLibrary: true,
      });
      if (supportsSaveConfirmation) {
        const user = await ctx.db.get(ownerId);
        showSavedConfirmation = !retiredIntroductionIds(
          user?.onboarding,
        ).includes("recipe-save-confirmation");
      }
      await retireIntroductions(ctx, ownerId, [
        "recipes",
        ...(supportsSaveConfirmation
          ? ["recipe-save-confirmation" as const]
          : []),
      ]);
    } else {
      const recipes = await ctx.db
        .query("recipes")
        .withIndex("by_owner_and_catalogue_meal_and_saved_at", (q) =>
          q
            .eq("ownerId", ownerId)
            .eq("source.catalogueMealId", catalogueMealId)
            .gt("savedAt", 0),
        )
        .collect();
      for (const recipe of recipes)
        await removeRecipeFromLibrary(ctx, ownerId, recipe);
    }
    return { showSavedConfirmation };
  },
});

export const getMine = query({
  args: { recipeId: v.id("recipes") },
  returns: v.union(recipeViewValidator, v.null()),
  handler: async (ctx, { recipeId }) => {
    const recipe = await ctx.db.get(recipeId);

    if (recipe === null || !(await canReadSpace(ctx, recipe.ownerId)))
      return null;
    return await toRecipeView(ctx, recipe);
  },
});

export const removeMineFromLibrary = mutation({
  args: { recipeId: v.id("recipes") },
  returns: v.union(
    v.object({ status: v.literal("removed") }),
    v.object({ status: v.literal("not_found") }),
  ),
  handler: async (ctx, { recipeId }) => {
    const ownerId = await requireUserId(ctx);
    const recipe = await ctx.db.get(recipeId);
    if (
      recipe === null ||
      recipe.ownerId !== ownerId ||
      recipe.savedAt === undefined
    ) {
      return { status: "not_found" } as const;
    }

    await removeRecipeFromLibrary(ctx, ownerId, recipe);
    return { status: "removed" } as const;
  },
});

async function removeRecipeFromLibrary(
  ctx: MutationCtx,
  ownerId: Doc<"users">["_id"],
  recipe: Doc<"recipes">,
) {
  // Un-saving also proves this was a favourite, including records created
  // before onboarding flags existed. Do not reintroduce the hint afterward.
  if (recipe.source.type === "catalogue") {
    await retireIntroductions(ctx, ownerId, ["recipes"]);
  }

  // Library membership is independent of pinned plan/list snapshots. Retaining the
  // private row avoids a scan of every historical list when freeing a library slot.
  await ctx.db.patch(recipe._id, { savedAt: undefined, updatedAt: Date.now() });
}

export const repairImport = mutation({
  args: {
    recipeId: v.id("recipes"),
    servings: v.optional(v.number()),
    prepMinutes: v.optional(v.number()),
    cookMinutes: v.optional(v.number()),
  },
  returns: v.union(recipeViewValidator, v.null()),
  handler: async (ctx, args) => {
    const ownerId = await requireUserId(ctx);
    const recipe = await ctx.db.get(args.recipeId);
    if (
      recipe === null ||
      recipe.ownerId !== ownerId ||
      recipe.source.type !== "import"
    ) {
      return null;
    }

    const content = prepareRecipeOrThrow({
      ...recipe,
      ...(args.servings === undefined ? {} : { servings: args.servings }),
      ...(args.prepMinutes === undefined
        ? {}
        : { prepMinutes: args.prepMinutes }),
      ...(args.cookMinutes === undefined
        ? {}
        : { cookMinutes: args.cookMinutes }),
    });
    const now = Date.now();
    const source = removeEditedMetadataProvenance(recipe.source, [
      ...(args.servings === undefined ? [] : ["servings" as const]),
      ...(args.prepMinutes === undefined ? [] : ["prepMinutes" as const]),
      ...(args.cookMinutes === undefined ? [] : ["cookMinutes" as const]),
    ]);
    await ctx.db.patch(recipe._id, {
      ...content,
      ...personalRecipeBrowseKeys(content),
      source,
      contentEditedAt: now,
      updatedAt: now,
    });
    await syncShoppingListsForRecipe(ctx, ownerId, recipe._id);
    const updated = await ctx.db.get(recipe._id);
    return updated === null ? null : await toRecipeView(ctx, updated);
  },
});

export const updateImported = mutation({
  args: {
    recipeId: v.id("recipes"),
    recipe: v.object({
      ...recipeContentFields,
      ingredients: v.array(recipeIngredientInputValidator),
      proteinCategory: proteinCategoryValidator,
    }),
  },
  returns: v.union(recipeViewValidator, v.null()),
  handler: async (ctx, { recipeId, recipe: input }) => {
    const ownerId = await requireUserId(ctx);
    const recipe = await ctx.db.get(recipeId);
    if (
      recipe === null ||
      recipe.ownerId !== ownerId ||
      recipe.source.type !== "import"
    ) {
      return null;
    }
    const content = prepareRecipeOrThrow(
      invalidateEditedIngredientUses(recipe, input),
    );
    // The editor does not expose inferred cuisines. Retain them for cosmetic
    // edits, but invalidate them when the dish's cooking content changes.
    const cuisines =
      content.cuisines ??
      (culinaryContentChanged(prepareRecipeContent(recipe), content)
        ? undefined
        : recipe.cuisines);
    const now = Date.now();
    const source = clearNormalizationWarnings(
      removeEditedMetadataProvenance(recipe.source, [
        ...(recipe.servings === content.servings ? [] : ["servings" as const]),
        ...(recipe.minimumServings === content.minimumServings
          ? []
          : ["minimumServings" as const]),
        ...(recipe.prepMinutes === content.prepMinutes
          ? []
          : ["prepMinutes" as const]),
        ...(recipe.cookMinutes === content.cookMinutes
          ? []
          : ["cookMinutes" as const]),
      ]),
    );
    await ctx.db.patch(recipeId, {
      description: undefined,
      servings: undefined,
      minimumServings: undefined,
      prepMinutes: undefined,
      cookMinutes: undefined,
      costBand: undefined,
      preheat: undefined,
      notes: undefined,
      servingScaling: undefined,
      ...content,
      cuisines,
      ...personalRecipeBrowseKeys(content),
      source,
      contentEditedAt: now,
      updatedAt: now,
    });
    await syncShoppingListsForRecipe(ctx, ownerId, recipeId);
    const updated = await ctx.db.get(recipeId);
    return updated === null ? null : await toRecipeView(ctx, updated);
  },
});

export const listSavedCatalogueMeals = query({
  args: {},
  returns: v.array(
    v.object({
      catalogueMealId: v.string(),
      recipeId: v.id("recipes"),
    }),
  ),
  handler: async (ctx) => {
    const ownerId = await requireUserId(ctx);
    const recipes = await getSavedCatalogueRecipes(ctx, ownerId);

    const seen = new Set<string>();
    return recipes.flatMap((recipe) => {
      if (recipe.source.type !== "catalogue") return [];
      if (seen.has(recipe.source.catalogueMealId)) return [];
      seen.add(recipe.source.catalogueMealId);
      return [
        {
          catalogueMealId: recipe.source.catalogueMealId,
          recipeId: recipe._id,
        },
      ];
    });
  },
});

export const listMine = query({
  args: {
    paginationOpts: paginationOptsValidator,
    excludeCatalogue: v.optional(v.boolean()),
    importsOnly: v.optional(v.boolean()),
    ...listingFilterArgs,
  },
  returns: paginationResultValidator(recipeViewValidator),
  handler: async (ctx, args) => {
    validateIngredientListingFilters(args);
    const ownerId = await requireUserId(ctx);
    const reader = stream(ctx.db, schema).query("recipes");
    const recipes = (
      args.sort === "quickest"
        ? reader.withIndex("by_owner_and_duration", (q) =>
            q.eq("ownerId", ownerId),
          )
        : args.sort === "lowest-cost"
          ? reader.withIndex("by_owner_and_cost", (q) =>
              q.eq("ownerId", ownerId),
            )
          : args.importsOnly
            ? reader.withIndex("by_owner_and_source_and_saved_at", (q) =>
                q
                  .eq("ownerId", ownerId)
                  .eq("source.type", "import")
                  .gt("savedAt", 0),
              )
            : reader.withIndex("by_owner_and_saved_at", (q) =>
                q.eq("ownerId", ownerId).gt("savedAt", 0),
              )
    )
      .order("desc")
      .filterWith(
        async (recipe) =>
          recipe.savedAt !== undefined &&
          recipe.savedAt > 0 &&
          (!args.excludeCatalogue || recipe.source.type !== "catalogue") &&
          (!args.importsOnly || recipe.source.type === "import") &&
          matchesRecipeListing(recipe, args, recipeSelectionKey(recipe)),
      );
    let result;
    if (args.sharedIngredientKeys !== undefined) {
      const all = await recipes.take(RECIPE_LIMITS.catalogueMeals + 1);
      if (all.length > RECIPE_LIMITS.catalogueMeals)
        throw new Error(
          "Recipe matches exceed the supported complete-ranking limit.",
        );
      result = await sharedRecipePage(
        all,
        args.sharedIngredientKeys,
        args.paginationOpts,
      );
    } else {
      result = await recipes.paginate(
        listingPaginationOptions(args.paginationOpts),
      );
    }
    return {
      ...result,
      page: await Promise.all(
        result.page.map((recipe) => toRecipeView(ctx, recipe)),
      ),
    };
  },
});

export const backfillBrowseKeys = internalMutation({
  args: { paginationOpts: paginationOptsValidator },
  returns: v.object({ isDone: v.boolean(), continueCursor: v.string() }),
  handler: async (ctx, { paginationOpts }) => {
    const result = await ctx.db.query("recipes").paginate(paginationOpts);
    for (const recipe of result.page)
      await ctx.db.patch(recipe._id, personalRecipeBrowseKeys(recipe));
    if (!result.isDone)
      await ctx.scheduler.runAfter(0, internal.recipes.backfillBrowseKeys, {
        paginationOpts: { numItems: 100, cursor: result.continueCursor },
      });
    return { isDone: result.isDone, continueCursor: result.continueCursor };
  },
});

/** Optional enrichment only: preserve ownership, authored content and timestamps. */
export const backfillIngredientMappings = internalMutation({
  args: { paginationOpts: paginationOptsValidator },
  returns: v.object({
    isDone: v.boolean(),
    continueCursor: v.string(),
    updated: v.number(),
  }),
  handler: async (ctx, { paginationOpts }) => {
    const result = await ctx.db.query("recipes").paginate({
      ...paginationOpts,
      numItems: Math.min(25, paginationOpts.numItems),
    });
    let updated = 0;
    for (const recipe of result.page) {
      const enriched = withStepIngredientMappings(recipe);
      if (enriched !== recipe) {
        await ctx.db.patch(recipe._id, { steps: enriched.steps });
        if (recipeServingScaling(recipe) !== recipeServingScaling(enriched)) {
          await syncShoppingListsForRecipe(ctx, recipe.ownerId, recipe._id);
        }
        updated++;
      }
    }
    if (!result.isDone)
      await ctx.scheduler.runAfter(
        0,
        internal.recipes.backfillIngredientMappings,
        {
          paginationOpts: { numItems: 25, cursor: result.continueCursor },
        },
      );
    return {
      isDone: result.isDone,
      continueCursor: result.continueCursor,
      updated,
    };
  },
});

function prepareRecipeOrThrow(
  recipe: Parameters<typeof prepareRecipeContent>[0],
) {
  try {
    return prepareRecipeContent(recipe);
  } catch (error) {
    if (error instanceof RecipeValidationError) {
      throw new ConvexError({
        code: "INVALID_RECIPE",
        message: error.message,
      });
    }
    throw error;
  }
}

async function toRecipeView(ctx: QueryCtx, recipe: Doc<"recipes">) {
  const enriched = withStepIngredientMappings(recipe);
  const imageSrc =
    recipe.imageStorageId === undefined
      ? undefined
      : ((await ctx.storage.getUrl(recipe.imageStorageId)) ?? undefined);
  const view = {
    planningKey: recipeSelectionKey(recipe),
    householdSnapshot:
      ctx.db.normalizeId("households", recipe.ownerId) !== null,
    _id: recipe._id,
    _creationTime: recipe._creationTime,
    title: recipe.title,
    ...(recipe.description === undefined
      ? {}
      : { description: recipe.description }),
    ingredients: recipe.ingredients,
    steps: clientRecipeSteps(enriched.steps),
    ...(recipe.servings === undefined ? {} : { servings: recipe.servings }),
    ...(recipe.minimumServings === undefined
      ? {}
      : { minimumServings: recipe.minimumServings }),
    ...(recipe.prepMinutes === undefined
      ? {}
      : { prepMinutes: recipe.prepMinutes }),
    ...(recipe.cookMinutes === undefined
      ? {}
      : { cookMinutes: recipe.cookMinutes }),
    proteinCategory: recipe.proteinCategory ?? "meat-free",
    ...(recipe.costBand === undefined ? {} : { costBand: recipe.costBand }),
    ...(recipe.preheat === undefined ? {} : { preheat: recipe.preheat }),
    ...(recipe.notes === undefined ? {} : { notes: recipe.notes }),
    servingScaling: recipeServingScaling(enriched),
    ...(imageSrc === undefined ? {} : { imageSrc }),
    source: recipe.source,
    ...(recipe.savedAt === undefined ? {} : { savedAt: recipe.savedAt }),
    ...(recipe.contentEditedAt === undefined
      ? {}
      : { contentEditedAt: recipe.contentEditedAt }),
    updatedAt: recipe.updatedAt,
  };
  return {
    ...view,
    reviewIssues: getRecipeReviewIssues(view),
  };
}

function removeEditedMetadataProvenance(
  source: RecipeSource,
  fields: Array<keyof RecipeMetadataProvenance>,
): RecipeSource {
  if (
    source.type !== "import" ||
    source.metadataProvenance === undefined ||
    fields.length === 0
  ) {
    return source;
  }
  const metadataProvenance = { ...source.metadataProvenance };
  for (const field of fields) delete metadataProvenance[field];
  const base = { ...source };
  delete base.metadataProvenance;
  return Object.keys(metadataProvenance).length > 0
    ? { ...base, metadataProvenance }
    : base;
}

function clearNormalizationWarnings(source: RecipeSource): RecipeSource {
  if (source.type !== "import" || source.normalizationWarnings === undefined) {
    return source;
  }
  const next = { ...source };
  delete next.normalizationWarnings;
  return next;
}
