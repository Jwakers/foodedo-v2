import path from "node:path";
import { expect, test } from "../helpers/fixture-test";
import {
  buildBrowserFixture,
  productionStylesheet,
} from "../helpers/browser-fixture";
let javascript = "",
  stylesheet = "";
test.beforeAll(async () => {
  stylesheet = productionStylesheet();
  javascript = await buildBrowserFixture({
    entry: path.resolve("tests/browser-fixtures/meal-servings/entry.tsx"),
    name: "MealServings",
    define: {
      "process.env.NODE_ENV": JSON.stringify("production"),
      "process.env": "{}",
    },
    resolve: {
      alias: {
        "@/lib/analytics": path.resolve(
          "tests/browser-fixtures/meal-servings/analytics.ts",
        ),
        "@": path.resolve("src"),
        "next/link": path.resolve(
          "tests/browser-fixtures/catalogue-admin/link.tsx",
        ),
      },
    },
  });
});
test.beforeEach(async ({ page }) => {
  await page.route("https://meal-servings.fixture/**", (route) => {
    const url = new URL(route.request().url());
    return route.fulfill(
      url.pathname === "/app.js"
        ? { contentType: "application/javascript", body: javascript }
        : url.pathname === "/app.css"
          ? { contentType: "text/css", body: stylesheet }
          : {
              contentType: "text/html",
              body: '<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>',
            },
    );
  });
  await page.goto("https://meal-servings.fixture/");
});
for (const width of [320, 390, 1280])
  test(`meal override, shopping quantities, reset, focus and persisted reload at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const trigger = page.getByRole("button", {
      name: "Change servings for Tomato pasta on 2026-12-07",
    });
    await expect(trigger).toHaveText("4 servings");
    expect(
      await trigger.evaluate((node) => getComputedStyle(node).backgroundColor),
    ).toBe("rgba(0, 0, 0, 0)");
    await trigger.click();
    const editor = page.getByRole("group", {
      name: "Servings for Tomato pasta on 2026-12-07",
    });
    const minus = editor.getByRole("button", { name: /Decrease/ });
    await expect(minus).toBeFocused();
    expect((await minus.boundingBox())!.width).toBeGreaterThanOrEqual(44);
    expect((await minus.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await minus.click();
    await expect(
      editor.getByRole("status", { name: /Serving count/ }),
    ).toHaveText("3");
    await minus.click();
    await expect(
      editor.getByRole("status", { name: /Serving count/ }),
    ).toHaveText("2");
    await expect(
      page.getByRole("region", { name: "Shopping quantities" }),
    ).toContainText("2026-12-07: 200 g for 2");
    await expect(
      page.getByRole("region", { name: "Shopping quantities" }),
    ).toContainText("2026-12-08: 400 g for 4");
    if (width === 390)
      await page.screenshot({
        path: "/private/tmp/foodedo-meal-servings-open.png",
        fullPage: true,
      });
    await editor.getByRole("button", { name: "Done", exact: true }).click();
    await expect(trigger).toHaveText("2 servings · Custom");
    await expect(trigger).toBeFocused();
    if (width === 390)
      await page.screenshot({
        path: "/private/tmp/foodedo-meal-servings-closed.png",
        fullPage: true,
      });
    await page.reload();
    await expect(trigger).toHaveText("2 servings · Custom");
    await trigger.click();
    await editor.getByRole("button", { name: "Use plan default (4)" }).click();
    await expect(editor).toContainText("Following plan default (4)");
    await expect(
      page.getByRole("region", { name: "Shopping quantities" }),
    ).toContainText("2026-12-07: 400 g for 4");
    await page
      .getByRole("button", {
        name: "Change servings for Tomato pasta on 2026-12-08",
      })
      .click();
    await expect(
      page.getByRole("group", { name: /^Servings for/ }),
    ).toHaveCount(1);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });

test("failed writes restore the count, offer Retry, and enforce serving limits", async ({
  page,
}) => {
  await page.getByLabel("Simulate storage failure").check();
  await page
    .getByRole("button", {
      name: "Change servings for Tomato pasta on 2026-12-07",
    })
    .click();
  const editor = page.getByRole("group", {
    name: "Servings for Tomato pasta on 2026-12-07",
  });
  await editor.getByRole("button", { name: /Decrease/ }).click();
  await expect(editor.getByRole("alert")).toContainText("Previous amount kept");
  await expect(
    editor.getByRole("status", { name: /Serving count/ }),
  ).toHaveText("4");
  await page.getByLabel("Simulate storage failure").uncheck();
  await editor.getByRole("button", { name: "Retry" }).click();
  await expect(
    editor.getByRole("status", { name: /Serving count/ }),
  ).toHaveText("3");
  for (let i = 0; i < 2; i++) {
    await editor.getByRole("button", { name: /Decrease/ }).click();
    await expect(
      editor.getByRole("status", { name: /Serving count/ }),
    ).toHaveText(String(2 - i));
  }
  await expect(editor.getByRole("button", { name: /Decrease/ })).toBeDisabled();
  for (let i = 2; i <= 20; i++) {
    await editor.getByRole("button", { name: /Increase/ }).click();
    await expect(
      editor.getByRole("status", { name: /Serving count/ }),
    ).toHaveText(String(i));
  }
  await expect(editor.getByRole("button", { name: /Increase/ })).toBeDisabled();
});

test("the open control explains recipes that keep their original cooking quantities", async ({
  page,
}) => {
  await page.goto("https://meal-servings.fixture/?fixed-yield=1");
  await page
    .getByRole("button", {
      name: "Change servings for Tomato pasta on 2026-12-07",
    })
    .click();
  await expect(
    page.getByRole("group", {
      name: "Servings for Tomato pasta on 2026-12-07",
    }),
  ).toContainText(
    "This recipe keeps its original quantities (4 servings). It can’t be safely scaled.",
  );
});

test("tracks acknowledged per-meal edits and resets, excluding failed writes and opening the editor", async ({
  page,
}) => {
  const events = () => page.evaluate(() => window.featureEvents ?? []);
  await page
    .getByRole("button", {
      name: "Change servings for Tomato pasta on 2026-12-07",
    })
    .click();
  const editor = page.getByRole("group", {
    name: "Servings for Tomato pasta on 2026-12-07",
  });
  expect(await events()).toEqual([]);

  await page.getByLabel("Simulate storage failure").check();
  await editor.getByRole("button", { name: /Decrease/ }).click();
  await expect(editor.getByRole("alert")).toContainText("Previous amount kept");
  expect(await events()).toEqual([]);

  await page.getByLabel("Simulate storage failure").uncheck();
  await editor.getByRole("button", { name: "Retry" }).click();
  await expect
    .poll(events)
    .toEqual([
      { name: "meal_servings_changed", properties: { servings_override: 3 } },
    ]);
  await editor.getByRole("button", { name: "Use plan default (4)" }).click();
  await editor.getByRole("button", { name: "Done", exact: true }).click();
  await expect.poll(events).toEqual([
    { name: "meal_servings_changed", properties: { servings_override: 3 } },
    { name: "meal_servings_changed", properties: { servings_override: null } },
  ]);
  await page
    .getByRole("button", {
      name: "Change servings for Tomato pasta on 2026-12-07",
    })
    .click();
  await editor.getByRole("button", { name: /Decrease/ }).click();
  await editor.getByRole("button", { name: /Decrease/ }).click();
  await editor.getByRole("button", { name: "Done", exact: true }).click();
  await expect.poll(events).toEqual([
    { name: "meal_servings_changed", properties: { servings_override: 3 } },
    { name: "meal_servings_changed", properties: { servings_override: null } },
    { name: "meal_servings_changed", properties: { servings_override: 2 } },
  ]);
});
