/**
 * /admin/launch on a real Postgres: every row comes from the same checkoutGate() as checkoutOpen() (/api/health,
 * /api/checkout/status), so the page and the health check can never disagree — closed on a fresh database, open
 * by itself once seller identity, legal pages, shipping and payments are in place.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { checkoutOpen } from "../../src/lib/checkout/service";
import { buildLaunchChecks, gatherLaunchFacts } from "../../src/lib/launch/readiness";
import { setupCommerce, startTestDb, type TestDb } from "./helpers";

let t: TestDb;
before(async () => {
  t = await startTestDb("launch");
});
after(() => t.close());

const env = {
  NODE_ENV: "production",
  DATABASE_URL: "postgres://configured.invalid/db",
  STRIPE_SECRET_KEY: "sk_test_launchreadiness",
  STRIPE_WEBHOOK_SECRET: "whsec_launchreadiness",
} as unknown as NodeJS.ProcessEnv;

const status = (checks: ReturnType<typeof buildLaunchChecks>, id: string) => checks.find((c) => c.id === id)!.status;

test("fresh database: checkout closed, and the launch page says exactly that", async () => {
  const checks = buildLaunchChecks(await gatherLaunchFacts(t.sql, env));
  assert.equal(await checkoutOpen(t.sql, env), false);
  assert.equal(status(checks, "database"), "pass", "every migration is applied here");
  assert.equal(status(checks, "checkout"), "fail");
  assert.equal(status(checks, "seller"), "fail");
  assert.equal(status(checks, "legal-pages"), "fail");
  assert.equal(status(checks, "shipping"), "fail");
  assert.equal(status(checks, "payments"), "warn", "test-mode keys are configured but not live");
  assert.equal(status(checks, "analytics"), "fail");
  const text = JSON.stringify(checks);
  assert.ok(!text.includes("sk_test_launchreadiness") && !text.includes("whsec_launchreadiness"), "never shows keys");
});

test("a database that misses an update is named, with the file to run", async () => {
  await t.sql.unsafe("alter table public.club_entries rename to club_entries_away");
  try {
    const row = buildLaunchChecks(await gatherLaunchFacts(t.sql, env)).find((c) => c.id === "database")!;
    assert.equal(row.status, "fail");
    assert.match(row.detail, /20261223000001_rewards_club\.sql/);
    assert.doesNotMatch(row.detail, /rental_trials/);
  } finally {
    await t.sql.unsafe("alter table public.club_entries_away rename to club_entries");
  }
});

test("fake identity numbers keep it closed; real-looking details + pages + shipping open it, and both agree", async () => {
  const body = (extra: string) => `These terms are between you and Wego Shiiip S.r.l., Via Roma 1, 20100 Milano. ${extra} `.repeat(12);
  for (const slug of ["terms", "privacy", "returns", "legal-notice"]) {
    await t.sql`insert into public.cms_pages (slug, title, draft_body, published_body, status) values (${slug}, ${slug}, ${body("")}, ${body("")}, 'published')`;
  }
  await setupCommerce(t.sql);
  await t.sql`insert into public.store_settings (key, value) values ('store.seller', ${t.sql.json({ legalName: "Wego Shiiip S.r.l.", address: "Via Pollari 82, Italy", vatNumber: "IT12345678901", rea: "1234567" })})
              on conflict (key) do update set value = excluded.value`;
  let checks = buildLaunchChecks(await gatherLaunchFacts(t.sql, env));
  assert.equal(status(checks, "seller"), "fail");
  assert.equal(await checkoutOpen(t.sql, env), false);
  assert.equal(status(checks, "checkout"), "fail");

  await t.sql`update public.store_settings set value = ${t.sql.json({ legalName: "Wego Shiiip S.r.l.", address: "Via Roma 1, 20100 Milano MI, Italy", vatNumber: "IT07310650846", rea: "MI-2101234", email: "help@wegoshiiip.com" })} where key = 'store.seller'`;
  checks = buildLaunchChecks(await gatherLaunchFacts(t.sql, env));
  for (const id of ["seller", "legal-pages"]) assert.equal(status(checks, id), "pass", id);
  assert.notEqual(status(checks, "shipping"), "fail");
  assert.equal(await checkoutOpen(t.sql, env), true);
  assert.equal(status(checks, "checkout"), "pass", "launch page agrees with checkoutOpen()");
  assert.equal(await checkoutOpen(t.sql, { ...env, STRIPE_SECRET_KEY: "" } as NodeJS.ProcessEnv), false, "no payments → closed");
});
