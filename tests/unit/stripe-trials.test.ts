/** Free shop trials at Stripe: the exact requests (card check, then subscription) and the webhook events. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { money } from "../../src/lib/money";
import { createStripeProvider, mapStripeEvent } from "../../src/lib/payments/stripe";

function recorder(reply: (method: string, path: string) => unknown = () => ({})) {
  const calls: { method: string; path: string; form: URLSearchParams; headers: Record<string, string> }[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    const path = String(url).replace("https://api.stripe.com/v1", "");
    calls.push({ method: init.method!, path, form: new URLSearchParams(String(init.body ?? "")), headers: init.headers as Record<string, string> });
    return { ok: true, status: 200, json: async () => reply(init.method!, path) };
  }) as unknown as typeof fetch;
  return { calls, trials: createStripeProvider({ secretKey: "sk_test_x", webhookSecret: "whsec_x", fetch: impl }).trials! };
}

test("card check: authorises only (manual capture), saves the card, says it is not a payment", async () => {
  const { calls, trials } = recorder(() => ({ id: "cs_1", url: "https://checkout.stripe.com/x" }));
  await trials.createHoldSession({
    orderId: "lease_1", customerEmail: "a@b.test", successUrl: "https://s.test/ok", cancelUrl: "https://s.test/no", idempotencyKey: "k",
    hold: money(5000, "EUR"), label: "Shop 01", notice: "You pay 0 today.",
  });
  const f = calls[0]!.form;
  assert.equal(f.get("payment_intent_data[capture_method]"), "manual");
  assert.equal(f.get("payment_intent_data[setup_future_usage]"), "off_session");
  assert.equal(f.get("line_items[0][price_data][unit_amount]"), "5000");
  assert.match(f.get("line_items[0][price_data][product_data][name]")!, /not a payment/);
  assert.equal(f.get("custom_text[submit][message]"), "You pay 0 today.");
  assert.equal(f.get("customer_creation"), "always");
});

test("subscription: starts after the trial, at the booked price and interval, idempotent", async () => {
  const end = new Date("2027-01-08T10:00:00Z");
  const { calls, trials } = recorder((_m, path) =>
    path === "/products" ? { id: "prod_1" } : { id: "sub_1", status: "trialing", items: { data: [{ current_period_end: end.getTime() / 1000 }] } });
  const s = await trials.startSubscription({
    orderId: "lease_1", customerId: "cus_1", paymentMethodId: "pm_1", amount: money(15000, "USD"), interval: "year", trialEnd: end, label: "Shop 01", idempotencyKey: "lease-trial:1",
  });
  const c = calls.find((x) => x.path === "/subscriptions")!;
  assert.equal(c.form.get("trial_end"), String(end.getTime() / 1000));
  assert.equal(c.form.get("items[0][price_data][unit_amount]"), "15000");
  assert.equal(c.form.get("items[0][price_data][recurring][interval]"), "year");
  assert.equal(c.form.get("default_payment_method"), "pm_1");
  assert.equal(c.headers["Idempotency-Key"], "lease-trial:1:subscription");
  assert.ok(c.headers["Stripe-Version"]);
  assert.deepEqual(s, { id: "sub_1", status: "trialing", cancelAtPeriodEnd: false, currentPeriodEnd: end });
});

test("events: card check, rent invoices (old and new invoice shape), subscription changes", () => {
  const ev = (type: string, object: Record<string, unknown>) => mapStripeEvent({ id: "e", type, created: 1_800_000_000, data: { object } });
  const hold = ev("checkout.session.completed", { id: "cs_1", payment_status: "unpaid", payment_intent: "pi_h", amount_total: 5000, currency: "eur", metadata: { order_id: "lease_1", kind: "rental_trial" } });
  assert.deepEqual(hold && [hold.type, hold.orderId, hold.providerPaymentId, hold.amount.amount], ["hold.authorized", "lease_1", "pi_h", 5000]);
  const now = ev("invoice.paid", { id: "in_1", amount_paid: 2000, currency: "eur", parent: { subscription_details: { subscription: "sub_1", metadata: { order_id: "lease_1" } } } });
  assert.deepEqual(now && [now.type, now.subscriptionId, now.invoiceId, now.orderId], ["subscription.paid", "sub_1", "in_1", "lease_1"]);
  assert.equal(ev("invoice.paid", { id: "in_1", amount_paid: 2000, currency: "eur", subscription: "sub_1" })?.subscriptionId, "sub_1");
  assert.equal(ev("invoice.paid", { id: "in_0", amount_paid: 0, currency: "eur", subscription: "sub_1" }), null, "the 0 invoice that opens a trial");
  assert.equal(ev("invoice.payment_failed", { id: "in_2", amount_due: 2000, currency: "eur", subscription: "sub_1" })?.type, "subscription.payment_failed");
  assert.equal(ev("customer.subscription.deleted", { id: "sub_1", currency: "eur", metadata: { order_id: "lease_1" } })?.type, "subscription.changed");
});

test("card page: creates our portal configuration once, then reuses it", async () => {
  const fresh = recorder((m, path) => (path.includes("configurations") ? (m === "GET" ? { data: [] } : { id: "bpc_new" }) : { url: "https://billing.stripe.com/x" }));
  assert.equal(await fresh.trials.billingPortalUrl("cus_1", "https://s.test/back"), "https://billing.stripe.com/x");
  assert.equal(fresh.calls.at(-1)!.form.get("configuration"), "bpc_new");
  const again = recorder((m, path) => (path.includes("configurations") ? { data: [{ id: "bpc_old", metadata: { app: "wego-shop-rentals" } }] } : { url: "u" }));
  await again.trials.billingPortalUrl("cus_1", "https://s.test/back");
  assert.equal(again.calls.filter((c) => c.method === "POST").length, 1);
  assert.equal(again.calls.at(-1)!.form.get("configuration"), "bpc_old");
});
