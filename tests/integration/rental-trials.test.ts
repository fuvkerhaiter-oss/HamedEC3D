/** Free trials on a real Postgres: card check → trial → automatic rent, refusals, cancelling, unpaid rent, reminders. */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { createDevPaymentSimulator } from "../../src/lib/payments/dev-simulator";
import { pgWebhookStore } from "../../src/lib/payments/pg-store";
import type { PaymentEvent } from "../../src/lib/payments/types";
import { handlePaymentWebhook } from "../../src/lib/payments/webhook";
import type { RentalBooking } from "../../src/lib/rentals/schema";
import { cancelLease, getLease, getShopStates, queueRentalReminders, RentalError, rentalStats, startRentalCheckout } from "../../src/lib/rentals/service";
import { addDays, RENEWAL_GRACE_DAYS, TRIAL_DAYS } from "../../src/lib/rentals/trial";
import { closeUnpaidRentals, queueTrialReminders, setTrialCancelled } from "../../src/lib/rentals/trials";
import type { Tx } from "../../src/lib/db/client";
import { startTestDb, type TestDb } from "./helpers";

let t: TestDb;
before(async () => {
  t = await startTestDb("trials");
});
after(() => t.close());
beforeEach(async () => {
  await t.sql`delete from public.shop_leases`;
});

const sim = createDevPaymentSimulator({ secret: "integration-test-secret-123", baseUrl: "http://localhost", env: "test" });
const opts = { provider: sim, siteUrl: "http://localhost" };
const getProvider = () => sim;
let n = 0;
const booking = (o: Partial<RentalBooking> = {}): RentalBooking => ({
  shopId: "shop-1", plan: "monthly", currency: "EUR", brandName: `Brand ${++n}`, contactName: "Test Tenant", email: `trial${n}@test.local`,
  category: "Pets", description: "Handmade dog toys and treats.", country: "FR", acceptTerms: true, trial: true,
  phone: undefined, website: undefined, companyName: undefined, vatId: undefined, ...o,
});
const send = (e: Omit<PaymentEvent, "eventId" | "occurredAt">) => {
  const hook = sim.buildWebhook(e);
  return t.sql.begin((tx) => handlePaymentWebhook(sim, hook.rawBody, hook.headers, pgWebhookStore(tx as unknown as Tx, { isTest: true })));
};
const book = (o: Partial<RentalBooking> = {}) => startRentalCheckout(t.sql, { kind: "new", booking: booking(o) }, opts);
const authorize = (leaseId: string, amount = 5000) => send({ type: "hold.authorized", orderId: `lease_${leaseId}`, providerPaymentId: `hold_${leaseId}`, amount: { amount, currency: "EUR" } });
async function trial(o: Partial<RentalBooking> = {}) {
  const r = await book(o);
  await authorize(r.leaseId, o.plan === "yearly" ? 25000 : 5000);
  return (await getLease(t.sql, r.leaseId))!;
}
/** The provider takes the rent: invoice paid, the subscription moves to its next period. */
async function rentPaid(subscriptionId: string, periodEnd: Date, amount = 2000, invoiceId = `in_${++n}`) {
  sim.state.invoices.set(invoiceId, { paid: true, amount: { amount, currency: "EUR" }, paymentId: `pi_${invoiceId}` });
  sim.state.subscriptions.set(subscriptionId, { ...sim.state.subscriptions.get(subscriptionId)!, status: "active", currentPeriodEnd: periodEnd });
  return { invoiceId, res: await send({ type: "subscription.paid", orderId: null, providerPaymentId: "", amount: { amount, currency: "EUR" }, subscriptionId, invoiceId }) };
}
const mails = async (template: string) => (await t.sql<{ to_address: string; body_text: string }[]>`select to_address, body_text from public.email_outbox where template = ${template} order by created_at desc`);
const state = async (shopId = "shop-1") => (await getShopStates(t.sql)).find((s) => s.shopId === shopId)!;

test("card check of 50 (monthly) or 250 (yearly) is held, released and never charged; the shop opens for 7 days", async () => {
  const r = await book();
  assert.equal((await getLease(t.sql, r.leaseId))!.hold_amount, 5000);
  assert.equal((await state()).state, "held");
  assert.deepEqual(await authorize(r.leaseId), { status: "rental", leaseId: r.leaseId, leaseStatus: "active", changed: true });
  const l = (await getLease(t.sql, r.leaseId))!;
  assert.equal(sim.state.holds.get(`hold_${r.leaseId}`)!.released, true);
  assert.equal(l.paid_at, null, "nothing was paid");
  assert.equal(Math.round((l.trial_ends_at!.getTime() - l.starts_at!.getTime()) / 86_400_000), TRIAL_DAYS);
  assert.equal(l.ends_at!.getTime(), addDays(l.trial_ends_at!, RENEWAL_GRACE_DAYS).getTime());
  const st = await state();
  assert.ok(st.state === "rented" && st.renews);
  const [mail] = await mails("shop_trial_started");
  assert.match(mail!.body_text, /You pay nothing until/);
  assert.match(mail!.body_text, /renews automatically until you cancel/);
  assert.equal((await rentalStats(t.sql)).revenue.length, 0);
  assert.equal(((await authorize(r.leaseId)) as { changed: boolean }).changed, false, "a repeated webhook changes nothing");

  const y = await book({ shopId: "shop-2", plan: "yearly" });
  assert.equal((await getLease(t.sql, y.leaseId))!.hold_amount, 25000);
});

test("a declined card opens nothing", async () => {
  const r = await book();
  await send({ type: "payment.attempt_failed", orderId: `lease_${r.leaseId}`, providerPaymentId: "pi_declined", amount: { amount: 5000, currency: "EUR" }, failureMessage: "insufficient_funds" });
  assert.equal((await getLease(t.sql, r.leaseId))!.status, "pending_payment");
  await send({ type: "payment.expired", orderId: `lease_${r.leaseId}`, providerPaymentId: "", amount: { amount: 5000, currency: "EUR" } });
  assert.equal((await getLease(t.sql, r.leaseId))!.status, "expired_unpaid");
  assert.equal((await state()).state, "available");
});

test("a hold for another amount is released and starts no trial", async () => {
  const r = await book({ plan: "yearly" });
  await authorize(r.leaseId, 100);
  const l = (await getLease(t.sql, r.leaseId))!;
  assert.equal(l.status, "cancelled");
  assert.equal(l.provider_subscription_id, null);
  assert.equal(sim.state.holds.get(`hold_${r.leaseId}`)!.released, true);
});

test("one trial per customer (email or VAT number); no trial on the 3-month plan", async () => {
  await trial({ email: "Same@test.local".toLowerCase(), vatId: "FR 12 345" });
  await assert.rejects(book({ shopId: "shop-2", email: "same@test.local" }), /already used your free trial/);
  await assert.rejects(book({ shopId: "shop-2", vatId: "fr12345" }), /already used your free trial/);
  await assert.rejects(book({ shopId: "shop-2", plan: "quarterly" }), RentalError);
  await book({ shopId: "shop-2", email: "same@test.local", trial: false }); // paying now stays possible
});

test("after the trial each paid invoice moves the dates once and counts as income", async () => {
  const l = await trial();
  const p1 = addDays(l.trial_ends_at!, 30);
  const { invoiceId } = await rentPaid(l.provider_subscription_id!, p1);
  const a = (await getLease(t.sql, l.id))!;
  assert.equal(a.renews_at!.getTime(), p1.getTime());
  assert.equal(a.ends_at!.getTime(), addDays(p1, RENEWAL_GRACE_DAYS).getTime());
  assert.ok(a.paid_at);
  await rentPaid(l.provider_subscription_id!, p1, 2000, invoiceId); // same invoice again
  await rentPaid(l.provider_subscription_id!, addDays(p1, 30));
  await t.sql`update public.shop_leases set is_test = false`;
  assert.deepEqual((await rentalStats(t.sql)).revenue.map((r) => ({ ...r })), [{ currency: "EUR", amount: 4000 }]);
  assert.equal(await queueRentalReminders(t.sql), 0, "no 'rental ends, extend it' email for automatic renewals");
  await assert.rejects(startRentalCheckout(t.sql, { kind: "renew", leaseId: l.id, plan: "monthly", currency: "EUR" }, opts), /renews automatically/);
});

test("an event that says paid is not believed when the provider's invoice is unpaid", async () => {
  const l = await trial();
  sim.state.invoices.set("in_fake", { paid: false, amount: { amount: 2000, currency: "EUR" }, paymentId: null });
  await assert.rejects(send({ type: "subscription.paid", orderId: null, providerPaymentId: "", amount: { amount: 2000, currency: "EUR" }, subscriptionId: l.provider_subscription_id!, invoiceId: "in_fake" }), /not paid/);
  assert.equal((await getLease(t.sql, l.id))!.paid_at, null);
});

test("cancelling during the trial: no charge, open until the trial ends, can be restarted", async () => {
  const l = await trial();
  await setTrialCancelled(t.sql, l.id, true, getProvider);
  assert.equal(sim.state.subscriptions.get(l.provider_subscription_id!)!.cancelAtPeriodEnd, true);
  const c = (await getLease(t.sql, l.id))!;
  assert.equal(c.ends_at!.getTime(), l.trial_ends_at!.getTime());
  const st = await state();
  assert.ok(st.state === "rented" && !st.renews);
  assert.equal((await mails("shop_rental_cancelled"))[0]!.to_address, l.email);
  await setTrialCancelled(t.sql, l.id, false, getProvider);
  assert.equal((await getLease(t.sql, l.id))!.ends_at!.getTime(), addDays(l.trial_ends_at!, RENEWAL_GRACE_DAYS).getTime());
});

test("a cancellation made on the provider's page is picked up; the end of the subscription closes the shop", async () => {
  const l = await trial();
  const changed = () => send({ type: "subscription.changed", orderId: null, providerPaymentId: "", amount: { amount: 0, currency: "EUR" }, subscriptionId: l.provider_subscription_id! });
  await sim.trials.setCancelAtPeriodEnd(l.provider_subscription_id!, true);
  await changed();
  assert.equal((await getLease(t.sql, l.id))!.cancel_at_period_end, true);
  await sim.trials.cancelSubscription(l.provider_subscription_id!);
  await changed();
  assert.equal((await getLease(t.sql, l.id))!.status, "cancelled");
  assert.equal((await state()).state, "available");
});

test("refused rent: tenant is told, the shop stays open for the grace days, then closes and charging stops", async () => {
  const l = await trial();
  await send({ type: "subscription.payment_failed", orderId: null, providerPaymentId: "", amount: { amount: 2000, currency: "EUR" }, subscriptionId: l.provider_subscription_id!, invoiceId: "in_refused" });
  assert.equal((await getLease(t.sql, l.id))!.status, "active");
  assert.match((await mails("shop_rent_failed"))[0]!.body_text, /update your card/);
  assert.equal(await closeUnpaidRentals(t.sql, getProvider), 0);
  await t.sql`update public.shop_leases set starts_at = now() - interval '11 days', trial_ends_at = now() - interval '4 days', renews_at = now() - interval '4 days', ends_at = now() - interval '1 day' where id = ${l.id}`;
  assert.equal(await closeUnpaidRentals(t.sql, getProvider), 1);
  assert.equal(sim.state.subscriptions.get(l.provider_subscription_id!)!.status, "ended");
  assert.equal((await getLease(t.sql, l.id))!.cancel_reason, "Rent not paid");
});

test("reminder goes out once, 3 days or less before the first charge, and never after cancelling", async () => {
  const l = await trial();
  assert.equal(await queueTrialReminders(t.sql), 0, "too early");
  await t.sql`update public.shop_leases set starts_at = now() - interval '5 days', trial_ends_at = now() + interval '2 days' where id = ${l.id}`;
  assert.equal(await queueTrialReminders(t.sql), 1);
  assert.equal(await queueTrialReminders(t.sql), 0);
  const m = await trial({ shopId: "shop-2" });
  await t.sql`update public.shop_leases set starts_at = now() - interval '5 days', trial_ends_at = now() + interval '2 days', cancel_at_period_end = true where id = ${m.id}`;
  assert.equal(await queueTrialReminders(t.sql), 0);
});

test("an admin cancelling a rental also stops the automatic payments", async () => {
  const l = await trial();
  await cancelLease(t.sql, l.id, { refund: 0, reason: "Brand declined", getProvider });
  assert.equal(sim.state.subscriptions.get(l.provider_subscription_id!)!.status, "ended");
  assert.equal((await state()).state, "available");
});
