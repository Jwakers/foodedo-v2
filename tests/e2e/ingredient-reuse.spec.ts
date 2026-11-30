import { expect, test } from "../helpers/fixture-test";
import {
  buildBrowserFixture,
  productionStylesheet,
} from "../helpers/browser-fixture";
import path from "node:path";

let javascript = "";
let stylesheet = "";
test.beforeAll(async () => {
  stylesheet = productionStylesheet();
  javascript = await buildBrowserFixture({
    entry: path.resolve("tests/browser-fixtures/ingredient-reuse/entry.tsx"),
    name: "IngredientReuseFixture",
    define: { "process.env": JSON.stringify({ NODE_ENV: "production" }) },
    resolve: { alias: { "@": path.resolve("src") } },
  });
});
test.beforeEach(async ({ page }) => {
  await page.route("https://reuse.fixture/**", (route) => {
    const pathname = new URL(route.request().url()).pathname;
    return route.fulfill(
      pathname === "/app.js"
        ? { contentType: "application/javascript", body: javascript }
        : pathname === "/app.css"
          ? { contentType: "text/css", body: stylesheet }
          : {
              contentType: "text/html",
              body: '<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>',
            },
    );
  });
});

test("shared quantities are scaled, recipe names wrap, and closing returns focus to the plan", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("https://reuse.fixture/");
  const trigger = page.getByRole("button", {
    name: "See shared ingredients across your plan",
  });
  await trigger.click();
  const sheet = page.getByRole("dialog");
  await expect(
    sheet.getByRole("heading", { name: "Shared ingredients", exact: true }),
  ).toBeVisible();
  await expect(
    sheet.getByRole("heading", { name: "125 g spinach" }),
  ).toBeVisible();
  const recipe = sheet.getByRole("link", {
    name: /Chickpea, roasted red pepper and spinach curry/,
  });
  await expect(recipe).toBeVisible();
  await expect(recipe).toHaveAttribute("href", /servings=2/);
  await expect(recipe).toContainText("75 g spinach");
  await expect
    .poll(() =>
      sheet.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return rect.bottom <= innerHeight + 1 && rect.top >= 0;
      }),
    )
    .toBe(true);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const contentFits = await recipe.evaluate(
    (element) => element.scrollWidth <= element.clientWidth,
  );
  expect(contentFits).toBe(true);
  await page.screenshot({
    path: "/private/tmp/foodedo-ingredient-reuse-implementation.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Back to my plan" }).click();
  await expect(sheet).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await expect(
    page.getByText("Your meals stay here", { exact: false }),
  ).toBeVisible();
});

test("one meal removes the reuse explanation without blocking the plan", async ({
  page,
}) => {
  await page.goto("https://reuse.fixture/");
  await page.getByRole("button", { name: "One meal only" }).click();
  await expect(
    page.getByRole("button", {
      name: "See shared ingredients across your plan",
    }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Your week is ready" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Show both meals" }).click();
  await expect(
    page.getByRole("button", {
      name: "See shared ingredients across your plan",
    }),
  ).toBeVisible();
});

test("ingredient entry applies explicit choices, shows named leaf tags and discards cancelled edits", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("https://reuse.fixture/");
  const add = page.getByRole("button", { name: "Add ingredients to use" });
  await add.click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Search ingredients", { exact: true })
    .fill("spinach");
  await dialog.getByRole("button", { name: "Spinach", exact: true }).click();
  await expect(
    dialog.getByRole("button", { name: "Remove Spinach" }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Back", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await add.click();
  await expect(
    dialog.getByRole("button", { name: "Remove Spinach" }),
  ).toHaveCount(0);
  await dialog
    .getByLabel("Search ingredients", { exact: true })
    .fill("spinach");
  await dialog.getByRole("button", { name: "Spinach", exact: true }).click();
  await dialog
    .getByRole("button", { name: "Use these ingredients", exact: true })
    .click();
  await expect(dialog).not.toBeVisible();
  await expect(
    page.getByRole("list", { name: "Ingredients you said you have" }),
  ).toHaveCount(2);
  await expect(
    page.getByRole("list", { name: "Ingredients you said you have" }).first(),
  ).toContainText("Spinach");
  await expect(
    page.getByRole("button", { name: "Edit ingredients to use" }),
  ).toBeFocused();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Edit ingredients to use" }).click();
  await dialog
    .getByLabel("Search ingredients", { exact: true })
    .fill("zucchini");
  await expect(
    dialog.getByRole("button", { name: "Courgettes", exact: true }),
  ).toBeVisible();
  await dialog
    .getByLabel("Search ingredients", { exact: true })
    .fill("unobtainium");
  await expect(
    dialog.getByText("No ingredient found. Try a simpler name."),
  ).toBeVisible();
  const clearSearch = dialog.getByRole("button", {
    name: "Clear ingredient search",
  });
  const clearBounds = await clearSearch.boundingBox();
  expect(clearBounds?.width).toBeGreaterThanOrEqual(44);
  expect(clearBounds?.height).toBeGreaterThanOrEqual(44);
  await clearSearch.click();
  await expect(
    dialog.getByLabel("Search ingredients", { exact: true }),
  ).toHaveValue("");
  await expect(
    dialog.getByLabel("Search ingredients", { exact: true }),
  ).toBeFocused();
  await dialog
    .getByLabel("Search ingredients", { exact: true })
    .fill("unobtainium");
  await expect(
    dialog.getByRole("button", { name: "Use these ingredients", exact: true }),
  ).toBeEnabled();
  await page.screenshot({
    path: "/private/tmp/foodedo-ingredient-picker-implementation.png",
    fullPage: true,
  });
});
