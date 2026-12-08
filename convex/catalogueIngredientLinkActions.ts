"use node";
import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { AuthoredIngredientUseError } from "../src/lib/domain/authored-ingredient-uses";
import {
  gatewayGenerationClient,
  type ModelEvent,
} from "./lib/catalogueGeneration/models";
import { generationConfig } from "./lib/catalogueGeneration/config";
import {
  authorIngredientLinks,
  INGREDIENT_LINK_AUTHORING_VERSION,
} from "./lib/catalogueGeneration/ingredientLinks";

export const run = internalAction({
  args: { mealId: v.id("catalogueMeals") },
  returns: v.object({
    status: v.union(
      v.literal("accepted"),
      v.literal("unchanged"),
      v.literal("failed"),
    ),
    references: v.number(),
    fingerprint: v.string(),
    calls: v.number(),
    costUsd: v.union(v.number(), v.null()),
    outcomes: v.array(
      v.object({
        role: v.string(),
        outcome: v.string(),
        durationMs: v.number(),
      }),
    ),
  }),
  handler: async (
    ctx,
    { mealId },
  ): Promise<{
    status: "accepted" | "unchanged" | "failed";
    references: number;
    fingerprint: string;
    calls: number;
    costUsd: number | null;
    outcomes: { role: string; outcome: string; durationMs: number }[];
  }> => {
    // Backfill AI runs only in the explicitly selected V2 development deployment.
    if (!process.env.CONVEX_CLOUD_URL?.startsWith("https://bold-walrus-818."))
      throw new Error(
        "AI ingredient-link backfills are restricted to Foodedo V2 development. Promote reviewed metadata to production instead.",
      );
    const payload: {
      meal: Doc<"catalogueMeals">;
      fingerprint: string;
      alreadyAccepted: boolean;
      references: number;
    } | null = await ctx.runQuery(internal.catalogueIngredientLinks.payload, {
      mealId,
    });
    if (!payload) throw new Error("Catalogue revision unavailable.");
    if (payload.alreadyAccepted)
      return {
        status: "unchanged" as const,
        references: payload.references,
        fingerprint: payload.fingerprint,
        calls: 0,
        costUsd: 0,
        outcomes: [],
      };
    const usage: ModelEvent[] = [];
    const client = gatewayGenerationClient(
      { ...generationConfig, maxTextCalls: 4 },
      Date.now() + 540_000,
      async (event) => {
        usage.push(event);
        console.info(
          "ingredient_link_call",
          JSON.stringify({ mealId, ...event }),
        );
      },
    );
    let references = 0;
    let status: "accepted" | "failed" = "failed";
    try {
      const linked = await authorIngredientLinks(client, payload.meal);
      const result: { references: number } = await ctx.runMutation(
        internal.catalogueIngredientLinks.apply,
        {
          mealId,
          sourceFingerprint: payload.fingerprint,
          authoringVersion: INGREDIENT_LINK_AUTHORING_VERSION,
          authoringModel: generationConfig.textModel,
          steps: linked.steps.map((step) => ({
            id: step.id,
            ingredientUses: step.ingredientUses!,
          })),
        },
      );
      references = result.references;
      status = "accepted";
    } catch (error) {
      // Return safe telemetry even on timeout or validation failure. No partial links are saved.
      const message = error instanceof Error ? error.message : "";
      console.info(
        "ingredient_link_failure",
        JSON.stringify({
          mealId,
          reason:
            error instanceof AuthoredIngredientUseError ||
            message.startsWith("Ingredient links failed independent review:")
              ? message.slice(0, 1000)
              : "Model, structural validation or persistence failed; inspect call outcomes.",
        }),
      );
    }
    console.info(
      "ingredient_link_result",
      JSON.stringify({ mealId, status, references, calls: usage.length }),
    );
    return {
      status,
      references,
      fingerprint: payload.fingerprint,
      calls: usage.length,
      outcomes: usage.map(({ role, outcome, durationMs }) => ({
        role,
        outcome,
        durationMs,
      })),
      costUsd: usage.every((event) => event.costUsd !== undefined)
        ? usage.reduce((sum, event) => sum + event.costUsd!, 0)
        : null,
    };
  },
});
