import { expect, test } from "../helpers/fixture-test";
import {
  buildBrowserFixture,
  productionStylesheet,
} from "../helpers/browser-fixture";
import { createGuestDraft } from "../../src/lib/domain/guest-draft";
import path from "node:path";
test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
});
let javascript = "";
let stylesheet = "";
test.beforeAll(async () => {
  // Use the web build's actual Tailwind output so responsive assertions exercise
  // production layout, rather than an unstyled component harness.
  stylesheet = productionStylesheet();
  const fixture = path.resolve("tests/browser-fixtures/discovery");
  javascript = await buildBrowserFixture({
    define: {
      "process.env.NODE_ENV": JSON.stringify("production"),
      "process.env.NEXT_PUBLIC_POSTHOG_KEY": JSON.stringify(""),
      "process.env.NEXT_PUBLIC_CAPACITOR_BUILD": JSON.stringify("false"),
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
        "convex/react": path.join(fixture, "convex.ts"),
        "convex-helpers/react": path.join(fixture, "convex.ts"),
        "@clerk/react": path.join(fixture, "clerk.ts"),
        "next/image": path.resolve(
          "tests/browser-fixtures/catalogue-admin/next.tsx",
        ),
        "next/link": path.resolve(
          "tests/browser-fixtures/catalogue-admin/link.tsx",
        ),
      },
    },
    entry: path.join(fixture, "entry.tsx"),
    name: "DiscoveryFixture",
  });
});
test.beforeEach(async ({ page }) => {
  await page.route(
    /^https?:\/\/(discovery\.fixture|localhost:4317)\//,
    async (route) => {
      if (new URL(route.request().url()).pathname === "/app.js")
        await route.fulfill({
          contentType: "application/javascript",
          body: javascript,
        });
      else if (new URL(route.request().url()).pathname === "/app.css")
        await route.fulfill({ contentType: "text/css", body: stylesheet });
      else
        await route.fulfill({
          contentType: "text/html",
          body: '<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css"><style>:root{--font-dm-sans:Arial;--font-fraunces:Georgia}</style></head><body><div id="root"></div><script src="/app.js"></script></body></html>',
        });
    },
  );
});

const region = (page: import("@playwright/test").Page) =>
  page.getByRole("region", { name: "Meals you might like", exact: true });

test("native-style recipe listing retains one Load more control and appends batches", async ({
  page,
}) => {
  await page.goto("https://discovery.fixture/?surfaces&pagination");
  const listing = page
    .getByRole("heading", { name: "Ideas for you", exact: true })
    .locator("..")
    .locator("..");
  await expect(listing.getByRole("listitem")).toHaveCount(20);
  await expect(
    listing.getByRole("button", { name: "Load more", exact: true }),
  ).toHaveCount(1);
  await expect(
    page.getByRole("navigation", { name: "Recipe pages" }),
  ).toHaveCount(0);
  await listing.getByRole("button", { name: "Load more", exact: true }).click();
  await expect(listing.getByRole("listitem")).toHaveCount(40);
  const search = page.getByRole("textbox", {
    name: "Search recipes",
    exact: true,
  });
  await search.fill("Dinner");
  await page
    .getByRole("button", { name: "Clear recipe search", exact: true })
    .click();
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
});
const destinations = (page: import("@playwright/test").Page) =>
  region(page)
    .locator("li a")
    .evaluateAll((links) => links.map((a) => a.getAttribute("href")));

test("Home catalogue carousels use public web pages while the saved plan retains its private recipe link", async ({
  page,
}) => {
  await page.goto("https://discovery.fixture/?full");
  for (const name of ["Latest recipes", "Meals you might like"]) {
    const carousel = page.getByRole("region", { name, exact: true });
    await expect(carousel.getByRole("listitem").first()).toBeVisible();
    const hrefs = await carousel
      .locator("li a")
      .evaluateAll((links) => links.map((link) => link.getAttribute("href")));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) expect(href).toMatch(/^\/recipes\/meal-\d+$/);
  }
  const planRecipe = page
    .getByRole("region", { name: "Meals in your plan" })
    .getByRole("link", { name: "View recipe", exact: true });
  await expect(planRecipe).toHaveAttribute(
    "href",
    /\/recipes\/view\?recipeId=planned-recipe&servings=\d+&planServings=\d+$/,
  );
});

test("personal saves and the selected household plan are excluded; cards stay put until the next visit", async ({
  page,
}) => {
  await page.goto("https://discovery.fixture/");
  await expect(region(page).getByRole("listitem")).toHaveCount(6);
  const links = await destinations(page);
  expect(links).not.toContain("/recipes/meal-0");
  expect(links).not.toContain("/recipes/meal-2");
  const card = region(page).getByRole("listitem").first();
  const heart = card.getByRole("button");
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  expect(await destinations(page)).toEqual(links);
  expect(
    await page.evaluate(() =>
      sessionStorage.getItem("fixture:discovery-requests"),
    ),
  ).toBe("1");
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "false");
  expect(await destinations(page)).toEqual(links);
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Leave Home" }).click();
  await page.getByRole("button", { name: "Return Home" }).click();
  await expect(region(page).getByRole("listitem")).toHaveCount(6);
  expect(await destinations(page)).not.toContain(links[0]);
  expect(page.url()).toBe("https://discovery.fixture/");
});

test("switching spaces resets discovery and excludes the new space's plan", async ({
  page,
}) => {
  await page.goto("https://discovery.fixture/");
  await expect(region(page).getByRole("listitem")).toHaveCount(6);
  await page.getByRole("button", { name: "Private space" }).click();
  await expect(region(page).getByRole("listitem")).toHaveCount(6);
  expect(await destinations(page)).not.toContain("/recipes/meal-3");
  expect(await destinations(page)).not.toContain("/recipes/meal-0");
});

test("failed saves stay unsaved and can be retried", async ({ page }) => {
  await page.goto("https://discovery.fixture/");
  const heart = region(page).getByRole("listitem").first().getByRole("button");
  await expect(heart).toBeVisible();
  await page.evaluate(() =>
    sessionStorage.setItem("fixture:fail-save", "true"),
  );
  const before = await destinations(page);
  await heart.click();
  await expect(
    page.getByText("Foodedo couldn’t update this saved recipe. Try again."),
  ).toBeVisible();
  await expect(page.getByText("Recipe saved", { exact: true })).toHaveCount(0);
  await expect(heart).toHaveAttribute("aria-pressed", "false");
  expect(await destinations(page)).toEqual(before);
  await page.evaluate(() => sessionStorage.removeItem("fixture:fail-save"));
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Recipe saved", { exact: true })).toBeVisible();
});

for (const web of [false, true]) {
  test(`first-save confirmation opens unfiltered Saved on ${web ? "web" : "native"}`, async ({
    page,
  }) => {
    await page.goto(
      `https://discovery.fixture/recipes?surfaces${web ? "&web" : ""}&q=chicken&quick=1&sort=quickest`,
    );
    const search = page.getByRole("textbox", { name: "Search recipes" });
    if (!web) {
      // Native refinements are local UI state, not URL query parameters.
      await search.fill("chicken");
      await page
        .getByRole("button", { name: "Under 30 min", exact: true })
        .click();
    }
    await expect(search).toHaveValue("chicken");
    const headerHeart = page
      .getByRole("region", { name: "Recipe header" })
      .getByRole("button", { name: /^(Unsave|Save) Dinner 1$/ });
    await page.evaluate(() =>
      sessionStorage.setItem("fixture:save-delay", "600"),
    );
    await headerHeart.click();
    await expect(page.getByText("Recipe saved", { exact: true })).toHaveCount(
      0,
    );
    await expect(
      page.getByText("Find it in Recipes → ♥ Saved.", { exact: true }),
    ).toBeVisible();
    await expect(headerHeart).toBeFocused();
    const action = page.getByRole("button", {
      name: "View saved",
      exact: true,
    });
    const bounds = await action.boundingBox();
    expect(bounds!.height).toBeGreaterThanOrEqual(44);
    expect(bounds!.width).toBeGreaterThanOrEqual(44);
    expect(bounds!.y + bounds!.height).toBeLessThan(844 - 60);
    await expect(
      page.locator("[data-sonner-toaster]").locator(".."),
    ).toHaveAttribute("aria-live", "polite");
    await page.evaluate(() => window.scrollTo(0, 400));
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(0);
    await action.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(
      "https://discovery.fixture/recipes?scope=Saved",
    );
    await expect(search).toHaveValue("");
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    const saved = page.getByRole("button", { name: "Saved", exact: true });
    await expect(saved).toHaveAttribute("aria-pressed", "true");
    await expect(saved.locator('svg[aria-hidden="true"]')).toHaveCount(1);
    await expect(saved).toHaveCSS("column-gap", "6px");
    await expect(
      page.getByRole("button", { name: "Under 30 min", exact: true }),
    ).toHaveAttribute("aria-pressed", "false");
    await expect(
      page
        .getByRole("heading", { name: "Saved favourites", exact: true })
        .locator("../..")
        .getByRole("link", { name: /Dinner 1/ }),
    ).toBeVisible();
  });
}

test("save confirmation disappears on unsave and does not repeat after reload", async ({
  page,
}) => {
  await page.goto("https://discovery.fixture/recipes?surfaces");
  const heart = page
    .getByRole("region", { name: "Recipe header" })
    .getByRole("button", { name: /^(Unsave|Save) Dinner 1$/ });
  await heart.click();
  await expect(page.getByText("Recipe saved", { exact: true })).toBeVisible();
  await heart.click();
  await expect(page.getByText("Recipe saved", { exact: true })).toBeHidden();
  await page.reload();
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(() =>
      page.evaluate(() => sessionStorage.getItem("fixture:pending-saves")),
    )
    .toBe("0");
  await expect(page.getByText("Recipe saved", { exact: true })).toHaveCount(0);
});

test("late save completions do not announce success after an account change or reversal", async ({
  page,
}) => {
  await page.goto("https://discovery.fixture/recipes?surfaces");
  await page.evaluate(() =>
    sessionStorage.setItem("fixture:save-delay", "700"),
  );
  const heart = page
    .getByRole("region", { name: "Recipe header" })
    .getByRole("button", { name: /^(Unsave|Save) Dinner 1$/ });
  await heart.click();
  await heart.click();
  await expect
    .poll(() =>
      page.evaluate(() => sessionStorage.getItem("fixture:pending-saves")),
    )
    .toBe("0");
  await expect(page.getByText("Recipe saved", { exact: true })).toHaveCount(0);
  await page.evaluate(() =>
    sessionStorage.removeItem("fixture:save-confirmation:fixture-alice"),
  );
  await heart.click();
  await page.evaluate(() => {
    sessionStorage.setItem("fixture:identity", "fixture-bob");
    dispatchEvent(new Event("fixture:auth-change"));
  });
  await expect
    .poll(() =>
      page.evaluate(() => sessionStorage.getItem("fixture:pending-saves")),
    )
    .toBe("0");
  await expect(page.getByText("Recipe saved", { exact: true })).toHaveCount(0);
});

test("discovery hearts update before the server and roll back failed saves without a spinner", async ({
  page,
}) => {
  await page.goto("https://discovery.fixture/");
  await page.evaluate(() => {
    sessionStorage.setItem("fixture:save-delay", "800");
    sessionStorage.setItem("fixture:fail-save", "true");
  });
  const heart = region(page).getByRole("listitem").first().getByRole("button");
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await expect(heart).toBeEnabled();
  await expect(heart).not.toHaveAttribute("aria-busy", "true");
  await expect(
    page.getByText("Foodedo couldn’t update this saved recipe. Try again."),
  ).toBeVisible();
  await expect(heart).toHaveAttribute("aria-pressed", "false");
});

for (const bookmarkOnly of [false, true])
  test(`listing and header hearts stay in sync with ${bookmarkOnly ? "bookmark-only" : "legacy"} memberships`, async ({
    page,
  }) => {
    await page.goto(
      `https://discovery.fixture/?surfaces${bookmarkOnly ? "&bookmarks" : ""}`,
    );
    await page.evaluate(() =>
      sessionStorage.setItem("fixture:save-delay", "600"),
    );
    const header = page.getByRole("region", { name: "Recipe header" });
    const headerHeart = header.getByRole("button", {
      name: /^(Unsave|Save) Dinner 1$/,
    });
    const grid = page
      .getByRole("heading", { name: "Ideas for you", exact: true })
      .locator("..")
      .locator("..");
    const gridHeart = grid.getByRole("button", {
      name: /^(Unsave|Save) Dinner 1$/,
    });
    await headerHeart.click();
    await expect(gridHeart).toHaveAttribute("aria-pressed", "true");
    expect(
      await page.evaluate(() =>
        JSON.parse(sessionStorage.getItem("fixture:saved") ?? "[]"),
      ),
    ).not.toContain("meal-1");
    await gridHeart.click();
    await expect(headerHeart).toHaveAttribute("aria-pressed", "false");
    await headerHeart.click();
    await expect(gridHeart).toHaveAttribute("aria-pressed", "true");
    await expect
      .poll(() =>
        page.evaluate(() =>
          JSON.parse(sessionStorage.getItem("fixture:saved") ?? "[]"),
        ),
      )
      .toContain("meal-1");
    // Wait for all three queued requests, then verify rollback of a failed unsave.
    await expect
      .poll(() =>
        page.evaluate(() => sessionStorage.getItem("fixture:pending-saves")),
      )
      .toBe("0");
    await page.evaluate(() =>
      sessionStorage.setItem("fixture:fail-save", "true"),
    );
    await gridHeart.click();
    await expect(headerHeart).toHaveAttribute("aria-pressed", "false");
    await expect(gridHeart).toBeEnabled();
    await expect(
      page.getByText("Foodedo couldn’t update this saved recipe. Try again."),
    ).toBeVisible();
    await expect(headerHeart).toHaveAttribute("aria-pressed", "true");
    await expect(gridHeart).toHaveAttribute("aria-pressed", "true");
  });

test("guest heart taps on mobile preserve save intent through sign-in", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("https://discovery.fixture/?role=guest&empty");
  const first = region(page).getByRole("listitem").first();
  const href = await first.getByRole("link").getAttribute("href");
  const heart = first.getByRole("button");
  const target = await heart.evaluate((button) => {
    const bounds = button.getBoundingClientRect();
    const extension = getComputedStyle(button, "::before");
    return {
      width:
        bounds.width - parseFloat(extension.left) - parseFloat(extension.right),
      height:
        bounds.height -
        parseFloat(extension.top) -
        parseFloat(extension.bottom),
    };
  });
  expect(target.width).toBeGreaterThanOrEqual(44);
  expect(target.height).toBeGreaterThanOrEqual(44);
  await first.getByRole("button").tap();
  await expect(
    page.getByRole("dialog", { name: "Sign in", exact: true }),
  ).toBeVisible();
  expect(page.url()).toBe("https://discovery.fixture/?role=guest&empty");
  await page.getByRole("button", { name: "Complete sign-in" }).click();
  const id = decodeURIComponent(
    new URL(href!, "https://discovery.fixture").pathname.slice(
      "/recipes/".length,
    ),
  );
  await expect
    .poll(() =>
      page.evaluate(() =>
        JSON.parse(sessionStorage.getItem("fixture:saved") ?? "[]"),
      ),
    )
    .toContain(id);
  await expect(
    page.getByText("Find it in Recipes → ♥ Saved.", { exact: true }),
  ).toBeVisible();
});

test("recipe carousels have hearts while the meal plan does not", async ({
  page,
}) => {
  await page.goto("https://discovery.fixture/?full");
  await expect(region(page).getByRole("listitem")).toHaveCount(6);
  await expect(
    region(page).getByRole("button", { name: /^Save / }),
  ).toHaveCount(6);
  const latest = page.getByRole("region", { name: "Latest recipes" });
  const rest = page.getByRole("region", { name: "Meals in your plan" });
  await expect(
    latest.getByRole("button", { name: /^(Save|Unsave) / }),
  ).toHaveCount(18);
  await expect(rest.getByRole("button", { name: /Save / })).toHaveCount(0);
  expect(
    await page
      .locator("main section[aria-labelledby]")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("aria-labelledby")),
      ),
  ).toEqual(
    expect.arrayContaining(["latest-recipes-heading", "discovery-heading"]),
  );
  const save = latest.getByRole("button", {
    name: "Save Dinner 1",
    exact: true,
  });
  await expect(save).toHaveCSS("width", "32px");
  await save.click();
  await expect(
    latest.getByRole("button", { name: "Unsave Dinner 1", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  const latestY = (await latest.boundingBox())!.y;
  expect((await region(page).boundingBox())!.y).toBeGreaterThan(latestY);
});

test("waits for saved recipes and hides discovery when the catalogue is exhausted", async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("fixture:saved"))
      sessionStorage.setItem("fixture:saved-loading", "true");
  });
  await page.goto("https://discovery.fixture/");
  await expect(region(page).getByRole("listitem")).toHaveCount(0);
  await expect(region(page).getByRole("status")).toBeVisible();
  await page.evaluate(() => {
    sessionStorage.removeItem("fixture:saved-loading");
    sessionStorage.setItem(
      "fixture:saved",
      JSON.stringify(Array.from({ length: 18 }, (_, i) => `meal-${i}`)),
    );
  });
  await page.goto("https://discovery.fixture/?empty");
  await expect(region(page)).toHaveCount(0);
});

test("guest discovery is stable across visits during the day and rotates the next day", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2030-11-01T12:00:00Z"));
  await page.goto("https://discovery.fixture/?role=guest&empty");
  await expect(region(page).getByRole("listitem")).toHaveCount(6);
  const first = await destinations(page);
  await page.getByRole("button", { name: "Leave Home" }).click();
  await page.getByRole("button", { name: "Return Home" }).click();
  await expect(region(page).getByRole("listitem")).toHaveCount(6);
  expect(await destinations(page)).toEqual(first);
  await page.clock.setFixedTime(new Date("2030-11-02T12:00:00Z"));
  // Crossing midnight does not rearrange the row while somebody is browsing.
  expect(await destinations(page)).toEqual(first);
  await page.getByRole("button", { name: "Leave Home" }).click();
  await page.getByRole("button", { name: "Return Home" }).click();
  await expect(region(page).getByRole("listitem")).toHaveCount(6);
  expect(await destinations(page)).not.toEqual(first);
});

test("guest discovery excludes an elapsed local draft without changing it", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2030-11-01T12:00:00Z"));
  await page.goto("https://discovery.fixture/?role=guest&empty");
  await expect(region(page).getByRole("listitem")).toHaveCount(6);
  const draft = createGuestDraft({
    planStartDate: "2030-10-01",
    planDays: 3,
    now: new Date("2030-11-01T12:00:00Z").getTime(),
    catalogueMeals: [0, 1, 2].map((index) => ({
      catalogueMealId: `meal-${index}`,
      catalogueVersion: 1,
    })),
  });
  await page.evaluate(async (draft) => {
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open("foodedo");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const transaction = db.transaction("guest-drafts", "readwrite");
        transaction.objectStore("guest-drafts").put(draft, "current");
        transaction.oncomplete = () => {
          db.close();
          resolve();
        };
        transaction.onerror = () => reject(transaction.error);
      };
    });
  }, draft);
  await page.reload();
  await expect(region(page).getByRole("listitem")).toHaveCount(6);
  const actual = await destinations(page);
  for (const choice of draft.mealChoices)
    expect(actual).not.toContain(`/recipes/${choice.catalogueMealId}`);
  const stored = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open("foodedo");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const request = db
            .transaction("guest-drafts", "readonly")
            .objectStore("guest-drafts")
            .get("current");
          request.onsuccess = () => {
            db.close();
            resolve(request.result);
          };
          request.onerror = () => reject(request.error);
        };
      }),
  );
  expect(stored).toEqual(draft);
});

test("a discovery request failure stays within the carousel and can be retried without reloading", async ({
  page,
}) => {
  await page.addInitScript(() =>
    sessionStorage.setItem("fixture:fail-discovery", "true"),
  );
  await page.goto("https://discovery.fixture/");
  await expect(
    region(page).getByText("Recipe suggestions are unavailable right now."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Leave Home" })).toBeVisible();
  await page.evaluate(() => {
    sessionStorage.removeItem("fixture:fail-discovery");
    document.body.dataset.retryMarker = "retained";
  });
  await region(page).getByRole("button", { name: "Try again" }).tap();
  await expect(region(page).getByRole("listitem")).toHaveCount(6);
  expect(await page.locator("body").getAttribute("data-retry-marker")).toBe(
    "retained",
  );
  expect(
    await page.evaluate(() =>
      sessionStorage.getItem("fixture:discovery-requests"),
    ),
  ).toBe("2");
});

test("switching spaces while discovery is loading cannot show the previous space's response", async ({
  page,
}) => {
  await page.addInitScript(() =>
    sessionStorage.setItem("fixture:delay-discovery", "true"),
  );
  await page.goto("https://discovery.fixture/");
  await expect
    .poll(() =>
      page.evaluate(() => sessionStorage.getItem("fixture:discovery-requests")),
    )
    .toBe("1");
  await page.getByRole("button", { name: "Private space" }).tap();
  await expect(region(page).getByRole("listitem")).toHaveCount(6);
  expect(await destinations(page)).not.toContain("/recipes/meal-3");
  expect(
    await page.evaluate(() =>
      sessionStorage.getItem("fixture:discovery-requests"),
    ),
  ).toBe("2");
});
