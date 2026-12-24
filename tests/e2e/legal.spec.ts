import { expect, test } from "@playwright/test";
import { createSql } from "../../src/lib/db/client";
import { E2E_DB_PORT } from "../../playwright.config";

/**
 * Legal gate on the public site (fresh e2e database, no valid seller identity): fake identity numbers never reach
 * the page, an honest "being finalised" line is shown instead, and checkout stays closed.
 */
const LIVE_TERMS = `# Who we are
This site is operated by WEGO SHIIIP, Via Pollari 82, Italy, VAT number IT12345678901, company register (REA) 1234567.

# Orders
${"Orders are accepted once payment is confirmed and we send a confirmation email to the address you gave us. ".repeat(6)}`;

test.beforeAll(async () => {
  const sql = createSql(`postgres://postgres:postgres@127.0.0.1:${E2E_DB_PORT}/postgres`, 1);
  try {
    await sql`insert into public.cms_pages (slug, title, draft_body, published_body, status, published_at)
              values ('e2e-terms', 'Terms of Sale (e2e)', ${LIVE_TERMS}, ${LIVE_TERMS}, 'published', now())
              on conflict (slug) do update set published_body = excluded.published_body, status = 'published'`;
  } finally {
    await sql.end();
  }
});

test("legal pages hide invented VAT/REA numbers while the seller identity is invalid", async ({ page }) => {
  await page.goto("/pages/e2e-terms");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Terms of Sale (e2e)");
  const text = await page.locator("article").innerText();
  expect(text).not.toContain("12345678901");
  expect(text).not.toContain("1234567");
  await expect(page.getByRole("note").first()).toContainText(/company details are being finalised/i);
  expect(text).toContain("Via Pollari 82"); // the rest of the text is untouched
});

test("about page: honest business details, contact routes, and checkout stays closed", async ({ page, request }) => {
  await page.goto("/about");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("About WEGO SHIIIP");
  await expect(page.getByRole("region", { name: "Who we are" })).toContainText(/company details are being finalised/i);
  await expect(page.getByRole("link", { name: "Send us a message" })).toHaveAttribute("href", "/contact#message");
  expect((await (await request.get("/api/checkout/status")).json()).open).toBe(false);
  expect((await (await request.get("/api/health")).json()).checkout).toBe(false);
});
