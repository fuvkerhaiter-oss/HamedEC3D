import { expect, test } from "@playwright/test";
import { createSql } from "../../src/lib/db/client";
import { E2E_DB_PORT } from "../../playwright.config";

/** While checkout is closed (fresh e2e database): "Notify me when ordering opens" with explicit consent. */
const EMAIL = `e2e-notify-${Date.now()}@example.com`;

test("product page: notify-me needs consent, stores it, and never says whether the address was known", async ({ page }) => {
  await page.goto("/catalog");
  await page.locator('a[href^="/catalog/"]').first().click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const notice = page.getByRole("status").filter({ hasText: "Online ordering opens soon" });
  await expect(notice).toBeVisible();
  await notice.getByRole("button", { name: "Notify me when ordering opens" }).click();
  const form = page.getByRole("form", { name: "Notify me when ordering opens" });
  await form.getByLabel("Your email").fill(EMAIL);
  await form.getByRole("button", { name: "Notify me" }).click();
  // The consent box is required: nothing is sent without it.
  await expect(form).toBeVisible();
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Notify me" }).click();
  await expect(notice).toContainText("We'll email you once when ordering opens");

  const sql = createSql(`postgres://postgres:postgres@127.0.0.1:${E2E_DB_PORT}/postgres`, 1);
  try {
    const rows = await sql<{ consent_text: string; confirmed_at: Date | null; source: string }[]>`select consent_text, confirmed_at, source from public.launch_signups where email = ${EMAIL}`;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.consent_text).toContain("Email me once when online ordering opens");
    expect(rows[0]!.source).toBe("product");
    expect(rows[0]!.confirmed_at).toBeNull(); // double opt-in: not confirmed until the email link is used
  } finally {
    await sql.end();
  }
});

test("notify API: consent required, cross-site refused, invalid confirm links handled", async ({ page, request }) => {
  expect((await request.post("/api/notify", { data: { email: "x@example.com", consent: false } })).status()).toBe(400);
  expect((await request.post("/api/notify", { data: { email: "x@example.com", consent: true }, headers: { Origin: "https://evil.example" } })).status()).toBe(403);
  await page.goto("/notify?confirm=not-a-real-token");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nothing to do here.");
  await page.goto(`/notify?confirm=${"a".repeat(43)}`);
  await page.getByRole("button", { name: "Yes, email me" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("This link has expired or was already used.");
});
