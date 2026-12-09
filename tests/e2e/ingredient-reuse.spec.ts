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
    resolve: {
      alias: {
        "convex/react": path.resolve(
          "tests/browser-fixtures/ingredient-reuse/convex.ts",
        ),
        "@/features/auth/use-foodedo-auth": path.resolve(
          "tests/browser-fixtures/ingredient-reuse/auth.ts",
        ),
        "next/navigation": path.resolve(
          "tests/browser-fixtures/household/navigation.ts",
        ),
        "next/image": path.resolve(
          "tests/browser-fixtures/catalogue-admin/next.tsx",
        ),
        "@": path.resolve("src"),
      },
    },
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
  const recipe = sheet.getByRole("button", {
    name: /Chickpea, roasted red pepper and spinach curry/,
  });
  await expect(recipe).toBeVisible();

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
  await expect(dialog.locator("[data-drawer-stack-view]")).toHaveCount(0);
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

test("shared ingredients open an exact-version recipe preview and return to the same breakdown", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("https://reuse.fixture/");
  await page
    .getByRole("button", { name: "See shared ingredients across your plan" })
    .click();
  const drawer = page.getByRole("dialog");
  const source = drawer.getByRole("button", {
    name: /Chickpea, roasted red pepper and spinach curry/,
  });
  await source.click();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(
    drawer.getByRole("heading", {
      name: /Chickpea, roasted red pepper and spinach curry/,
    }),
  ).toBeVisible();
  await expect(
    drawer.getByText("Cook the planned ingredients together."),
  ).toBeVisible();
  await expect(drawer.getByText("75 g", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(() => window.recipePreviewRequests),
  ).toContainEqual({
    path: "catalogue:getMeal",
    args: { catalogueMealId: "curry", catalogueVersion: 1 },
  });
  await expect(
    drawer.getByRole("button", {
      name: /Swap in|Start cooking|Plan this meal/,
    }),
  ).toHaveCount(0);
  expect(page.url()).toBe("https://reuse.fixture/");
  await drawer.getByRole("button", { name: "Back", exact: true }).click();
  await expect(source).toBeFocused();
  await expect(
    drawer.getByRole("heading", { name: "125 g spinach" }),
  ).toBeVisible();
  await drawer.getByRole("button", { name: "Back to my plan" }).click();
  await page
    .getByRole("button", { name: "See shared ingredients across your plan" })
    .click();
  await expect(drawer.locator('[data-drawer-stack-view="recipe"]')).toHaveCount(
    0,
  );
});

test("saved shared-ingredient previews load the owned snapshot instead of the public recipe", async ({
  page,
}) => {
  await page.goto("https://reuse.fixture/?saved");
  await page
    .getByRole("button", { name: "See shared ingredients across your plan" })
    .click();
  const drawer = page.getByRole("dialog");
  await drawer
    .getByRole("button", {
      name: /Chickpea, roasted red pepper and spinach curry/,
    })
    .click();
  await expect(drawer.getByText("Saved snapshot instructions.")).toBeVisible();
  const requests = await page.evaluate(() => window.recipePreviewRequests);
  expect(requests).toContainEqual({
    path: "recipes:getMine",
    args: { recipeId: "saved-2026-11-01" },
  });
  expect(requests.some((request) => request.path === "catalogue:getMeal")).toBe(
    false,
  );
});

for (const mode of ["loading", "missing"]) {
  test(`shared-ingredient preview can return safely when the recipe is ${mode}`, async ({
    page,
  }) => {
    await page.goto(`https://reuse.fixture/?preview=${mode}`);
    await page
      .getByRole("button", { name: "See shared ingredients across your plan" })
      .click();
    const drawer = page.getByRole("dialog");
    const source = drawer.getByRole("button", {
      name: /Chickpea, roasted red pepper and spinach curry/,
    });
    await source.click();
    await expect(drawer.getByRole("status")).toContainText(
      mode === "loading" ? "Loading recipe" : "no longer available",
    );
    await drawer.getByRole("button", { name: "Back", exact: true }).click();
    await expect(source).toBeFocused();
    await expect(
      drawer.getByRole("heading", { name: "Shared ingredients", exact: true }),
    ).toBeVisible();
  });
}

test("returning from a recipe preserves a long ingredient breakdown's scroll position", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("https://reuse.fixture/?many");
  await page
    .getByRole("button", { name: "See shared ingredients across your plan" })
    .click();
  const drawer = page.getByRole("dialog");
  const breakdown = drawer.locator('[data-drawer-stack-view="breakdown"]');
  const body = breakdown.locator(":scope > .overflow-y-auto");
  await body.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  expect(await body.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  // Capture the position at navigation, after the browser scrolls the clicked row into view.
  await body.evaluate((node) =>
    node.addEventListener(
      "click",
      () => {
        node.dataset.previewScrollTop = String(node.scrollTop);
      },
      { once: true },
    ),
  );
  const source = drawer.getByRole("button", { name: /Pasta primavera/ }).last();
  await source.click();
  await expect(
    drawer.getByRole("heading", { name: "Pasta primavera", exact: true }),
  ).toBeVisible();
  await drawer.getByRole("button", { name: "Back", exact: true }).click();
  await expect(source).toBeFocused();
  const position = Number(await body.getAttribute("data-preview-scroll-top"));
  expect(position).toBeGreaterThan(0);
  expect(await body.evaluate((node) => node.scrollTop)).toBe(position);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("Alfredo and peri-peri wraps show chicken as one shared ingredient", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("https://reuse.fixture/?chicken");
  await page
    .getByRole("button", { name: "See shared ingredients across your plan" })
    .click();
  const drawer = page.getByRole("dialog");
  await expect(
    drawer.getByRole("heading", { name: "500 g chicken breasts", exact: true }),
  ).toBeVisible();
  await expect(
    drawer.getByRole("button", { name: /Chicken Alfredo Pasta/ }),
  ).toContainText("200 g chicken breasts");
  await expect(
    drawer.getByRole("button", { name: /Peri-Peri Chicken Wraps/ }),
  ).toContainText("300 g chicken breasts");
});
