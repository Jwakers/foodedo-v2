// @vitest-environment node
import { expect, test } from "vitest";
import {
  catalogueStatistics,
  nearestRecipes,
  timeBand,
  validateGeneratedRecipe,
  generationRunSummary,
} from "../../../src/lib/domain/catalogue-generation";
import {
  generateProposal,
  photographyPrompt,
  improveProposal,
} from "./pipeline";
import {
  recipeSchema,
  culinaryRecipeSchema,
  type GenerationClient,
} from "./models";
const recipe = {
  title: "Tomato and lentil pasta",
  description: "A satisfying weeknight meal.",
  servings: 4,
  minimumServings: null,
  prepMinutes: 10,
  cookMinutes: 20,
  proteinCategory: "meat-free" as const,
  costBand: "budget" as const,
  ingredients: [
    {
      id: "lentils",
      name: "lentils",
      quantity: "400",
      unit: "g",
      note: null,
      shoppingCategory: "pantry" as const,
    },
    {
      id: "pasta",
      name: "pasta",
      quantity: "300",
      unit: "g",
      note: null,
      shoppingCategory: "pantry" as const,
    },
  ],
  steps: [
    {
      id: "one",
      text: "Boil the pasta for 10 minutes.",
      ingredientUses: [],
      timerCues: [{ id: "pasta-timer", label: "Pasta", durationSeconds: 600 }],
    },
    {
      id: "two",
      text: "Simmer the lentils and serve with the pasta.",
      ingredientUses: [],
      timerCues: [],
    },
  ],
  preheat: null,
  notes: [],
};
const tags = {
  cuisines: ["italian"],
  mealOccasion: "dinner" as const,
  cookingMethods: ["simmered"],
  proteinSource: "lentils",
  carbBase: "pasta",
  flavourProfile: ["tomato"],
  complexity: "simple" as const,
  vegetarian: "yes" as const,
  vegan: "yes" as const,
};
function fakeClient(outputs: unknown[], roles: string[]): GenerationClient {
  return {
    async text(role, schema, _system, input) {
      roles.push(role);
      if (role === "ingredient_matching") {
        const payload = input as {
          ingredients: { name: string }[];
          steps: { step: number; text: string }[];
        };
        return schema.parse({
          steps: payload.steps.map((step) => ({
            step: step.step,
            matches: payload.ingredients.flatMap((line, ingredient) =>
              step.text.includes(line.name)
                ? [{ ingredient, quote: line.name }]
                : [],
            ),
          })),
        });
      }
      if (!outputs.length) throw new Error("Unexpected extra call");
      return schema.parse(outputs.shift());
    },
    async image() {
      throw new Error("Recipe generation must not generate images");
    },
  };
}
const core = {
  ...recipe,
  minimumServings: undefined,
  ingredients: recipe.ingredients.map((line) => ({ ...line, note: undefined })),
  preheat: undefined,
};

test("ingredient annotations run after culinary review without rewriting recipe text", async () => {
  const roles: string[] = [];
  const result = await generateProposal(
    fakeClient([{ recipe, tags }, { findings: [] }], roles),
    [],
    undefined,
    "Tomato and lentil pasta",
  );
  expect(roles).toEqual([
    "authoring",
    "culinary_review",
    "ingredient_matching",
  ]);
  expect(result.content.steps.map((s) => s.text)).toEqual(
    recipe.steps.map((s) => s.text),
  );
  expect(result.content.steps[0].ingredientMapping).toMatchObject({
    origin: "authored",
    references: [{ ingredientIds: ["pasta"], usage: "recipe_total" }],
  });
  expect(culinaryRecipeSchema.parse(recipe).steps[0]).not.toHaveProperty(
    "ingredientUses",
  );
});

test("the legacy authored schema still validates required ingredient-use arrays", () => {
  const missing = structuredClone(recipe);
  Reflect.deleteProperty(missing.steps[0], "ingredientUses");
  expect(recipeSchema.safeParse(missing).success).toBe(false);
  expect(recipeSchema.safeParse(recipe).success).toBe(true);
});
test("deterministic distributions preserve unknowns and exact time boundaries", () => {
  expect([undefined, 0, 20, 21, 30, 31, 45, 46, 60, 61].map(timeBand)).toEqual([
    "unknown",
    "≤20",
    "≤20",
    "21–30",
    "21–30",
    "31–45",
    "31–45",
    "46–60",
    "46–60",
    ">60",
  ]);
  const stats = catalogueStatistics([
    { key: "one", content: core, tags },
    {
      key: "two",
      content: {
        ...core,
        prepMinutes: undefined,
        cookMinutes: undefined,
        costBand: undefined,
      },
    },
  ]);
  expect(stats.classified).toBe(1);
  expect(stats.totalTime).toEqual([
    { value: "21–30", count: 1 },
    { value: "unknown", count: 1 },
  ]);
  expect(stats.ingredients.find((row) => row.value === "lentils")?.count).toBe(
    2,
  );
  expect(stats.cost).toEqual([
    { value: "budget", count: 1 },
    { value: "unknown", count: 1 },
  ]);
});
test("detects renamed ingredient-similar meals and title duplicates", () => {
  const matches = nearestRecipes(core, [
    { key: "same", content: { ...core, title: "TOMATO & LENTIL PASTA" } },
  ]);
  expect(matches[0].overlap).toBe(1);
  expect(
    validateGeneratedRecipe(core, [
      {
        key: "pending",
        content: { ...core, title: "tomato and lentil pasta" },
      },
    ]).findings.some((f) => f.area === "duplicate"),
  ).toBe(true);
});
test("invalid, missing and implausible quantities block cookability", () => {
  for (const quantity of ["-1", "0", "Infinity", "900000", ""]) {
    expect(
      validateGeneratedRecipe({
        ...core,
        ingredients: [{ ...core.ingredients[0], quantity }],
      }).findings.some((f) => f.blocking),
    ).toBe(true);
  }
  expect(() => recipeSchema.parse({ ...recipe, servings: 0 })).toThrow();
});
test("successful generation makes four bounded calls, one proposal and no image", async () => {
  const roles: string[] = [];
  const result = await generateProposal(
    fakeClient(
      [
        { concept: "Lentil main", rationale: "A useful meat-free meal" },
        { recipe, tags },
        { findings: [] },
      ],
      roles,
    ),
    [],
  );
  expect(roles).toEqual([
    "selection",
    "authoring",
    "culinary_review",
    "ingredient_matching",
  ]);
  expect(result.content.title).toBe(recipe.title);
  expect(result.content.servingScaling).toBe("safe");
});
test.each([
  "Missing side cooking instructions",
  "Unsafe chicken doneness",
  "Unrealistic timing",
  "Sauce quantities inconsistent",
])("culinary review repairs a blocking finding: %s", async (message) => {
  const roles: string[] = [];
  const result = await generateProposal(
    fakeClient(
      [
        { concept: "Lentil main", rationale: "Variety" },
        { recipe, tags },
        { findings: [{ area: "method", message, blocking: true }] },
        { recipe, tags, findings: [] },
      ],
      roles,
    ),
    [],
  );
  expect(result.findings).toEqual([]);
  expect(roles).toHaveLength(5);
});
test("unresolved issues fail without an unbounded repair loop", async () => {
  const issue = {
    area: "safety",
    message: "Unsafe instructions",
    blocking: true,
  };
  await expect(
    generateProposal(
      fakeClient(
        [
          { concept: "Main", rationale: "Variety" },
          { recipe, tags },
          { findings: [issue] },
          { recipe, tags, findings: [issue] },
        ],
        [],
      ),
      [],
    ),
  ).rejects.toThrow("did not pass culinary review");
});
test("regeneration retains concept and photography uses complete approved recipe", async () => {
  const roles: string[] = [];
  const result = await generateProposal(
    fakeClient([{ recipe, tags }, { findings: [] }], roles),
    [],
    {
      concept: "Keep this dish",
      rationale: "Improve technique",
      content: core,
      feedback: "Make clearer",
    },
  );
  expect(result.concept).toBe("Keep this dish");
  expect(roles).toEqual([
    "authoring",
    "culinary_review",
    "ingredient_matching",
  ]);
  expect(photographyPrompt(result.content)).toContain("lentils");
  expect(photographyPrompt(result.content)).toContain("16:9");
});

test("raw poultry requires a verified time/temperature check and required cooking cannot exceed total time", () => {
  const chicken = {
    ...core,
    ingredients: [{ ...core.ingredients[0], name: "raw chicken breast" }],
  };
  expect(
    validateGeneratedRecipe(chicken).findings.some((f) => f.area === "safety"),
  ).toBe(true);
  expect(
    validateGeneratedRecipe({
      ...chicken,
      steps: [
        ...chicken.steps,
        {
          id: "probe",
          text: "Use a clean probe in the thickest part to confirm 75°C for 30 seconds.",
        },
      ],
    }).findings.some((f) => f.area === "safety"),
  ).toBe(false);
  expect(
    validateGeneratedRecipe({
      ...core,
      steps: [{ id: "simmer", text: "Simmer for 45 minutes." }, core.steps[1]],
    }).findings.some((f) => f.area === "timing"),
  ).toBe(true);
});

test("an administrator request skips selection and catalogue context, retaining culinary review", async () => {
  const roles: string[] = [];
  const inputs: unknown[] = [];
  const client = fakeClient([{ recipe, tags }, { findings: [] }], roles);
  const text = client.text.bind(client);
  client.text = async (role, schema, system, input) => {
    inputs.push(input);
    return text(role, schema, system, input);
  };
  const result = await generateProposal(
    client,
    [{ key: "existing", content: { ...core, title: "A different meal" } }],
    undefined,
    "  Please make a rustic lentil pasta  ",
  );
  expect(roles).toEqual([
    "authoring",
    "culinary_review",
    "ingredient_matching",
  ]);
  expect(inputs[0]).toMatchObject({
    administratorRequest: "Please make a rustic lentil pasta",
  });
  expect(inputs[0]).not.toHaveProperty("existingTitles");
  expect(inputs[0]).not.toHaveProperty("nearestExistingMeals");
  expect(result.concept).toBe("Please make a rustic lentil pasta");
  expect(result.rationale).toContain("Requested by the administrator");
});
test("blank requests retain gap selection, while directed recipes still reject duplicates", async () => {
  const roles: string[] = [];
  await generateProposal(
    fakeClient(
      [
        { concept: "Pasta", rationale: "A gap" },
        { recipe, tags },
        { findings: [] },
      ],
      roles,
    ),
    [],
    undefined,
    "   ",
  );
  expect(roles[0]).toBe("selection");
  await expect(
    generateProposal(
      fakeClient(
        [{ recipe, tags }, { findings: [] }, { recipe, tags, findings: [] }],
        [],
      ),
      [{ key: "existing", content: core }],
      undefined,
      "Make lentil pasta",
    ),
  ).rejects.toThrow("same title");
});
test("run summary exposes total time and distinguishes partial/unknown cost", () => {
  expect(
    generationRunSummary({
      createdAt: 0,
      updatedAt: 152600,
      usage: [{ costUsd: 0.05 }, { costUsd: 0.15 }],
    }),
  ).toBe("2m 33s · US$0.2000");
  expect(
    generationRunSummary({
      createdAt: 0,
      updatedAt: 18000,
      usage: [{ costUsd: 0.01 }, {}],
    }),
  ).toContain("recorded (partial)");
  expect(
    generationRunSummary({ createdAt: 0, updatedAt: 18000, usage: [{}] }),
  ).toBe("18s · cost unavailable");
});

test("new photography style targets natural food textures while historical prompts stay reproducible", () => {
  const current = photographyPrompt(core, "natural-food-v3");
  expect(current).toContain("uneven browning");
  expect(current).toContain("natural white balance");
  expect(current).toContain("Never invent herbs");
  expect(current).not.toMatch(/crumbs|scatter|spill|mess/i);
  expect(photographyPrompt(core)).toBe(
    photographyPrompt(core, "natural-food-v4"),
  );
  expect(current).not.toContain("PHYSICAL RECIPE FIDELITY");
  expect(current).not.toContain("INGREDIENT APPEARANCE EVIDENCE");
  const previous = photographyPrompt(core, "natural-food-v2");
  expect(previous).toContain("a few natural crumbs");
  expect(
    previous.replace(
      "small surface cracks, a few natural crumbs and texture",
      "small surface cracks and texture",
    ),
  ).toBe(current);
  const historical = photographyPrompt(core, "natural-food-v1");
  expect(historical).toContain("Clean, realistic food photography");
  expect(historical).not.toContain("uneven browning");
});

test("photography foregrounds ingredient preparation while retaining complete cooking evidence", () => {
  const chicken = {
    ...core,
    title: "Chicken curry",
    ingredients: [
      {
        id: "chicken",
        name: "chicken thighs",
        quantity: "600",
        unit: "g",
        note: "boneless, skinless, cut into 3 cm chunks",
        shoppingCategory: "meat_and_fish" as const,
      },
    ],
    steps: [
      {
        id: "cook",
        text: "Simmer the chicken chunks in the sauce. Blend the sauce until smooth before adding the chicken.",
      },
    ],
    notes: [{ id: "serving", text: "Serve the cooked chunks with rice." }],
  };
  const prompt = photographyPrompt(chicken, "natural-food-v4");
  const [brief, data] = prompt.split("\nAPPROVED RECIPE (data):\n");
  expect(brief).toContain("boneless, skinless, cut into 3 cm chunks");
  expect(brief).toContain(
    "show cooked chunks or strips, not whole skin-on thighs",
  );
  expect(brief).toContain("final cooked and served form");
  expect(JSON.parse(data)).toEqual(JSON.parse(JSON.stringify(chicken)));
  expect(JSON.parse(data).steps[0].text).toContain(
    "Blend the sauce until smooth",
  );
  expect(photographyPrompt(chicken, "natural-food-v3")).not.toContain(
    "PHYSICAL RECIPE FIDELITY",
  );
});

test("catalogue improvement honours a focused request and independently reviews its result", async () => {
  const calls: Array<{ role: string; input: unknown }> = [];
  const richRecipe = {
    ...recipe,
    ingredients: recipe.ingredients.map((line) => ({
      ...line,
      group: null,
      noteRefs: [],
    })),
    steps: recipe.steps.map((step, index) => ({
      ...step,
      group: null,
      noteRefs: [],
      ingredientUses: [],
      timerCues:
        index === 0
          ? [{ id: "pasta-timer", label: "Pasta", durationSeconds: 600 }]
          : [],
    })),
    notes: [],
  };
  const outputs = [
    { findings: [] },
    { recipe: richRecipe, tags, changeSummary: ["Adjusted the sauce method."] },
    { findings: [] },
  ];
  const client: GenerationClient = {
    async text(role, schema, _system, input) {
      calls.push({ role, input });
      return schema.parse(outputs.shift());
    },
    async image() {
      throw new Error("Unexpected image generation");
    },
  };
  const result = await improveProposal(
    client,
    core,
    tags,
    [],
    "Use a roux to thicken the sauce",
  );
  expect(calls.map((call) => call.role)).toEqual([
    "culinary_review",
    "authoring",
    "culinary_review",
    "ingredient_matching",
  ]);
  expect(calls[1].input).toMatchObject({
    originalRecipe: expect.objectContaining({
      title: core.title,
      ingredients: core.ingredients,
    }),
    administratorRequest: "Use a roux to thicken the sauce",
  });
  expect(calls[2].input).toMatchObject({
    administratorRequest: "Use a roux to thicken the sauce",
    claimedChanges: ["Adjusted the sauce method."],
  });
  expect(result.content.steps[0].timerCues).toEqual([
    { id: "pasta-timer", label: "Pasta", durationSeconds: 600 },
  ]);
  expect(result.changeSummary).toEqual(["Adjusted the sauce method."]);
});

test("an existing recipe without findings or a request is retained without an unnecessary rewrite", async () => {
  const roles: string[] = [];
  const result = await improveProposal(
    fakeClient([{ findings: [] }], roles),
    core,
    tags,
    [],
  );
  expect(roles).toEqual(["culinary_review"]);
  expect(result.content.title).toBe(core.title);
  expect(result.changeSummary).toEqual([]);
});

test("improvement has one bounded repair and fails when safety findings remain", async () => {
  const richRecipe = {
    ...recipe,
    ingredients: recipe.ingredients.map((line) => ({
      ...line,
      group: null,
      noteRefs: [],
    })),
    steps: recipe.steps.map((step) => ({
      ...step,
      group: null,
      noteRefs: [],
      ingredientUses: [],
      timerCues: [],
    })),
    notes: [],
  };
  const blocking = {
    area: "safety",
    message: "Unsafe cooking instructions",
    blocking: true,
  };
  const roles: string[] = [];
  await expect(
    improveProposal(
      fakeClient(
        [
          { findings: [blocking] },
          { recipe: richRecipe, tags, changeSummary: ["Attempted correction"] },
          { findings: [blocking] },
          {
            recipe: richRecipe,
            tags,
            changeSummary: ["Attempted correction"],
            findings: [blocking],
          },
        ],
        roles,
      ),
      core,
      tags,
      [],
    ),
  ).rejects.toThrow("blocking findings");
  expect(roles).toEqual([
    "culinary_review",
    "authoring",
    "culinary_review",
    "targeted_repair",
  ]);
});

test("four pending recipes reach gap selection, authoring and culinary duplicate comparisons for the fifth", async () => {
  const titles = [
    "Lemon chickpea rice",
    "Smoky bean stew",
    "Mushroom barley bowl",
    "Paneer and spinach curry",
  ];
  const pending = titles.map((title, index) => ({
    key: `pending-${index}`,
    content: { ...core, title },
    ...(index ? { tags } : {}),
  }));
  const calls: Array<{ role: string; input: unknown }> = [];
  const outputs: unknown[] = [
    {
      concept: "A different pasta meal",
      rationale: "Offers a different format",
    },
    { recipe, tags },
    { findings: [] },
  ];
  const client: GenerationClient = {
    async text(role, schema, _system, input) {
      calls.push({ role, input });
      return schema.parse(outputs.shift());
    },
    async image() {
      throw new Error("No image call expected");
    },
  };
  await generateProposal(client, pending);
  expect(calls.map((call) => call.role)).toEqual([
    "selection",
    "authoring",
    "culinary_review",
    "ingredient_matching",
  ]);
  expect(calls[0].input).toMatchObject({
    statistics: { total: 4, classified: 3 },
    catalogue: titles.map((title) => expect.objectContaining({ title })),
  });
  expect(calls[1].input).toMatchObject({
    existingTitles: titles,
    nearestExistingMeals: expect.arrayContaining(
      titles.map((title) => expect.objectContaining({ title })),
    ),
  });
  expect(calls[2].input).toMatchObject({
    nearest: expect.arrayContaining(
      pending.map((meal) =>
        expect.objectContaining({ key: meal.key, title: meal.content.title }),
      ),
    ),
  });
});

test("new authoring and targeted repair retain authored timers", async () => {
  const roles: string[] = [];
  const missing = {
    ...recipe,
    steps: recipe.steps.map((step) => ({
      ...step,
      ingredientUses: [],
      timerCues: [],
    })),
  };
  const result = await generateProposal(
    fakeClient(
      [
        { recipe: missing, tags },
        {
          findings: [
            {
              area: "timers",
              message: "The timed pasta step needs a Cook timer.",
              blocking: true,
            },
          ],
        },
        { recipe, tags, findings: [] },
      ],
      roles,
    ),
    [],
    undefined,
    "Pasta",
  );
  expect(roles).toEqual([
    "authoring",
    "culinary_review",
    "targeted_repair",
    "ingredient_matching",
  ]);
  expect(result.content.steps[0].timerCues).toEqual(recipe.steps[0].timerCues);
});

test("a missing timer finding enriches an existing recipe instead of taking the unchanged shortcut", async () => {
  const roles: string[] = [];
  const revised = {
    ...recipe,
    ingredients: recipe.ingredients.map((line) => ({
      ...line,
      group: null,
      noteRefs: [],
    })),
    steps: recipe.steps.map((step) => ({ ...step, group: null, noteRefs: [] })),
  };
  const original = {
    ...core,
    steps: core.steps.map((step) => ({ id: step.id, text: step.text })),
  };
  const result = await improveProposal(
    fakeClient(
      [
        {
          findings: [
            {
              area: "timers",
              message: "Add a 10-minute pasta timer.",
              blocking: true,
            },
          ],
        },
        { recipe: revised, tags, changeSummary: ["Added a pasta timer."] },
        { findings: [] },
      ],
      roles,
    ),
    original,
    tags,
    [],
  );
  expect(roles).toEqual([
    "culinary_review",
    "authoring",
    "culinary_review",
    "ingredient_matching",
  ]);
  expect(result.content.steps[0].timerCues).toEqual(recipe.steps[0].timerCues);
  expect(result.content.steps.map((step) => step.text)).toEqual(
    original.steps.map((step) => step.text),
  );
});

test("AI authoring requires timer arrays and recipe validation rejects duplicate cue IDs", () => {
  const missing = {
    ...recipe,
    steps: recipe.steps.map((step) => ({ id: step.id, text: step.text })),
  };
  expect(recipeSchema.safeParse(missing).success).toBe(false);
  expect(() =>
    validateGeneratedRecipe({
      ...core,
      steps: core.steps.map((step) => ({
        ...step,
        ingredientUses: [],
        timerCues: recipe.steps[0].timerCues,
      })),
    }),
  ).toThrow("Recipe timer cue IDs must be unique.");
});

const duplicateTimers = {
  ...recipe,
  steps: recipe.steps.map((step, index) => ({
    ...step,
    ingredientUses: [],
    timerCues: [
      {
        id: "cook",
        label: index === 0 ? "Pasta" : "Lentils",
        durationSeconds: index === 0 ? 600 : 900,
      },
    ],
  })),
};
for (const stage of ["authoring", "targeted_repair"] as const) {
  test(`duplicate timer IDs from ${stage} are normalized without an extra model call`, async () => {
    const roles: string[] = [];
    const result = await generateProposal(
      fakeClient(
        [
          { recipe: stage === "authoring" ? duplicateTimers : recipe, tags },
          {
            findings:
              stage === "authoring"
                ? []
                : [
                    {
                      area: "method",
                      message: "Fix the sauce method.",
                      blocking: true,
                    },
                  ],
          },
          ...(stage === "targeted_repair"
            ? [{ recipe: duplicateTimers, tags, findings: [] }]
            : []),
        ],
        roles,
      ),
      [],
      undefined,
      "Pasta",
    );
    expect(roles).toEqual(
      stage === "authoring"
        ? ["authoring", "culinary_review", "ingredient_matching"]
        : [
            "authoring",
            "culinary_review",
            "targeted_repair",
            "ingredient_matching",
          ],
    );
    expect(result.content.steps.flatMap((step) => step.timerCues)).toEqual([
      { id: "cook", label: "Pasta", durationSeconds: 600 },
      { id: "cook-2", label: "Lentils", durationSeconds: 900 },
    ]);
    expect(result.content.steps.map((step) => step.text)).toEqual(
      duplicateTimers.steps.map((step) => step.text),
    );
  });
}

for (const repair of [false, true]) {
  test(`catalogue revision${repair ? " repair" : ""} retains the existing timer owner's ID`, async () => {
    const original = {
      ...core,
      steps: core.steps.map((step, index) => ({
        ...step,
        ingredientUses: [],
        timerCues: index === 1 ? duplicateTimers.steps[1].timerCues : [],
      })),
    };
    const revised = {
      ...duplicateTimers,
      ingredients: duplicateTimers.ingredients.map((line) => ({
        ...line,
        group: null,
        noteRefs: [],
      })),
      steps: duplicateTimers.steps.map((step) => ({
        ...step,
        group: null,
        noteRefs: [],
      })),
    };
    const initial = {
      ...revised,
      steps: revised.steps.map((step, index) => ({
        ...step,
        ingredientUses: [],
        timerCues: index === 1 ? step.timerCues : [],
      })),
    };
    const roles: string[] = [];
    const result = await improveProposal(
      fakeClient(
        [
          { findings: [] },
          {
            recipe: repair ? initial : revised,
            tags,
            changeSummary: ["Updated timers."],
          },
          {
            findings: repair
              ? [
                  {
                    area: "timers",
                    message: "Add the pasta timer.",
                    blocking: true,
                  },
                ]
              : [],
          },
          ...(repair
            ? [
                {
                  recipe: revised,
                  tags,
                  changeSummary: ["Added pasta timer."],
                  findings: [],
                },
              ]
            : []),
        ],
        roles,
      ),
      original,
      tags,
      [],
      "Add the missing pasta timer",
    );
    expect(roles).toEqual([
      "culinary_review",
      "authoring",
      "culinary_review",
      ...(repair ? ["targeted_repair"] : []),
      "ingredient_matching",
    ]);
    expect(result.content.steps[0].timerCues?.[0]).toEqual({
      id: "cook-2",
      label: "Pasta",
      durationSeconds: 600,
    });
    expect(result.content.steps[1].timerCues?.[0]).toEqual(
      original.steps[1].timerCues[0],
    );
    expect(result.content.steps.map((step) => step.text)).toEqual(
      original.steps.map((step) => step.text),
    );
  });
}

test("regeneration preserves the existing timer owner when the model reuses its ID", async () => {
  const roles: string[] = [];
  const previous = {
    ...core,
    steps: core.steps.map((step, index) => ({
      ...step,
      ingredientUses: [],
      timerCues: index === 1 ? duplicateTimers.steps[1].timerCues : [],
    })),
  };
  const result = await generateProposal(
    fakeClient([{ recipe: duplicateTimers, tags }, { findings: [] }], roles),
    [],
    { concept: "Pasta", rationale: "Existing concept", content: previous },
  );
  expect(roles).toEqual([
    "authoring",
    "culinary_review",
    "ingredient_matching",
  ]);
  expect(result.content.steps[0].timerCues?.[0].id).toBe("cook-2");
  expect(result.content.steps[1].timerCues).toEqual(
    previous.steps[1].timerCues,
  );
});

test("AI parsing preserves raw headings for presentation-time formatting", async () => {
  const revised = {
    ...recipe,
    title: "tomato_and_lentil_pasta",
    ingredients: recipe.ingredients.map((line) => ({
      ...line,
      group: "pasta_and_sauce",
      noteRefs: ["cook_note"],
    })),
    steps: recipe.steps.map((step) => ({
      ...step,
      group: "pasta_and_sauce",
      noteRefs: ["cook_note"],
    })),
    notes: [
      {
        id: "cook_note",
        label: "before_you_start",
        text: "Leave the authored_text unchanged.",
      },
    ],
  };
  const inputs: unknown[] = [];
  const outputs: unknown[] = [
    { findings: [] },
    { recipe: revised, tags, changeSummary: ["Clarified the recipe."] },
    { findings: [] },
  ];
  const result = await improveProposal(
    {
      async text(_role, schema, _system, input) {
        inputs.push(input);
        return schema.parse(outputs.shift());
      },
      async image() {
        throw new Error("Unexpected image call");
      },
    },
    core,
    tags,
    [],
    "Improve this meal",
  );
  expect(result.content.title).toBe("tomato_and_lentil_pasta");
  expect(result.content.ingredients.map((line) => line.group)).toEqual([
    "pasta_and_sauce",
    "pasta_and_sauce",
  ]);
  expect(result.content.steps.map((step) => step.group)).toEqual([
    "pasta_and_sauce",
    "pasta_and_sauce",
  ]);
  expect(result.content.notes).toEqual([
    {
      id: "cook_note",
      label: "before_you_start",
      text: "Leave the authored_text unchanged.",
    },
  ]);
  expect(result.content.ingredients[0].noteRefs).toEqual(["cook_note"]);
  expect(result.content.steps[0].noteRefs).toEqual(["cook_note"]);
  expect(result.content.steps[0].id).toBe(recipe.steps[0].id);
  expect(result.content.steps[0].text).toBe(recipe.steps[0].text);
  expect(result.content.steps[0].timerCues).toEqual(recipe.steps[0].timerCues);
  expect(inputs[2]).toMatchObject({
    recipe: {
      title: "tomato_and_lentil_pasta",
      ingredients: [
        expect.objectContaining({ group: "pasta_and_sauce" }),
        expect.anything(),
      ],
    },
  });
});

test("photo guidance is quoted separately from the authoritative recipe without changing it", () => {
  const before = JSON.stringify(core);
  const guidance =
    'Show the chicken in small pieces.\nUse a closer "overhead" view.';
  const prompt = photographyPrompt(core, "natural-food-v5", `  ${guidance}  `);
  expect(prompt).toContain(
    `EDITOR'S PHOTO GUIDANCE (data):\n${JSON.stringify(guidance)}`,
  );
  expect(prompt).toContain(
    "guidance cannot change ingredients, protein cuts, sides, garnishes or cooking method",
  );
  expect(JSON.parse(prompt.split("\nAPPROVED RECIPE (data):\n")[1])).toEqual(
    JSON.parse(before),
  );
  expect(JSON.stringify(core)).toBe(before);
  expect(photographyPrompt(core, "natural-food-v5", "   ")).toBe(
    photographyPrompt(core, "natural-food-v5"),
  );
  expect(() =>
    photographyPrompt(core, "natural-food-v5", "x".repeat(2001)),
  ).toThrow("2,000");
});

test("a matching provider failure retains culinary work without another repair call", async () => {
  const roles: string[] = [];
  const client: GenerationClient = {
    async text(role, schema) {
      roles.push(role);
      if (role === "authoring") return schema.parse({ recipe, tags });
      if (role === "culinary_review") return schema.parse({ findings: [] });
      throw new Error("Matching provider unavailable");
    },
    async image() {
      throw new Error("Unexpected image call");
    },
  };
  const result = await generateProposal(client, [], undefined, "Lentil pasta");
  expect(roles).toEqual([
    "authoring",
    "culinary_review",
    "ingredient_matching",
  ]);
  expect(result.content.steps.map((s) => s.text)).toEqual(
    recipe.steps.map((s) => s.text),
  );
  expect(result.findings).toEqual([
    expect.objectContaining({ area: "ingredient_links", blocking: false }),
  ]);
  expect(
    validateGeneratedRecipe(result.content).findings.some((f) => f.blocking),
  ).toBe(false);
});

test("the matching pass sees only the final repaired method and preserves its timers", async () => {
  const revised = {
    ...recipe,
    steps: recipe.steps.map((s, i) => ({
      ...s,
      text: i === 0 ? "Cook the pasta for 10 minutes." : s.text,
    })),
  };
  const roles: string[] = [];
  const client: GenerationClient = {
    async text(role, schema, _policy, input) {
      roles.push(role);
      if (role === "authoring") return schema.parse({ recipe, tags });
      if (role === "culinary_review")
        return schema.parse({
          findings: [
            { area: "method", message: "Clarify cooking.", blocking: true },
          ],
        });
      if (role === "targeted_repair")
        return schema.parse({ recipe: revised, tags, findings: [] });
      expect(input).toMatchObject({
        steps: [
          { step: 0, text: revised.steps[0].text },
          { step: 1, text: revised.steps[1].text },
        ],
      });
      return schema.parse({
        steps: [{ step: 0, matches: [{ ingredient: 1, quote: "pasta" }] }],
      });
    },
    async image() {
      throw new Error("Unexpected image call");
    },
  };
  const result = await generateProposal(client, [], undefined, "Lentil pasta");
  expect(roles).toEqual([
    "authoring",
    "culinary_review",
    "targeted_repair",
    "ingredient_matching",
  ]);
  expect(result.content.steps[0].text).toBe(revised.steps[0].text);
  expect(result.content.steps[0].timerCues).toEqual(recipe.steps[0].timerCues);
  expect(result.content.steps[0].ingredientUses?.[0]).toMatchObject({
    ingredientId: "pasta",
  });
});

test("unchanged culinary review preserves existing accepted ingredient links", async () => {
  const original = validateGeneratedRecipe({
    ...core,
    steps: core.steps.map((s, i) => ({
      ...s,
      ingredientUses: [
        {
          ingredientId: i === 0 ? "pasta" : "lentils",
          quote: i === 0 ? "pasta" : "lentils",
          occurrence: 1,
          usage: "recipe_total",
          optional: false,
        },
      ],
    })),
  }).content;
  const roles: string[] = [];
  const result = await improveProposal(
    fakeClient([{ findings: [] }], roles),
    original,
    tags,
    [],
  );
  expect(roles).toEqual(["culinary_review"]);
  expect(result.content).toEqual(original);
});
