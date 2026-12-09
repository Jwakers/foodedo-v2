import { expect, test } from "../helpers/fixture-test";
import {
  buildBrowserFixture,
  productionStylesheet,
} from "../helpers/browser-fixture";
import path from "node:path";
let javascript = "",
  stylesheet = "";
test.beforeAll(async () => {
  stylesheet = productionStylesheet();
  const root = path.resolve("tests/browser-fixtures/ingredient-shopping");
  javascript = await buildBrowserFixture({
    entry: path.join(root, "entry.tsx"),
    name: "IngredientShoppingFixture",
    define: {
      "process.env.NODE_ENV": JSON.stringify("production"),
      "process.env": "{}",
    },
    resolve: {
      alias: {
        "./use-shopping-list-selection": path.join(root, "selection.ts"),
        "./use-shopping-list-preparation": path.join(root, "preparation.ts"),
        "./household-context": path.join(root, "household.ts"),
        "@/features/shop/use-shopping-list-selection": path.join(
          root,
          "selection.ts",
        ),
        "@/features/shop/use-shopping-list-preparation": path.join(
          root,
          "preparation.ts",
        ),
        "@/features/household/household-context": path.join(
          root,
          "household.ts",
        ),
        "convex/react": path.join(root, "convex.ts"),
        "@/features/auth/use-foodedo-auth": path.join(root, "auth.ts"),
        "next/navigation": path.resolve(
          "tests/browser-fixtures/household/navigation.ts",
        ),
        "next/image": path.resolve(
          "tests/browser-fixtures/catalogue-admin/next.tsx",
        ),
        "next/link": path.resolve(
          "tests/browser-fixtures/catalogue-admin/link.tsx",
        ),
        "@": path.resolve("src"),
      },
    },
  });
});
test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.route("https://ingredient-shopping.fixture/**", (route) => {
    const pathname = new URL(route.request().url()).pathname;
    return route.fulfill(
      pathname === "/app.js"
        ? { contentType: "application/javascript", body: javascript }
        : pathname === "/app.css"
          ? { contentType: "text/css", body: stylesheet }
          : {
              contentType: "text/html",
              body: '<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>',
            },
    );
  });
  await page.goto("https://ingredient-shopping.fixture/");
});
test("on-hand ingredients keep normal checkboxes, full amounts and only between-row dividers", async ({
  page,
}) => {
  const section = page.getByRole("region", { name: "You said you have" });
  await expect(section).toBeVisible();
  await expect(section).toContainText("250 g needed");
  await expect(section.getByRole("checkbox")).toHaveCount(2);
  const rows = section.locator("ul > li");
  expect(
    await rows
      .first()
      .evaluate((row) => getComputedStyle(row).borderBottomWidth),
  ).toBe("1px");
  expect(
    await rows
      .last()
      .evaluate((row) => getComputedStyle(row).borderBottomWidth),
  ).toBe("0px");
  await section.locator("label").first().click();
  await expect(page.getByText("1 of 3 picked up")).toBeVisible();
  await page.getByRole("button", { name: "Hide checked", exact: true }).click();
  await expect(section.getByRole("checkbox")).toHaveCount(1);
  expect(
    await section
      .locator("ul > li")
      .first()
      .evaluate((row) => getComputedStyle(row).borderBottomWidth),
  ).toBe("0px");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "/private/tmp/foodedo-ingredient-shopping-implementation.png",
    fullPage: true,
  });
});
for (const reducedMotion of ["no-preference", "reduce"] as const)
  test(`removal waits for the drawer to close and preserves Undo (${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    const section = page.getByRole("region", { name: "You said you have" });
    await section
      .getByRole("button", { name: /View details for 250 g spinach/ })
      .click();
    const drawer = page.getByRole("dialog");
    await expect(drawer.getByText(/full recipe amounts/)).toBeVisible();
    await expect(
      drawer.getByRole("button", { name: /Chickpea curry/ }),
    ).toBeVisible();
    await expect(drawer).toHaveCSS(
      "transform",
      /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/,
    );
    await page.evaluate(() => {
      const root = document.documentElement;
      root.dataset.toastDrawerOverlap = "false";
      const observer = new MutationObserver(() => {
        const drawer = document.querySelector('[role="dialog"]');
        if (drawer?.getAttribute("data-state") === "closed") {
          root.dataset.closingContent = drawer.textContent?.includes(
            "250 g spinach",
          )
            ? "retained"
            : "missing";
        }
        if (drawer && document.querySelector("[data-sonner-toast]"))
          root.dataset.toastDrawerOverlap = "true";
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["data-state"],
      });
    });
    await drawer
      .getByRole("button", { name: "Remove from list", exact: true })
      .click();
    await expect(drawer).not.toBeVisible();
    await expect(section.getByRole("checkbox")).toHaveCount(1);
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    await expect(undo).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute(
      "data-toast-drawer-overlap",
      "false",
    );
    await expect(page.locator("html")).toHaveAttribute(
      "data-closing-content",
      "retained",
    );
    await undo.click();
    await expect(section.getByRole("checkbox")).toHaveCount(2);
    await expect(section).toContainText("250 g needed");
  });

test("shopping source previews keep the household snapshot and plan servings without changing Shopping", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: /View details for 250 g spinach/ })
    .click();
  const drawer = page.getByRole("dialog");
  const source = drawer.getByRole("button", { name: /Chickpea curry/ });
  await source.click();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(
    drawer.getByRole("heading", { name: "Chickpea curry", exact: true }),
  ).toBeVisible();
  await expect(
    drawer.getByText("From your household week", { exact: true }),
  ).toBeVisible();
  await expect(
    drawer.getByText("Use the household recipe snapshot."),
  ).toBeVisible();
  await expect(drawer.getByText("250 g", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(() => window.recipePreviewRequests),
  ).toContainEqual({ path: "recipes:getMine", args: { recipeId: "recipe-1" } });
  await expect(
    drawer.getByRole("button", {
      name: /Swap in|Start cooking|Plan this meal|Remove from list/,
    }),
  ).toHaveCount(0);
  expect(page.url()).toBe("https://ingredient-shopping.fixture/");
  await drawer.getByRole("button", { name: "Back", exact: true }).click();
  await expect(source).toBeFocused();
  await expect(
    drawer.getByRole("button", { name: "Remove from list", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).not.toBeVisible();
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(0);
});

test("removal errors also appear after the drawer closes", async ({ page }) => {
  await page.goto("https://ingredient-shopping.fixture/?remove-fails");
  await page
    .getByRole("button", { name: /View details for 250 g spinach/ })
    .click();
  const drawer = page.getByRole("dialog");
  await expect(drawer).toHaveCSS(
    "transform",
    /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/,
  );
  await page.evaluate(() => {
    document.documentElement.dataset.toastDrawerOverlap = "false";
    new MutationObserver(() => {
      if (
        document.querySelector('[role="dialog"]') &&
        document.querySelector("[data-sonner-toast]")
      )
        document.documentElement.dataset.toastDrawerOverlap = "true";
    }).observe(document.body, { childList: true, subtree: true });
  });
  await drawer
    .getByRole("button", { name: "Remove from list", exact: true })
    .click();
  await expect(
    page.getByText("That item couldn’t be removed. Try again.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(drawer).toBeHidden();
  await expect(page.locator("html")).toHaveAttribute(
    "data-toast-drawer-overlap",
    "false",
  );
  await expect(
    page
      .getByRole("region", { name: "You said you have" })
      .getByRole("checkbox"),
  ).toHaveCount(2);
});
