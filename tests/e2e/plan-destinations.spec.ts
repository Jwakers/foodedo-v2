import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "../helpers/fixture-test";
import {
  buildBrowserFixture,
  productionStylesheet,
} from "../helpers/browser-fixture";
import type { GuestDraft } from "../../src/lib/domain/guest-draft";

let javascript = "",
  stylesheet = "";
test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
});
test.beforeAll(async () => {
  stylesheet = productionStylesheet();
  javascript = await buildBrowserFixture({
    entry: path.resolve("tests/browser-fixtures/plan-destinations/entry.tsx"),
    name: "PlanDestinations",
    define: {
      "process.env.NODE_ENV": JSON.stringify("production"),
      "process.env": "{}",
    },
    resolve: {
      alias: {
        "@/features/auth/use-foodedo-auth": path.resolve(
          "tests/browser-fixtures/household/auth.ts",
        ),
        "@": path.resolve("src"),
        "next/navigation": path.resolve(
          "tests/browser-fixtures/household/navigation.ts",
        ),
        "convex/react": path.resolve(
          "tests/browser-fixtures/plan-destinations/convex.ts",
        ),
      },
    },
  });
});
test.beforeEach(async ({ page }) => {
  await page.route("https://planner.fixture/**", (route) => {
    const pathname = new URL(route.request().url()).pathname;
    return route.fulfill(
      pathname === "/app.js"
        ? { contentType: "application/javascript", body: javascript }
        : pathname === "/app.css"
          ? { contentType: "text/css", body: stylesheet }
          : {
              contentType: "text/html",
              body: '<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>',
            },
    );
  });
});
const dialog = (page: Page) =>
  page.getByRole("dialog", { name: "Plan this meal", exact: true });
async function open(page: Page, query = "") {
  await page.goto(`https://planner.fixture/?${query}`);
  await page
    .getByRole("button", { name: "Plan this meal", exact: true })
    .click();
  await expect(dialog(page)).toBeVisible();
}
async function draft(
  page: Page,
  key = "fixture-alice:household-one",
): Promise<GuestDraft> {
  return page.evaluate(
    (key) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open("foodedo", 3);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const request = db
            .transaction("guest-drafts", "readonly")
            .objectStore("guest-drafts")
            .get(key);
          request.onsuccess = () => {
            resolve(request.result);
            db.close();
          };
          request.onerror = () => {
            reject(request.error);
            db.close();
          };
        };
      }),
    key,
  );
}

for (const role of ["guest", "account"])
  test(`${role}: opening without a plan never creates a phantom draft`, async ({
    page,
  }) => {
    await open(page, `empty${role === "guest" ? "&role=guest" : ""}`);
    const key = role === "guest" ? "current" : undefined;
    await expect(
      dialog(page).getByRole("heading", { name: "Create a plan?" }),
    ).toBeVisible();
    expect(await draft(page, key)).toBeUndefined();
    await dialog(page)
      .getByRole("button", { name: "Close", exact: true })
      .click();
    expect(await draft(page, key)).toBeUndefined();
    await page
      .getByRole("button", { name: "Plan this meal", exact: true })
      .click();
    await dialog(page)
      .getByRole("button", { name: "Create plan and add meal", exact: true })
      .click();
    await expect(page).toHaveURL(/\/week$/);
    const created = await draft(page, key);
    expect(
      created.mealChoices
        .filter((c) => c.catalogueMealId !== null)
        .map((c) => c.catalogueMealId),
    ).toEqual(["meal-17"]);
    expect(
      await page.evaluate(() =>
        sessionStorage.getItem("fixture:last-mutation"),
      ),
    ).toBeNull();
  });

for (const role of ["guest", "account"])
  test(`${role}: existing draft adds directly without showing replacements`, async ({
    page,
  }) => {
    await page.goto(
      `https://planner.fixture/?empty&draft${role === "guest" ? "&role=guest" : ""}`,
    );
    await page
      .getByRole("button", { name: "Plan this meal", exact: true })
      .click();
    await expect(
      page.getByText("Meal added to your plan", { exact: true }),
    ).toBeVisible();
    await expect(dialog(page)).toBeHidden();
    const after = await draft(page, role === "guest" ? "current" : undefined);
    expect(after.planDays).toBe(4);
    expect(after.mealChoices.map((c) => c.catalogueMealId)).toEqual([
      "meal-0",
      "meal-1",
      "meal-2",
      "meal-17",
    ]);
    expect(
      await page.evaluate(() =>
        sessionStorage.getItem("fixture:last-mutation"),
      ),
    ).toBeNull();
  });

test("current plan fills an empty slot directly", async ({ page }) => {
  await page.goto("https://planner.fixture/");
  await page
    .getByRole("button", { name: "Plan this meal", exact: true })
    .click();
  await expect(
    page.getByText("Meal added to your plan", { exact: true }),
  ).toBeVisible();
  await expect(dialog(page)).toBeHidden();
  expect(
    await page.evaluate(() =>
      JSON.parse(sessionStorage.getItem("fixture:last-mutation")!),
    ),
  ).toEqual({
    name: "mealPlans:planMeal",
    args: {
      householdId: "household-one",
      mealPlanId: "shared-plan",
      expectedUpdatedAt: 1,
      date: "2030-11-01",
      catalogueMealId: "meal-17",
      catalogueVersion: 1,
    },
  });
});

test("only both existing plans require a choice; choosing draft preserves current", async ({
  page,
}) => {
  await open(page, "draft");
  await expect(
    dialog(page).getByRole("button", { name: /Current plan/ }),
  ).toBeVisible();
  await expect(
    dialog(page).getByRole("button", { name: /Draft plan/ }),
  ).toBeVisible();
  await expect(
    dialog(page).getByRole("button", { name: /Start a new plan/ }),
  ).toHaveCount(0);
  await dialog(page)
    .getByRole("button", { name: /Draft plan/ })
    .click();
  await expect(dialog(page)).toBeHidden();
  expect((await draft(page)).planDays).toBe(4);
  expect(
    await page.evaluate(() => sessionStorage.getItem("fixture:last-mutation")),
  ).toBeNull();
});

test("choosing current when both exist preserves the draft", async ({
  page,
}) => {
  await open(page, "draft");
  const before = await draft(page);
  await dialog(page)
    .getByRole("button", { name: /Current plan/ })
    .click();
  await expect(dialog(page)).toBeHidden();
  expect(await draft(page)).toEqual(before);
  expect(
    await page.evaluate(
      () =>
        JSON.parse(sessionStorage.getItem("fixture:last-mutation")!).args
          .mealPlanId,
    ),
  ).toBe("shared-plan");
});

for (const target of ["draft", "current"])
  test(`${target}: replacement is only offered when full`, async ({ page }) => {
    await open(page, `full${target === "draft" ? "&empty&draft" : ""}`);
    await expect(
      dialog(page).getByText(/is full. Choose a meal to replace/),
    ).toBeVisible();
    await dialog(page)
      .getByRole("button", { name: "Replace Dinner 0", exact: true })
      .click();
    await expect(dialog(page)).toBeHidden();
    if (target === "draft")
      expect((await draft(page)).mealChoices[0].catalogueMealId).toBe(
        "meal-17",
      );
    else
      expect(
        await page.evaluate(
          () =>
            JSON.parse(sessionStorage.getItem("fixture:last-mutation")!).args
              .date,
        ),
      ).toBe("2030-11-01");
  });

test("completed claims are not mistaken for unfinished drafts", async ({
  page,
}) => {
  await open(page, "empty&draft&completed");
  await expect(
    dialog(page).getByRole("heading", { name: "Create a plan?" }),
  ).toBeVisible();
});

test("a draft changed while choosing destinations is preserved", async ({
  page,
}) => {
  await open(page, "draft");
  await page
    .getByRole("button", {
      name: "Change draft elsewhere",
      includeHidden: true,
    })
    .evaluate((el: HTMLButtonElement) => el.click());
  await expect.poll(async () => (await draft(page)).updatedAt).toBe(101);
  const before = await draft(page);
  await dialog(page)
    .getByRole("button", { name: /Draft plan/ })
    .click();
  await expect(
    page.getByText(
      "Your draft just changed. Reopen Plan this meal to review it.",
    ),
  ).toBeVisible();
  expect(await draft(page)).toEqual(before);
});

test("switching households dismisses the previous destination", async ({
  page,
}) => {
  await open(page, "draft");
  await page
    .getByRole("button", { name: "Private space", includeHidden: true })
    .evaluate((el: HTMLButtonElement) => el.click());
  await expect(dialog(page)).toBeHidden();
});

test("a concurrent historical draft survives create confirmation and can be used after reopening", async ({
  page,
}) => {
  await open(page, "empty");
  await page
    .getByRole("button", {
      name: "Create older draft elsewhere",
      includeHidden: true,
    })
    .evaluate((el: HTMLButtonElement) => el.click());
  await expect
    .poll(async () => (await draft(page)).mealChoices[0].catalogueVersion)
    .toBe(2);
  const before = await draft(page);
  await dialog(page)
    .getByRole("button", { name: "Create plan and add meal", exact: true })
    .click();
  await expect(
    page.getByText(
      "A draft was created elsewhere. Reopen Plan this meal to add to it.",
      { exact: true },
    ),
  ).toBeVisible();
  expect(await draft(page)).toEqual(before);
  await page
    .getByRole("button", { name: "Plan this meal", exact: true })
    .click();
  await expect(
    page.getByText("Meal added to your plan", { exact: true }),
  ).toBeVisible();
  const after = await draft(page);
  expect(after.mealChoices.slice(0, 3)).toEqual(before.mealChoices);
  expect(after.mealChoices[3].catalogueMealId).toBe("meal-17");
});

test("switching spaces loads the destination draft's historical recipe references", async ({
  page,
}) => {
  await page.goto("https://planner.fixture/?empty&draft");
  await expect(
    page.getByRole("button", { name: "Plan this meal", exact: true }),
  ).toBeEnabled();
  const household = await draft(page);
  const personal = {
    ...household,
    mealChoices: household.mealChoices.map((choice) => ({
      ...choice,
      catalogueVersion: 2,
    })),
  };
  await page.evaluate(
    (personal) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("foodedo", 3);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("guest-drafts", "readwrite");
          tx.objectStore("guest-drafts").put(personal, "fixture-alice:private");
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            reject(tx.error);
          };
        };
      }),
    personal,
  );
  // Keep the fixture from reseeding the new scope; use its existing stored draft.
  await page.evaluate(() => history.replaceState({}, "", "?empty"));
  await page
    .getByRole("button", { name: "Private space", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Plan this meal", exact: true })
    .click();
  await expect(
    page.getByText("Meal added to your plan", { exact: true }),
  ).toBeVisible();
  const after = await draft(page, "fixture-alice:private");
  expect(after.mealChoices.slice(0, 3)).toEqual(personal.mealChoices);
  expect(after.mealChoices[3].catalogueMealId).toBe("meal-17");
  expect(await draft(page)).toEqual(household);
});
