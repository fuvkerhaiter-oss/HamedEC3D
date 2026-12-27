import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { createAdminUser, login } from "../../src/lib/admin/auth";
import { createSql } from "../../src/lib/db/client";
import { E2E_DB_PORT } from "../../playwright.config";

/** Goldie in a real browser. The answers come from a stand-in (tests/helpers/model-server.ts); everything else is real. */
test("ask for a product → Goldie searches, shows cards, and one goes into the cart; the chat survives another page", async ({ page }) => {
  await page.goto("/contact");
  await page.getByRole("button", { name: "Ask Goldie" }).click();
  const chat = page.getByRole("region", { name: "Goldie" });
  await expect(chat.getByText("AI assistant of WEGO SHIIIP")).toBeVisible();
  await chat.getByRole("button", { name: "Help me find something for my dog" }).click();
  await expect(chat.getByText("These two fit well.")).toBeVisible();
  await expect(chat.getByText("Tip:", { exact: true })).toBeVisible(); // bold, without the stars
  await expect(chat.getByRole("link", { name: "all products" })).toHaveAttribute("href", "/catalog");
  const serious = (await new AxeBuilder({ page }).include("section").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);

  await chat.getByRole("button", { name: /^Add .* to your cart$/ }).first().click();
  await expect(chat.getByRole("button", { name: /is in your cart/ }).first()).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("vsw-cart") ?? "{}").state?.lines?.length)).toBe(1);

  await page.goto("/catalog");
  await expect(chat.getByText("These two fit well.")).toBeVisible();
  await chat.getByLabel("Your message").fill("hello");
  await page.keyboard.press("Enter");
  await expect(chat.getByText("Hello! What can I do for you?")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(chat).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Ask Goldie" })).toBeFocused();
});

test("an invented price is taken back before it can be believed", async ({ page }) => {
  await page.goto("/contact");
  await page.getByRole("button", { name: "Ask Goldie" }).click();
  await page.getByRole("region", { name: "Goldie" }).getByLabel("Your message").fill("What is the price?");
  await page.getByRole("region", { name: "Goldie" }).getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Let me look that up for you first.")).toBeVisible();
  await expect(page.getByText("3.33")).toHaveCount(0);
});

test("phone: the chat fills the screen, the order form asks the shop directly", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto("/contact");
  await page.getByRole("button", { name: "Ask Goldie" }).click();
  const chat = page.getByRole("region", { name: "Goldie" }); // the page behind has an order form too
  await chat.getByRole("button", { name: "Where is my order?" }).click();
  await chat.getByLabel("Email you ordered with").fill("nobody@example.com");
  await chat.getByLabel("Order number").fill("999999");
  await chat.getByRole("button", { name: "Find my order" }).click();
  await expect(chat.getByText("We couldn't find an order with that email and number.")).toBeVisible();
  const box = (await chat.boundingBox())!;
  expect([box.x, box.width]).toEqual([0, 375]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("the door refuses nonsense and other sites", async ({ request }) => {
  const ok = { audience: "shopper", page: "/", market: "EU", cart: [] };
  expect((await request.post("/api/agent", { data: { ...ok } })).status()).toBe(400);
  expect((await request.post("/api/agent", { data: { ...ok, message: "x".repeat(2001) } })).status()).toBe(400);
  expect((await request.post("/api/agent", { data: { ...ok, message: "hi", audience: "renter" } })).status()).toBe(401);
  expect((await request.post("/api/agent", { data: { ...ok, message: "hi", audience: "owner" } })).status()).toBe(401);
  expect((await request.post("/api/agent", { data: { ...ok, message: "hi" }, headers: { origin: "https://evil.example" } })).status()).toBe(403);
});

test("from the chat into the 3D store: Goldie, the golden dog, waits to walk ahead", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/contact");
  await page.getByRole("button", { name: "Ask Goldie" }).click();
  const chat = page.getByRole("region", { name: "Goldie" });
  await chat.getByRole("button", { name: "Help me find something for my dog" }).click();
  const walk = chat.getByRole("link", { name: /Goldie, take me there/ }).first();
  await expect(walk).toHaveAttribute("href", /^\/store\?goldie=product%3A[a-z0-9-]+$/);
  await walk.click();
  await expect(page.getByRole("heading", { name: "Goldie is waiting for you" })).toBeVisible({ timeout: 120_000 });
  await expect(page.getByText(/The golden dog runs ahead of you to “.+”/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Follow Goldie" })).toBeVisible();
  await expect(chat).toHaveCount(0); // the chat has made room
});

test("the owner tests Goldie with one button, and the switches stay as they were", async ({ page, baseURL }) => {
  const sql = createSql(`postgres://postgres:postgres@127.0.0.1:${E2E_DB_PORT}/postgres`, 1);
  const [email, password] = ["e2e-goldie@megamarket.test", "e2e-admin-password-42"];
  try {
    if (!(await sql`select 1 from public.admin_users where email = ${email}`).length) await createAdminUser(sql, { email, fullName: "Goldie", password, role: "SUPER_ADMIN" });
    const r = await login(sql, email, password); // directly: the form allows only a few sign-ins per 15 minutes
    if (!r.ok) throw new Error("test sign-in failed");
    await page.context().addCookies([{ name: "__Host-mm_admin", value: r.token, url: baseURL!.replace("http:", "https:"), secure: true, httpOnly: true }]);
  } finally {
    await sql.end();
  }
  await page.goto("/admin/assistant");
  await expect(page.getByText("No key is needed.")).toBeVisible();
  await page.getByRole("button", { name: "Test Goldie now" }).click();
  await expect(page.getByText(/^Goldie answered in \d+\.\d seconds \(NVIDIA Nemotron 3\.5 Super\): “Hello! What can I do for you\?”$/)).toBeVisible();
  await expect(page.getByLabel("For shoppers")).toBeChecked();

  // Goldie for the owner: real numbers as charts, in the admin area only.
  const db = createSql(`postgres://postgres:postgres@127.0.0.1:${E2E_DB_PORT}/postgres`, 1);
  await db`insert into public.site_visits (ip, visitor_key, country, device, is_bot, landing_path, last_path, started_at, last_seen_at)
    select '203.0.113.0', md5('goldie' || n) || md5(n::text), (array['FR', 'FR', 'IT'])[1 + n % 3], 'mobile', false, '/', '/', now() - (n % 9) * interval '1 day', now() - (n % 9) * interval '1 day' from generate_series(1, 30) n`;
  await db.end();
  await page.getByRole("button", { name: "Ask Goldie" }).click();
  const chat = page.getByRole("region", { name: "Goldie" });
  await chat.getByRole("button", { name: "How is my shop doing? Show me a chart" }).click();
  await expect(chat.getByText("Your visits are growing.")).toBeVisible();
  const visits = chat.getByRole("img", { name: /^Visits per day/ });
  await expect(visits).toBeVisible();
  await expect(chat.getByText("France", { exact: true })).toBeVisible();
  await visits.focus();
  await page.keyboard.press("ArrowLeft"); // every value can be read with the keyboard
  await expect(chat.getByText("(highest)")).toHaveCount(0);
  await expect(chat.getByRole("link", { name: "all reports" })).toHaveAttribute("href", "/admin/analytics");
  const serious = (await new AxeBuilder({ page }).include("section[aria-labelledby]").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  if (process.env.SHOT_DIR) await chat.screenshot({ path: `${process.env.SHOT_DIR}/owner-chart.png` });
});
