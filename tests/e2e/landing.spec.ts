import { expect, test } from "@playwright/test";

/** The front door asks one question; shoppers and brands then each get their own page and their own menu. */
test("the front door asks, and each answer opens its own landing page", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Are you here to shop or to sell?");
  await expect(page.getByText("You were here last time")).toHaveCount(0);

  await page.getByRole("link", { name: /I want to shop/ }).locator(".doors-button").click();
  await expect(page).toHaveURL(/\/shop$/);
  const menu = page.getByRole("navigation", { name: "Main" });
  await expect(menu.getByRole("link", { name: "Catalog" })).toHaveAttribute("href", "/catalog");
  await expect(menu.getByRole("button", { name: /^Cart/ })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Prices" })).toHaveCount(0);

  // The door taken last time is marked, and the other one still opens.
  await page.goBack();
  await expect(page.getByRole("link", { name: /You were here last time.*I want to shop/ })).toBeVisible();
  await page.getByRole("link", { name: /I want to sell/ }).locator(".doors-button").click();
  await expect(page).toHaveURL(/\/sell$/);
  await expect(menu.getByRole("link", { name: "Prices" })).toHaveAttribute("href", "/sell#prices");
  await expect(menu.getByRole("button", { name: /^Cart/ })).toHaveCount(0);
  await menu.getByRole("link", { name: "Go shopping" }).click();
  await expect(page).toHaveURL(/\/shop$/);
});

test("each landing page speaks to its own visitor only", async ({ page }) => {
  await page.goto("/shop");
  const shopper = page.getByRole("main");
  await expect(shopper.getByRole("link", { name: "Shop pet products" })).toBeVisible();
  await expect(shopper.locator('a[href^="/rent-a-shop"]')).toHaveCount(0);
  await expect(shopper).not.toContainText(/rent (a|this|one)|free trial|for your brand/i);

  await page.goto("/sell");
  const brand = page.getByRole("main");
  await expect(brand.getByRole("heading", { level: 1 })).toContainText("7 days free");
  await expect(brand.getByRole("heading", { name: /A shop for about €0\.67 a day/ })).toBeVisible();
  await expect(brand.locator('a[href^="/catalog"]')).toHaveCount(0);
});

test("a shop picked from above on the sellers' page leads to its booking", async ({ page }) => {
  await page.goto("/sell");
  await page.locator("#shops").scrollIntoViewIfNeeded();
  // The picture itself is for mouse and touch; the same shops are a list on the booking page.
  await page.locator("#shops svg polygon").last().dispatchEvent("click");
  const book = page.locator("#shops").getByRole("link", { name: "Rent this shop" });
  await expect(book).toHaveAttribute("href", /^\/rent-a-shop\?shop=shop-\d+#book$/);
  await book.click();
  await expect(page).toHaveURL(/\/rent-a-shop\?shop=shop-\d+/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Book your shop");
});

test("without motion, and in both phone positions, both doors can be read and reached", async ({ browser }) => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 320, height: 568 }, { width: 820, height: 1180 }]) {
    const ctx = await browser.newContext({ viewport, reducedMotion: "reduce", hasTouch: true });
    const page = await ctx.newPage();
    await page.goto("/");
    const label = `${viewport.width}x${viewport.height}`;
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), label).toBeLessThanOrEqual(0);
    for (const name of [/I want to shop/, /I want to sell/]) {
      const button = page.getByRole("link", { name }).locator(".doors-button");
      const box = (await button.boundingBox())!;
      expect(box.x, label).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, label).toBeLessThanOrEqual(viewport.width);
      expect(box.y + box.height, label).toBeLessThanOrEqual(viewport.height);
    }
    await page.getByRole("link", { name: /I want to sell/ }).locator(".doors-button").click();
    await expect(page).toHaveURL(/\/sell$/);
    await ctx.close();
  }
});
