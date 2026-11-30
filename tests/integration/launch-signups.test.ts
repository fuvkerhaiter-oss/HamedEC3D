/** "Notify me when ordering opens" on a real Postgres: consent, double opt-in, unsubscribe, and the one-time launch email. */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { readFileSync } from "node:fs";
import type { EmailProvider } from "../../src/lib/email/provider";
import { CONSENT_TEXT, confirmSignup, createSignup, hashToken, sendLaunchEmails, signupCounts, unsubscribeSignup } from "../../src/lib/launch/signups";
import { makeAdmin, startTestDb, type TestDb } from "./helpers";

let t: TestDb;
let admin: Awaited<ReturnType<typeof makeAdmin>>;
before(async () => {
  t = await startTestDb("signups");
  admin = await makeAdmin(t.sql);
});
after(() => t.close());

/** Fake provider: records what would be sent (never calls a real email API). */
function fakeProvider(fail = new Set<string>()) {
  const sent: { to: string; subject: string; text: string }[] = [];
  const provider: EmailProvider = {
    id: "fake",
    async send(m) {
      if (fail.has(m.to)) throw new Error("mailbox down");
      sent.push({ to: m.to, subject: m.subject, text: m.text });
      return { messageId: `fake-${sent.length}` };
    },
  };
  return { provider, sent };
}
const env = { NEXT_PUBLIC_SITE_URL: "https://shop.test" } as unknown as NodeJS.ProcessEnv;
const linkToken = (text: string, kind: "confirm" | "unsubscribe") => new RegExp(`/notify\\?${kind}=([A-Za-z0-9_-]{43})`).exec(text)?.[1] ?? "";

test("consent wording is identical in the form and in the stored record", () => {
  const ui = readFileSync(new URL("../../src/features/checkout/OrderingNotice.tsx", import.meta.url), "utf8");
  assert.ok(ui.includes(`const CONSENT = "${CONSENT_TEXT}";`));
});

test("double opt-in: stored with consent, counts only after the confirmation link; tokens stored hashed", async () => {
  const { provider, sent } = fakeProvider();
  assert.equal(await createSignup(t.sql, { email: " Ann@Example.com ", market: "EU", source: "product" }, env, provider), "confirmation_sent");
  const [row] = await t.sql<{ email: string; consent_text: string; confirmed_at: Date | null; confirm_token_hash: string }[]>`select * from public.launch_signups`;
  assert.equal(row!.email, "ann@example.com");
  assert.equal(row!.consent_text, CONSENT_TEXT);
  assert.equal(row!.confirmed_at, null);
  const token = linkToken(sent[0]!.text, "confirm");
  assert.equal(row!.confirm_token_hash, hashToken(token), "only the hash is stored");
  assert.ok(!JSON.stringify(row).includes(token));

  assert.equal(await createSignup(t.sql, { email: "ann@example.com", market: "EU", source: "cart" }, env, provider), "recently_sent", "no email flood");
  assert.equal(sent.length, 1);
  assert.equal(await confirmSignup(t.sql, "x".repeat(43)), false);
  assert.equal(await confirmSignup(t.sql, token), true);
  assert.equal(await confirmSignup(t.sql, token), false, "single use");
  assert.equal(await createSignup(t.sql, { email: "ann@example.com", market: "EU", source: "cart" }, env, provider), "already_confirmed");
  assert.deepEqual(await signupCounts(t.sql), { total: 1, confirmed: 1, pending: 0, unsubscribed: 0, toNotify: 1 });
});

test("without an email provider the address is kept unconfirmed and never emailed", async () => {
  assert.equal(await createSignup(t.sql, { email: "noprov@example.com", market: "US", source: "cart" }, env, null), "stored_unconfirmed");
  const c = await signupCounts(t.sql);
  assert.equal(c.pending, 1);
  assert.equal(c.toNotify, 1);
});

test("launch email: refused while checkout is closed; then sent once to confirmed, subscribed addresses only", async () => {
  const { provider, sent } = fakeProvider();
  await assert.rejects(sendLaunchEmails(t.sql, admin, { checkoutOpen: false, env, provider }), /still closed/);
  await assert.rejects(sendLaunchEmails(t.sql, admin, { checkoutOpen: true, env, provider: null }), /No email provider/);
  assert.equal(sent.length, 0);

  // A second confirmed address that then unsubscribes: must not get the launch email.
  const reg = fakeProvider();
  await createSignup(t.sql, { email: "bob@example.com", market: "EU", source: "product" }, env, reg.provider);
  await confirmSignup(t.sql, linkToken(reg.sent[0]!.text, "confirm"));
  assert.equal(await unsubscribeSignup(t.sql, linkToken(reg.sent[0]!.text, "unsubscribe")), true);

  assert.deepEqual(await sendLaunchEmails(t.sql, admin, { checkoutOpen: true, env, provider }), { sent: 1, failed: 0 });
  assert.deepEqual(sent.map((s) => s.to), ["ann@example.com"]);
  assert.match(sent[0]!.text, /https:\/\/shop\.test\/notify\?unsubscribe=/);
  assert.deepEqual(await sendLaunchEmails(t.sql, admin, { checkoutOpen: true, env, provider }), { sent: 0, failed: 0 }, "never twice");

  // The unsubscribe link in the launch email works.
  assert.equal(await unsubscribeSignup(t.sql, linkToken(sent[0]!.text, "unsubscribe")), true);
  assert.equal((await signupCounts(t.sql)).unsubscribed, 2);
});

test("a failed send is released for a later retry", async () => {
  const reg = fakeProvider();
  await createSignup(t.sql, { email: "cid@example.com", market: "EU", source: "product" }, env, reg.provider);
  await confirmSignup(t.sql, linkToken(reg.sent[0]!.text, "confirm"));
  const down = fakeProvider(new Set(["cid@example.com"]));
  assert.deepEqual(await sendLaunchEmails(t.sql, admin, { checkoutOpen: true, env, provider: down.provider }), { sent: 0, failed: 1 });
  const ok = fakeProvider();
  assert.deepEqual(await sendLaunchEmails(t.sql, admin, { checkoutOpen: true, env, provider: ok.provider }), { sent: 1, failed: 0 });
});
