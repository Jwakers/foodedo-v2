// @vitest-environment node
import { afterEach, expect, test, vi } from "vitest";
import { z } from "zod";
import { NoObjectGeneratedError } from "ai";
const provider = vi.hoisted(() => ({
  generateText: vi.fn(),
  generateImage: vi.fn(),
}));
vi.mock("ai", async (original) => ({
  ...(await original<typeof import("ai")>()),
  generateText: provider.generateText,
  generateImage: provider.generateImage,
}));
import {
  gatewayGenerationClient,
  authoredSchema,
  repairSchema,
  revisionSchema,
  revisionRepairSchema,
  type ModelEvent,
} from "./models";
import { generationConfig } from "./config";
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  provider.generateText.mockReset();
  provider.generateImage.mockReset();
});
const valid = {
  output: { dish: "pie" },
  response: { modelId: generationConfig.textModel },
  usage: { inputTokens: 10, outputTokens: 20 },
  providerMetadata: { gateway: { cost: "0.012" } },
};
test("selection uses lower reasoning while writing and culinary review retain medium", async () => {
  provider.generateText.mockResolvedValue(valid);
  const events: ModelEvent[] = [];
  const phases: string[] = [];
  const client = gatewayGenerationClient(
    generationConfig,
    Date.now() + 300000,
    async (event) => {
      events.push(event);
    },
    async (phase) => {
      phases.push(phase);
    },
  );
  for (const role of ["selection", "authoring", "culinary_review"])
    await client.text(role, z.object({ dish: z.string() }), "policy", {});
  expect(
    provider.generateText.mock.calls.map(
      ([args]) => args.providerOptions.openai.reasoningEffort,
    ),
  ).toEqual(["low", "medium", "medium"]);
  expect(
    provider.generateText.mock.calls.every(([args]) => args.maxRetries === 0),
  ).toBe(true);
  expect(phases).toEqual(["selection", "authoring", "culinary_review"]);
  expect(events.every((event) => event.costUsd === 0.012)).toBe(true);
});
test("invalid structured output is logged as failed without losing known usage", async () => {
  provider.generateText.mockResolvedValue({ ...valid, output: { dish: 4 } });
  const events: ModelEvent[] = [];
  const client = gatewayGenerationClient(
    generationConfig,
    Date.now() + 300000,
    async (event) => {
      events.push(event);
    },
  );
  await expect(
    client.text("authoring", z.object({ dish: z.string() }), "policy", {}),
  ).rejects.toThrow();
  expect(events[0]).toMatchObject({
    outcome: "failed",
    costUsd: 0.012,
    inputTokens: 10,
  });
});

test("Nano Banana Pro uses native image-only generation at 2K and records usage", async () => {
  provider.generateText.mockResolvedValue({
    ...valid,
    response: { modelId: "gemini-3-pro-image" },
    files: [{ uint8Array: new Uint8Array([1, 2, 3]), mediaType: "image/png" }],
  });
  const events: ModelEvent[] = [];
  const client = gatewayGenerationClient(
    generationConfig,
    Date.now() + 300000,
    async (event) => {
      events.push(event);
    },
  );
  await client.image("A real meal photograph");
  expect(provider.generateText).toHaveBeenCalledWith(
    expect.objectContaining({
      model: "google/gemini-3-pro-image",
      providerOptions: {
        google: {
          responseModalities: ["IMAGE"],
          imageConfig: { aspectRatio: "16:9", imageSize: "2K" },
        },
      },
      maxRetries: 0,
    }),
  );
  expect(provider.generateImage).not.toHaveBeenCalled();
  expect(events[0]).toMatchObject({
    role: "photography",
    resolvedModel: "gemini-3-pro-image",
    costUsd: 0.012,
    outcome: "succeeded",
  });
});
test.each([
  { files: [] },
  { files: [{ mediaType: "image/png" }, { mediaType: "image/png" }] },
])("Google image output requires exactly one image", async ({ files }) => {
  provider.generateText.mockResolvedValue({ ...valid, files });
  const events: ModelEvent[] = [];
  const client = gatewayGenerationClient(
    generationConfig,
    Date.now() + 300000,
    async (event) => {
      events.push(event);
    },
  );
  await expect(client.image("A meal")).rejects.toThrow("exactly one");
  expect(events[0]).toMatchObject({
    role: "photography",
    outcome: "failed",
    costUsd: 0.012,
  });
  expect(provider.generateText).toHaveBeenCalledOnce();
});
test("historical image configurations keep their original default quality and aspect ratio", async () => {
  provider.generateImage.mockResolvedValue({
    image: { uint8Array: new Uint8Array([1]), mediaType: "image/png" },
  });
  const client = gatewayGenerationClient(
    {
      ...generationConfig,
      imageModel: "openai/gpt-image-2",
      imageSize: undefined,
    },
    Date.now() + 300000,
    async () => {},
  );
  await client.image("A meal");
  expect(provider.generateImage.mock.calls[0][0]).toMatchObject({
    model: "openai/gpt-image-2",
    aspectRatio: "16:9",
  });
  expect(provider.generateImage.mock.calls[0][0]).not.toHaveProperty(
    "providerOptions",
  );
});

test.each(["authoring", "ingredient_link_authoring", "ingredient_link_repair"])(
  "%s uses the writing timeout without reducing reasoning quality",
  async (role) => {
    vi.useFakeTimers();
    const timeout = vi
      .spyOn(AbortSignal, "timeout")
      .mockImplementation(() => new AbortController().signal);
    provider.generateText.mockImplementation(async () => {
      vi.setSystemTime(Date.now() + 100_000);
      return valid;
    });
    const events: ModelEvent[] = [];
    const client = gatewayGenerationClient(
      generationConfig,
      Date.now() + 480_000,
      async (event) => {
        events.push(event);
      },
    );
    await expect(
      client.text(role, z.object({ dish: z.string() }), "policy", {}),
    ).resolves.toEqual({ dish: "pie" });
    expect(timeout).toHaveBeenCalledWith(240_000);
    expect(events[0]).toMatchObject({
      durationMs: 100_000,
      outcome: "succeeded",
    });
    expect(
      provider.generateText.mock.calls[0][0].providerOptions.openai
        .reasoningEffort,
    ).toBe("medium");
    timeout.mockRestore();
    vi.useRealTimers();
  },
);

test("request timeouts are actionable, recorded as timed out and never retried automatically", async () => {
  const controller = new AbortController();
  const timeout = vi
    .spyOn(AbortSignal, "timeout")
    .mockReturnValue(controller.signal);
  provider.generateText.mockImplementation(async () => {
    controller.abort(new DOMException("Timeout", "TimeoutError"));
    throw new Error(
      "Invalid error response format: Gateway request failed: The operation was aborted due to timeout",
    );
  });
  const events: ModelEvent[] = [];
  const client = gatewayGenerationClient(
    generationConfig,
    Date.now() + 480_000,
    async (event) => {
      events.push(event);
    },
  );
  await expect(
    client.text("authoring", z.object({ dish: z.string() }), "policy", {}),
  ).rejects.toThrow("Recipe writing timed out after 240 seconds");
  expect(provider.generateText).toHaveBeenCalledOnce();
  expect(events[0]).toMatchObject({ outcome: "timed_out", role: "authoring" });
  expect(events[0].costUsd).toBeUndefined();
  timeout.mockRestore();
});

test("truncated structured output retains usage and a safe diagnostic without logging recipe text", async () => {
  provider.generateText.mockRejectedValue(
    new NoObjectGeneratedError({
      message: "No object generated: could not parse the response.",
      text: "private recipe text",
      finishReason: "length",
      response: {
        id: "test-response",
        timestamp: new Date(),
        modelId: "test-model",
      },
      usage: {
        inputTokens: 20,
        outputTokens: 10_000,
        totalTokens: 10_020,
        inputTokenDetails: {
          noCacheTokens: 20,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
        },
        outputTokenDetails: { textTokens: 8000, reasoningTokens: 2000 },
      },
    }),
  );
  const events: ModelEvent[] = [];
  const client = gatewayGenerationClient(
    generationConfig,
    Date.now() + 540_000,
    async (event) => {
      events.push(event);
    },
  );
  await expect(
    client.text("authoring", z.object({ dish: z.string() }), "policy", {}),
  ).rejects.toThrow("reached its token limit");
  expect(events[0]).toMatchObject({
    outcome: "output_limit",
    inputTokens: 20,
    outputTokens: 10_000,
    resolvedModel: "test-model",
  });
  expect(JSON.stringify(events)).not.toContain("private recipe text");
  expect(provider.generateText).toHaveBeenCalledOnce();
});

test("review timeout is bounded by the overall time remaining", async () => {
  const controller = new AbortController();
  const timeout = vi
    .spyOn(AbortSignal, "timeout")
    .mockReturnValue(controller.signal);
  provider.generateText.mockImplementation(async () => {
    controller.abort();
    throw new Error("Aborted");
  });
  const client = gatewayGenerationClient(
    generationConfig,
    Date.now() + 5_000,
    async () => {},
  );
  await expect(
    client.text(
      "culinary_review",
      z.object({ dish: z.string() }),
      "policy",
      {},
    ),
  ).rejects.toThrow("exhausted the remaining time");
  expect(timeout.mock.calls[0][0]).toBeLessThanOrEqual(5_000);
  expect(timeout.mock.calls[0][0]).toBeGreaterThan(0);
  timeout.mockRestore();
});

test("upstream Gateway timeouts are distinguished from Foodedo's own cutoff", async () => {
  provider.generateText.mockRejectedValue(
    new Error("Invalid error response format", {
      cause: new Error("Gateway operation was aborted due to timeout"),
    }),
  );
  const events: ModelEvent[] = [];
  const client = gatewayGenerationClient(
    generationConfig,
    Date.now() + 480_000,
    async (event) => {
      events.push(event);
    },
  );
  await expect(
    client.text("authoring", z.object({ dish: z.string() }), "policy", {}),
  ).rejects.toThrow("AI provider timed out during recipe writing");
  expect(events[0].outcome).toBe("timed_out");
  expect(provider.generateText).toHaveBeenCalledOnce();
});

test("provider recipe schemas require all properties, including nullable minimum servings", () => {
  function check(node: unknown) {
    if (!node || typeof node !== "object") return;
    const schema = node as Record<string, unknown>;
    if (schema.properties) {
      expect([...(schema.required as string[])].sort()).toEqual(
        Object.keys(schema.properties as object).sort(),
      );
      expect(schema.additionalProperties).toBe(false);
    }
    for (const value of Object.values(schema)) {
      if (Array.isArray(value)) value.forEach(check);
      else check(value);
    }
  }
  for (const schema of [
    authoredSchema,
    repairSchema,
    revisionSchema,
    revisionRepairSchema,
  ]) {
    check(z.toJSONSchema(schema));
    expect(
      schema.shape.recipe.shape.minimumServings.safeParse(null).success,
    ).toBe(true);
    expect(
      schema.shape.recipe.shape.minimumServings.safeParse(undefined).success,
    ).toBe(false);
  }
});

test("generation, revision and import classification share the full protein category range", async () => {
  const { PROTEIN_CATEGORIES } =
    await import("../../../src/lib/domain/recipes");
  const { recipeSchema, revisionRecipeSchema } = await import("./models");
  const { importedRecipeSchema } = await import("../recipeImport/models");
  expect(recipeSchema.shape.proteinCategory.options).toEqual(
    PROTEIN_CATEGORIES,
  );
  expect(revisionRecipeSchema.shape.proteinCategory.options).toEqual(
    PROTEIN_CATEGORIES,
  );
  expect(importedRecipeSchema.shape.proteinCategory.options).toEqual(
    PROTEIN_CATEGORIES,
  );
  expect(recipeSchema.shape.proteinCategory.parse("turkey")).toBe("turkey");
});

test("ingredient matching routes to the cheap configured model without reasoning and retains telemetry", async () => {
  provider.generateText.mockResolvedValue({
    ...valid,
    response: { modelId: "openai/gpt-4.1-mini" },
  });
  const events: ModelEvent[] = [];
  const client = gatewayGenerationClient(
    generationConfig,
    Date.now() + 120_000,
    async (e) => {
      events.push(e);
    },
  );
  await client.text(
    "ingredient_matching",
    z.object({ dish: z.string() }),
    "match",
    {},
  );
  expect(provider.generateText).toHaveBeenCalledWith(
    expect.objectContaining({
      model: generationConfig.ingredientLinkModel,
      maxOutputTokens: 5000,
      maxRetries: 0,
      providerOptions: undefined,
    }),
  );
  expect(events[0]).toMatchObject({
    role: "ingredient_matching",
    requestedModel: generationConfig.ingredientLinkModel,
    resolvedModel: "openai/gpt-4.1-mini",
    costUsd: 0.012,
    outcome: "succeeded",
  });
});

test("matching shares the run call budget and cannot start an extra provider request", async () => {
  provider.generateText.mockResolvedValue(valid);
  const client = gatewayGenerationClient(
    { ...generationConfig, maxTextCalls: 1 },
    Date.now() + 120_000,
    async () => {},
  );
  await client.text("authoring", z.object({ dish: z.string() }), "write", {});
  await expect(
    client.text(
      "ingredient_matching",
      z.object({ dish: z.string() }),
      "match",
      {},
    ),
  ).rejects.toThrow("Model call limit reached");
  expect(provider.generateText).toHaveBeenCalledOnce();
});

test("matching respects the remaining deadline and historical configurations without a link model", async () => {
  vi.useFakeTimers();
  const timeout = vi
    .spyOn(AbortSignal, "timeout")
    .mockImplementation(() => new AbortController().signal);
  provider.generateText.mockResolvedValue(valid);
  const client = gatewayGenerationClient(
    { ...generationConfig, ingredientLinkModel: undefined },
    Date.now() + 5_000,
    async () => {},
  );
  await client.text(
    "ingredient_matching",
    z.object({ dish: z.string() }),
    "match",
    {},
  );
  expect(timeout).toHaveBeenCalledWith(5_000);
  expect(provider.generateText.mock.calls[0][0]).toMatchObject({
    model: "openai/gpt-4.1-mini",
    providerOptions: undefined,
  });
});
