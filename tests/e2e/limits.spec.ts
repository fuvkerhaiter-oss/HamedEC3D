/** The site stays light for the hosting plans: cached pages, no pages loaded in advance, film in parts, saving mode. */
import { expect, test, type Page } from "@playwright/test";
import { createAdminUser, login } from "../../src/lib/admin/auth";
import { createSql } from "../../src/lib/db/client";
import { E2E_DB_PORT } from "../../playwright.config";

let session = "";

const PASSWORD = "e2e-admin-password-42";
const EMAIL = "e2e-limits@megamarket.test";

test.beforeAll(async () => {
  const sql = createSql(`postgres://postgres:postgres@127.0.0.1:${E2E_DB_PORT}/postgres`, 1);
  try {
    if (!(await sql`select 1 from public.admin_users where email = ${EMAIL}`).length) await createAdminUser(sql, { email: EMAIL, fullName: "Limits", password: PASSWORD, role: "SUPER_ADMIN" });
    // Signed in directly: the form allows only a few sign-ins per 15 minutes, and admin.spec.ts needs those.
    const r = await login(sql, EMAIL, PASSWORD);
    if (!r.ok) throw new Error("test sign-in failed");
    session = r.token;
  } finally {
    await sql.end();
  }
});

const filmParts = (page: Page) => {
  const parts: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/video/")) parts.push(r.headers().range ?? "whole file");
  });
  return parts;
};

test("public pages come from the cache for an hour, files for a year", async ({ request }) => {
  for (const path of ["/", "/shop", "/sell", "/store", "/club", "/contact", "/about"]) {
    await request.get(path);
    const r = await request.get(path);
    expect(r.status(), path).toBe(200);
    expect(r.headers()["x-nextjs-cache"], path).toMatch(/HIT|STALE/);
    expect(Number(/s-maxage=(\d+)/.exec(r.headers()["cache-control"] ?? "")?.[1]), path).toBeGreaterThanOrEqual(900);
  }
  for (const file of ["/video/mall-walk-wide.mp4", "/models/props/trolley.opt.glb", "/fonts/bricolage-600.woff"]) {
    const r = await request.head(file);
    expect(r.headers()["cache-control"], file).toBe("public, max-age=31536000, immutable");
  }
});

test("a page view loads no other page; pointing at a link does", async ({ page }) => {
  const ahead: string[] = [];
  page.on("request", (r) => {
    if (r.headers()["next-router-prefetch"] || r.headers()["next-router-segment-prefetch"]) ahead.push(new URL(r.url()).pathname);
  });
  await page.goto("/contact");
  await page.waitForLoadState("networkidle");
  expect(ahead).toEqual([]);
  await page.getByRole("navigation").getByRole("link", { name: "Rewards" }).first().hover();
  await expect.poll(() => ahead).toContain("/club");
  await page.getByRole("navigation").getByRole("link", { name: "Rewards" }).first().click();
  await expect(page).toHaveURL(/\/club$/);
});

test("the film is loaded in parts, and only as far as the visitor goes", async ({ page }) => {
  const parts = filmParts(page);
  await page.goto("/shop");
  await page.mouse.move(300, 300);
  await page.mouse.wheel(0, 60);
  await expect.poll(() => parts.length, { timeout: 20_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(2500);
  const atStart = parts.length;
  expect(parts[0]).toBe("bytes=0-1999999");
  expect(atStart).toBeLessThanOrEqual(3);
  for (let i = 0; i < 12; i++) {
    await page.mouse.wheel(0, 700);
    await page.waitForTimeout(120);
  }
  await expect.poll(() => parts.length, { timeout: 20_000 }).toBeGreaterThan(atStart);
});

test("Limits & savings: shows the plans, and the saving mode reaches the website at once", async ({ page, browser, baseURL }) => {
  await page.context().addCookies([{ name: "__Host-mm_admin", value: session, url: baseURL!.replace("http:", "https:"), secure: true, httpOnly: true }]);
  await page.goto("/admin/usage");
  await expect(page.getByRole("meter", { name: "Supabase database" })).toBeVisible();
  await expect(page.getByRole("meter", { name: /Vercel server calls/ })).toBeVisible();

  const save = async (mode: "on" | "auto") => {
    await page.getByLabel("Saving mode").selectOption(mode);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText(`The saving mode is ${mode === "on" ? "on" : "off"} now.`)).toBeVisible();
  };
  const filmLoads = async () => {
    const visitor = await browser.newPage();
    const parts = filmParts(visitor);
    await visitor.goto("/shop");
    await visitor.mouse.move(300, 300);
    await visitor.mouse.wheel(0, 300);
    await visitor.waitForTimeout(3500);
    await visitor.close();
    return parts.length > 0;
  };
  await save("on");
  expect(await filmLoads(), "still pictures while saving").toBe(false);
  await save("auto");
  expect(await filmLoads(), "the film is back").toBe(true);
});
