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
    entry: path.resolve("tests/browser-fixtures/cook-ingredients/entry.tsx"),
    name: "CookIngredientsFixture",
    define: {
      "process.env.NODE_ENV": JSON.stringify("production"),
      "process.env.NEXT_PUBLIC_CAPACITOR_BUILD": JSON.stringify("false"),
      "process.env": "{}",
    },
    resolve: {
      alias: {
        "@": path.resolve("src"),
        "next/navigation": path.resolve(
          "tests/browser-fixtures/cook-ingredients/navigation.ts",
        ),
        "next/image": path.resolve(
          "tests/browser-fixtures/catalogue-admin/next.tsx",
        ),
      },
    },
  });
});
test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("https://cook.fixture/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    await route.fulfill(
      pathname === "/app.js"
        ? { contentType: "application/javascript", body: javascript }
        : pathname === "/app.css"
          ? { contentType: "text/css", body: stylesheet }
          : {
              contentType: "text/html",
              body: '<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css"><style>:root{--font-dm-sans:Arial;--font-fraunces:Georgia}</style></head><body><div id="root"></div><script src="/app.js"></script></body></html>',
            },
    );
  });
});

test("Cook shows scaled amounts and notes through navigation while timers keep running", async ({
  page,
}, testInfo) => {
  await page.goto("https://cook.fixture/");
  await page.getByRole("button", { name: "I’m ready, start cooking" }).click();
  const ingredients = page.getByRole("region", {
    name: "Ingredients for this step",
  });
  await expect(ingredients).toContainText("2 onions");
  await expect(ingredients).toContainText("finely chopped");
  await expect(ingredients).toContainText("1 tsp ground coriander");
  await expect(page.locator("mark")).toHaveText(["onion", "ground coriander"]);
  await expect(page.locator("body")).toHaveJSProperty("scrollWidth", 390);
  await page.screenshot({
    path: testInfo.outputPath("cook-ingredients-mobile.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: /Start 0:30 timer/ }).click();
  await page.getByRole("button", { name: "Next step" }).click();
  await expect(ingredients).toContainText("4 tbsp olive oil");
  await expect(ingredients).toContainText(
    "Quantities shown are recipe totals.",
  );
  await page.getByRole("button", { name: "Show ingredients" }).click();
  await expect(
    page.getByRole("heading", { name: "Ingredients", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Back to cooking" }).click();
  await expect(page.getByText("Step 2 of 3")).toBeVisible();
  await page.getByRole("button", { name: "Simulate backend update" }).click();
  await expect(page.getByText("Step 2 of 3")).toBeVisible();
  await expect(page.getByText("changed after cook started")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Next step" }).click();
  await expect(ingredients).toHaveCount(0);
  await expect(page.locator("mark")).toHaveCount(0);
});

test("Cook keeps ambiguous spice amounts out of the confirmed list", async ({
  page,
}) => {
  await page.goto("https://cook.fixture/?ambiguous=1");
  await page.getByRole("button", { name: "I’m ready, start cooking" }).click();
  await expect(
    page.getByRole("region", { name: "Ingredients for this step" }),
  ).toHaveCount(0);
  await expect(page.locator("mark")).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Ingredient reference" }),
  ).toHaveCount(0);
  await expect(
    page.getByText("Add coriander and fry for 30 seconds."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Show ingredients" }).click();
  await expect(
    page.getByRole("heading", { name: "Ingredients", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("ground coriander", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("fresh coriander", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("roughly chopped", { exact: true }),
  ).toBeVisible();
});

test("Cook renders authored short references and component-specific amounts after serving scaling", async ({
  page,
}) => {
  await page.goto("https://cook.fixture/?authored=1");
  await page.getByRole("button", { name: "I’m ready, start cooking" }).click();
  await expect(page.locator("mark")).toHaveText(["sugar"]);
  await page.getByRole("button", { name: "sugar", exact: true }).click();
  await expect(page.getByRole("tooltip")).toContainText(
    "10 g light brown sugar",
  );
  await expect(page.getByRole("tooltip")).toContainText("for the quick pickle");
  await page.getByRole("button", { name: "Next step" }).click();
  await expect(page.locator("mark")).toHaveText([
    "panko",
    "fish sauce",
    "sugar",
  ]);
  await page.getByRole("button", { name: "fish sauce", exact: true }).click();
  await expect(page.getByRole("tooltip")).toContainText("30 ml fish sauce");
  await expect(page.getByRole("tooltip")).toContainText("for the meatballs");
  await page.getByRole("button", { name: "Next step" }).click();
  await expect(page.locator("mark")).toHaveText([
    "fish sauce",
    "lime juice",
    "sugar",
    "sugar",
  ]);
  await page.getByRole("button", { name: "fish sauce", exact: true }).click();
  await expect(page.getByRole("tooltip")).toContainText("60 ml fish sauce");
  await expect(page.getByRole("tooltip")).toContainText("for the dressing");
  await page.getByRole("button", { name: "sugar", exact: true }).last().click();
  await expect(page.getByRole("tooltip")).toContainText(
    "40 g light brown sugar",
  );
});

test("ingredient popovers show scaled quantities and dismiss without changing the step", async ({
  page,
}, testInfo) => {
  await page.goto("https://cook.fixture/");
  await page.getByRole("button", { name: "I’m ready, start cooking" }).click();
  const onion = page.getByRole("button", { name: "onion", exact: true });
  const tooltip = page.getByRole("tooltip");
  await onion.click();
  await expect(tooltip).toContainText("2 onions");
  await expect(tooltip).toContainText("finely chopped");
  await expect(onion).toHaveAttribute("aria-expanded", "true");
  const bounds = await tooltip.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(12);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(378);
  expect(bounds!.y).toBeGreaterThanOrEqual(12);
  await page.screenshot({
    path: testInfo.outputPath("ingredient-popover-mobile.png"),
  });
  await onion.click();
  await expect(tooltip).toHaveCount(0);
  await onion.focus();
  await page.keyboard.press("Enter");
  await expect(tooltip).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tooltip).toHaveCount(0);
  await expect(onion).toBeFocused();
  await onion.click();
  await page
    .getByRole("button", { name: "ground coriander", exact: true })
    .click();
  await expect(tooltip).toHaveCount(1);
  await expect(tooltip).toContainText("1 tsp ground coriander");
  await page.getByText("Step 1 of 3").click();
  await expect(tooltip).toHaveCount(0);
  await onion.click();
  await page.getByRole("button", { name: "Next step" }).click();
  await expect(tooltip).toHaveCount(0);
  await page.getByRole("button", { name: "oil", exact: true }).click();
  await expect(tooltip).toContainText("4 tbsp olive oil");
  await expect(tooltip).toContainText("Recipe total");
  await page.getByRole("button", { name: "Show ingredients" }).click();
  await expect(tooltip).toHaveCount(0);
  await page.getByRole("button", { name: "Back to cooking" }).click();
  await expect(page.getByText("Step 2 of 3")).toBeVisible();
});

for (const width of [390, 1280])
  test(`ingredients header stays visible while scrolling at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.goto("https://cook.fixture/?long");
    await page
      .getByRole("button", { name: "I’m ready, start cooking" })
      .click();
    await page.getByRole("button", { name: "Show ingredients" }).click();
    const heading = page.getByRole("heading", {
      name: "Ingredients",
      exact: true,
    });
    const header = heading.locator("..");
    await page
      .getByText("extra ingredient 30", { exact: true })
      .scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(500);
    expect((await header.boundingBox())!.y).toBeCloseTo(0, 0);
    await expect(heading).toBeInViewport();
    await expect(header).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await page.getByRole("button", { name: "Back to cooking" }).click();
    await expect(page.getByText("Step 1 of 3")).toBeVisible();
  });
