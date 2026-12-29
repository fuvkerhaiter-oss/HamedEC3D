import { expect, test, type Page } from "@playwright/test";
import { ASSETS } from "../../src/features/store3d/assets/registry";

/** Collect uncaught page errors and console errors (ignoring known-noisy WebGL driver warnings). */
function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const text = m.text();
    if (/GPU stall|GL_|WebGL: |swiftshader|Automatic fallback to software WebGL/i.test(text)) return;
    errors.push(`console: ${text}`);
  });
  return errors;
}

test("shoppers' page links to the store and the catalog", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/shop");
  // The headline says what the store sells; shopping the catalog comes first, the 3D store is optional.
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/\bpet/i);
  await expect(page.getByRole("main").getByRole("link", { name: "Shop pet products" }).first()).toHaveAttribute("href", /^(#in-stock|\/catalog)$/);
  const enter = page.getByRole("main").getByRole("link", { name: "Enter the store" });
  await expect(enter.first()).toBeVisible();
  for (const link of await enter.all()) await expect(link).toHaveAttribute("href", "/store");
  await expect(page.getByRole("link", { name: "Browse the catalog" }).first()).toHaveAttribute("href", "/catalog");
  expect(errors).toEqual([]);
});

test("catalog: add to cart is priced by the server (client sends ids + quantities only)", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/catalog");
  const addButtons = page.getByRole("button", { name: "Add to cart" });
  await expect(addButtons.first()).toBeVisible();

  await addButtons.first().click();
  await expect(page.getByRole("button", { name: /^Cart 1 item/ }).first()).toBeVisible();

  const priceRequest = page.waitForRequest((r) => r.url().endsWith("/api/cart/price") && r.method() === "POST");
  const priceResponse = page.waitForResponse((r) => r.url().endsWith("/api/cart/price"));
  await page.getByRole("button", { name: /^Cart \d+ item/ }).first().click();

  const body = (await priceRequest).postDataJSON() as { market: string; lines: Record<string, unknown>[] };
  expect(["EU", "US"]).toContain(body.market);
  for (const line of body.lines) expect(Object.keys(line).sort()).toEqual(["quantity", "variantId"]);

  const res = await priceResponse;
  expect(res.status()).toBe(200);
  const cart = (await res.json()) as { subtotal: { amount: number; currency: string }; lines: unknown[] };
  expect(cart.lines).toHaveLength(1);
  expect(Number.isInteger(cart.subtotal.amount)).toBe(true);
  expect(cart.subtotal.amount).toBeGreaterThan(0);

  const dialog = page.getByRole("dialog", { name: "Your cart" });
  await expect(dialog.getByText("Subtotal")).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Checkout" })).toHaveAttribute("href", "/checkout");
  expect(errors).toEqual([]);
});

test.describe("cart pricing API", () => {
  test("rejects malformed input", async ({ request }) => {
    const res = await request.post("/api/cart/price", { data: { market: "XX", lines: "nope" } });
    expect(res.status()).toBe(400);
  });

  test("ignores client-supplied prices and flags unknown variants", async ({ request }) => {
    const res = await request.post("/api/cart/price", {
      data: { market: "EU", lines: [{ variantId: "does-not-exist", quantity: 1, unitPrice: 1 }] },
    });
    expect(res.status()).toBe(200);
    const cart = (await res.json()) as { lines: unknown[]; issues: { variantId: string }[]; subtotal: { amount: number } };
    expect(cart.lines).toHaveLength(0);
    expect(cart.issues.map((i) => i.variantId)).toContain("does-not-exist");
    expect(cart.subtotal.amount).toBe(0);
  });
});

test("3D store loads the trolley GLB and shows the entry overlay", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  const glbs = new Map<string, number>();
  page.on("response", (r) => {
    if (r.url().endsWith(".glb")) glbs.set(new URL(r.url()).pathname, r.status());
  });

  await page.goto("/store");
  await expect(page.locator("canvas")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Enter the store" })).toBeVisible({ timeout: 60_000 });
  // The loading shell fades out (stays mounted with aria-hidden) once the scene and GLBs are ready.
  await expect(page.locator(".vsw-load")).toHaveAttribute("aria-hidden", "true", { timeout: 60_000 });

  expect(glbs.get(ASSETS.trolley.url)).toBe(200);
  expect(errors).toEqual([]);
});

test.describe("3D store on a phone (touch emulation)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("opens with touch controls: tap to enter, fitting room, dance, joystick + action buttons, pause", async ({ page }) => {
    // Drawn without a graphics card, and the avenues are built while the fitting room is open.
    test.setTimeout(240_000);
    const errors = trackErrors(page);
    await page.goto("/store");
    // The doors open first; then a portrait phone gets the rotate prompt, which can be skipped.
    await expect(page.locator(".vsw-load")).toHaveAttribute("aria-hidden", "true", { timeout: 60_000 });
    const skip = page.getByRole("button", { name: "Continue in portrait" });
    await expect(skip).toBeVisible();
    await skip.tap(); // a touch, like a real phone
    await expect(page.getByRole("dialog", { name: "Rotate your phone" })).toBeHidden();
    const enter = page.getByRole("button", { name: "Enter the store" });
    await expect(enter).toBeVisible();

    await enter.tap();
    // First visit: the fitting room (open again any time with F, from the pause menu or at the mirror).
    const picker = page.getByRole("dialog", { name: "Fitting room" });
    await expect(picker).toBeVisible({ timeout: 60_000 });
    // Everything can be tried on; what isn't open yet says what it needs and stays in the room.
    await picker.getByRole("button", { name: /Weekend Hoodie/ }).tap();
    await picker.getByRole("tab", { name: "Hats" }).tap();
    await picker.getByRole("button", { name: /Royal Crown/ }).tap();
    await expect(picker.getByText(/trying on Royal Crown.*1,000 more points/)).toBeVisible();
    await picker.getByRole("button", { name: "Walk into the store" }).tap();
    await expect(picker).toBeHidden();
    await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Level the camera" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Open cart, \d+ item/ })).toBeVisible();
    await expect(page.locator(".vsw-stick")).toBeVisible();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("mm-look")!) as { outfit: string; hat: string })).toMatchObject({ outfit: "hoodie", hat: "none" });
    // Dancing: seen from outside, stops with the same button. Pro dances say what they need.
    await page.getByRole("button", { name: "Dance" }).tap();
    await page.getByRole("menuitem", { name: /^Champion/ }).tap();
    await expect(page.getByText(/Champion opens in 2,000 more club points/)).toBeVisible();
    // The row lies over the cart button: a tap beside it puts it away.
    const dances = page.getByRole("menu", { name: "Dances" });
    await page.touchscreen.tap(195, 300);
    await expect(dances).toBeHidden();
    await page.getByRole("button", { name: "Dance" }).tap();
    await page.getByRole("menuitem", { name: /^Disco/ }).tap();
    // The dance ends by itself after a few seconds; on a slow computer that is before the tap arrives.
    await page.getByRole("button", { name: /Disco · stop/ }).tap({ timeout: 12_000 }).catch(() => {});
    await expect(page.getByRole("button", { name: "Dance" })).toBeVisible({ timeout: 30_000 });
    if (await dances.isVisible()) await page.touchscreen.tap(195, 300); // the tap came long after the end
    await expect(dances).toBeHidden();
    // Nothing targeted at the spawn point → interact is idle.
    await expect(page.getByRole("button", { name: /Interact \(move closer/ })).toHaveAttribute("aria-disabled", "true");

    await page.getByRole("button", { name: /Open cart/ }).tap();
    await expect(page.getByRole("dialog", { name: "Your cart" })).toBeVisible();
    await page.getByRole("dialog", { name: "Your cart" }).getByRole("button", { name: "Close cart" }).last().tap();
    // Touch: closing the cart returns straight to play.
    await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();

    await page.getByRole("button", { name: "Pause" }).tap();
    await expect(page.getByRole("button", { name: "Resume shopping" })).toBeVisible(); // paused after entering
    expect(errors).toEqual([]);
  });
});

test("the last button of the shoppers' page opens the store too, though the hero is far out of view by then", async ({ page }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  await page.goto("/shop");
  const enter = page.getByRole("main").getByRole("link", { name: "Enter the store" }).last();
  await enter.scrollIntoViewIfNeeded();
  await enter.click();
  // The store takes over the whole window on the same page, ready to walk (or waiting for the first click).
  await expect(page.locator("canvas").last()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("dialog", { name: "Fitting room" }).or(page.getByRole("button", { name: /^(Enter the store|Resume shopping)/ })).first()).toBeVisible({ timeout: 90_000 });
  expect(errors).toEqual([]);
});

test("without WebGL the store offers the catalog instead of a broken canvas", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      if (/webgl/i.test(kind)) return null;
      return (original as (...a: unknown[]) => RenderingContext | null).call(this, kind, ...rest);
    } as typeof original;
  });
  await page.goto("/store");
  await expect(page.getByRole("heading", { name: "Your browser can't open the 3D store" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "Open the catalog" }).click();
  await expect(page).toHaveURL(/\/catalog/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("unknown pages show a helpful 404 with a way back to shopping", async ({ page }) => {
  const res = await page.goto("/this-page-does-not-exist");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: /couldn.t find that page/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Browse the catalog" })).toBeVisible();
});
