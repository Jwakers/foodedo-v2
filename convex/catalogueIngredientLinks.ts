import { v } from "convex/values";
import schema from "./schema";
import { internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { authoredIngredientUseValidator } from "./lib/recipeValidators";
import { recipeFingerprint } from "../src/lib/domain/catalogue-generation";
import { enrichStepIngredients } from "../src/lib/domain/step-ingredients";

const reviewedLinkFields = {
  sourceFingerprint: v.string(),
  authoringVersion: v.string(),
  authoringModel: v.string(),
  steps: v.array(
    v.object({
      id: v.string(),
      ingredientUses: v.array(authoredIngredientUseValidator),
    }),
  ),
};

/** Atomic promotion uses stable catalogue identities, never development IDs. */
export const promote = internalMutation({
  args: {
    recipes: v.array(
      v.object({
        catalogueMealId: v.string(),
        version: v.number(),
        ...reviewedLinkFields,
      }),
    ),
  },
  returns: v.object({ recipes: v.number(), references: v.number() }),
  handler: async (
    ctx,
    { recipes },
  ): Promise<{ recipes: number; references: number }> => {
    if (!recipes.length || recipes.length > 25)
      throw new Error(
        "Promote between one and 25 reviewed catalogue revisions at a time.",
      );
    const identities = new Set<string>();
    let references = 0;
    for (const { catalogueMealId, version, ...reviewed } of recipes) {
      const identity = JSON.stringify([catalogueMealId, version]);
      if (identities.has(identity))
        throw new Error("Duplicate catalogue revision in promotion.");
      identities.add(identity);
      const meal = await ctx.db
        .query("catalogueMeals")
        .withIndex("by_meal_id_and_version", (q) =>
          q.eq("catalogueMealId", catalogueMealId).eq("version", version),
        )
        .unique();
      if (!meal || meal.status !== "published")
        throw new Error(
          "Reviewed revision is no longer the published catalogue recipe.",
        );
      const result: { references: number } = await ctx.runMutation(
        internal.catalogueIngredientLinks.apply,
        {
          mealId: meal._id,
          ...reviewed,
        },
      );
      references += result.references;
    }
    return { recipes: recipes.length, references };
  },
});

/** Queue long authoring without keeping a CLI HTTP request open. */
export const enqueue = internalMutation({
  args: { mealId: v.id("catalogueMeals") },
  returns: v.id("_scheduled_functions"),
  handler: async (ctx, args): Promise<Id<"_scheduled_functions">> => {
    if (!process.env.CONVEX_CLOUD_URL?.startsWith("https://bold-walrus-818."))
      throw new Error(
        "AI ingredient-link backfills are restricted to Foodedo V2 development.",
      );
    return await ctx.scheduler.runAfter(
      0,
      internal.catalogueIngredientLinkActions.run,
      args,
    );
  },
});

export const payload = internalQuery({
  args: { mealId: v.id("catalogueMeals") },
  returns: v.union(
    v.null(),
    v.object({
      meal: schema.doc("catalogueMeals"),
      fingerprint: v.string(),
      alreadyAccepted: v.boolean(),
      references: v.number(),
    }),
  ),
  handler: async (ctx, { mealId }) => {
    const meal = await ctx.db.get(mealId);
    if (!meal || meal.status === "staging") return null;
    const fingerprint = await recipeFingerprint(meal);
    const previous = await ctx.db
      .query("catalogueIngredientMappings")
      .withIndex("by_meal", (q) => q.eq("mealId", mealId))
      .unique();
    return {
      meal,
      fingerprint,
      alreadyAccepted: previous?.authoredSourceFingerprint === fingerprint,
      references:
        previous?.steps.reduce(
          (n, step) => n + step.ingredientMapping.references.length,
          0,
        ) ?? 0,
    };
  },
});

/** Also serves as the later promotion boundary: exact source fingerprint or fail. */
export const apply = internalMutation({
  args: {
    mealId: v.id("catalogueMeals"),
    ...reviewedLinkFields,
  },
  returns: v.object({ references: v.number() }),
  handler: async (ctx, args) => {
    const meal = await ctx.db.get(args.mealId);
    if (
      !meal ||
      meal.status === "staging" ||
      (await recipeFingerprint(meal)) !== args.sourceFingerprint
    )
      throw new Error(
        "Catalogue revision changed; review links against the current source before applying.",
      );
    const uses = new Map(
      args.steps.map((step) => [step.id, step.ingredientUses]),
    );
    if (
      args.steps.length !== meal.steps.length ||
      uses.size !== meal.steps.length ||
      meal.steps.some((step) => !uses.has(step.id))
    )
      throw new Error(
        "Ingredient links must cover exactly the original step IDs.",
      );
    const linked = enrichStepIngredients({
      ...meal,
      steps: meal.steps.map((step) => ({
        ...step,
        ingredientUses: uses.get(step.id)!,
      })),
    });
    const steps = linked.steps.map((step) => ({
      id: step.id,
      ingredientUses: step.ingredientUses!,
      ingredientMapping: step.ingredientMapping!,
    }));
    const previous = await ctx.db
      .query("catalogueIngredientMappings")
      .withIndex("by_meal", (q) => q.eq("mealId", meal._id))
      .unique();
    if (previous?.authoredSourceFingerprint === args.sourceFingerprint) {
      const signature = (items: typeof steps | typeof previous.steps) =>
        JSON.stringify(
          [...items]
            .sort((a, b) => a.id.localeCompare(b.id))
            .map((step) => [
              step.id,
              step.ingredientUses?.map((use) => [
                use.ingredientId,
                use.quote,
                use.occurrence,
                use.usage,
                use.optional,
              ]),
            ]),
        );
      if (signature(previous.steps) !== signature(steps))
        throw new Error(
          "Existing reviewed links differ; review the conflict before replacing them.",
        );
      return {
        references: steps.reduce(
          (n, step) => n + step.ingredientMapping.references.length,
          0,
        ),
      };
    }
    const fields = {
      mealId: meal._id,
      authoredSourceFingerprint: args.sourceFingerprint,
      authoringVersion: args.authoringVersion,
      authoringModel: args.authoringModel,
      reviewedAt: Date.now(),
      steps,
    };
    if (previous) await ctx.db.patch(previous._id, fields);
    else await ctx.db.insert("catalogueIngredientMappings", fields);
    return {
      references: steps.reduce(
        (count, step) => count + step.ingredientMapping.references.length,
        0,
      ),
    };
  },
});
