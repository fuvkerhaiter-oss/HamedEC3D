import { createHmac } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { connectProvider, createStripeConnect, mapConnectEvent, mapSession, SHOP_ORDER_PREFIX } from "../../src/lib/payments/connect";
import { StripeApiError } from "../../src/lib/payments/stripe";
import { canMove, missingSteps, totalsOf, type CheckoutSetup } from "../../src/lib/tenants/checkout/rules";
import { CheckoutInput, OptionsInput, TrackingInput } from "../../src/lib/tenants/schema";
import { orderProfit } from "../../src/lib/tenants/checkout/orders";

test("totals in whole cents, one delivery price per order, free from an amount", () => {
  assert.deepEqual(totalsOf([{ unitPrice: 1990, quantity: 2 }, { unitPrice: 5, quantity: 1 }], { price: 490, freeFrom: 5000 }), { items: 3985, shipping: 490, total: 4475 });
  assert.equal(totalsOf([{ unitPrice: 2500, quantity: 2 }], { price: 490, freeFrom: 5000 }).shipping, 0);
  assert.throws(() => totalsOf([], { price: 0, freeFrom: null }));
  assert.throws(() => totalsOf([{ unitPrice: 10.5, quantity: 1 }], { price: 0, freeFrom: null }));
});

test("order states: no shortcuts, a finished refund is final", () => {
  assert.ok(canMove("pending", "paid") && canMove("cancelled", "paid") && canMove("paid", "shipped") && canMove("delivered", "refunded"));
  for (const [a, b] of [["pending", "shipped"], ["pending", "refunded"], ["cancelled", "shipped"], ["refunded", "paid"], ["shipped", "ordered"], ["paid", "delivered"], ["paid", "cancelled"]] as const) assert.equal(canMove(a, b), false, `${a} → ${b}`);
  assert.equal(orderProfit({ total: 5000, refunded_total: 1000 }, [{ supplier_cost: 700, quantity: 2 }]), 2600);
  assert.equal(orderProfit({ total: 5000, refunded_total: 0 }, [{ supplier_cost: null, quantity: 1 }]), null);
});

const ready: CheckoutSetup = {
  stripe_account_id: "acct_1", stripe_test: true, charges_enabled: true, details_submitted: true, enabled: true, currency: "EUR", legal_name: "Paws SAS", address: "1 rue de Test, 75001 Paris", country: "FR", registration: "123", vat_id: null,
  support_email: "a@b.co", ship_countries: ["FR"], ship_price: 490, ship_free_from: null, ship_days_min: 5, ship_days_max: 9, returns_policy: "Send it back within 14 days.", accepted_terms_at: new Date(),
};
test("a shop opens its checkout only with everything in place, and never across test and live", () => {
  assert.deepEqual(missingSteps(ready, true), []);
  assert.deepEqual(missingSteps(null, true), ["stripe", "seller", "delivery"]);
  assert.deepEqual(missingSteps(ready, false), ["stripe"], "a test account can't sell in live mode");
  assert.deepEqual(missingSteps({ ...ready, charges_enabled: false }, true), ["stripe"]);
  assert.deepEqual(missingSteps({ ...ready, accepted_terms_at: null }, true), ["seller"]);
  assert.deepEqual(missingSteps({ ...ready, ship_countries: [] }, true), ["delivery"]);
});

test("renter forms: checked and turned into cents", () => {
  const form = { currency: "EUR", legalName: "Paws SAS", address: "1 rue de Test, 75001 Paris", country: "FR", registration: "123 456 789", supportEmail: "Help@Paws.co", shipCountries: ["FR", "DE", "FR"], shipPrice: "4,90", shipFreeFrom: "", shipDaysMin: "5", shipDaysMax: "9", returnsPolicy: "Send it back within 14 days.", terms: "on" };
  const ok = CheckoutInput.parse(form);
  assert.deepEqual([ok.shipPrice, ok.shipFreeFrom, ok.shipCountries, ok.supportEmail], [490, null, ["FR", "DE"], "help@paws.co"]);
  for (const bad of [{ shipCountries: "CN" }, { shipCountries: undefined }, { shipDaysMax: "3" }, { terms: undefined }, { returnsPolicy: "no" }, { shipPrice: "-1" }, { country: "France" }]) assert.equal(CheckoutInput.safeParse({ ...form, ...bad }).success, false, JSON.stringify(bad));
  assert.deepEqual(OptionsInput.parse('[{"label":" M ","price":"19.90","cost":"","available":true}]'), [{ label: "M", price: 1990, cost: null, available: true }]);
  for (const bad of ["{", "{}", '[{"label":"","price":"1","available":true}]', '[{"label":"M","price":"0","available":true}]']) assert.equal(OptionsInput.safeParse(bad).success, false, bad);
  assert.equal(TrackingInput.safeParse({ carrier: "DHL", number: "123456", url: "javascript:alert(1)" }).success, false);
});

test("Stripe requests: standard accounts, payments made on the renter's own account", async () => {
  const calls: { url: string; headers: Record<string, string>; body: URLSearchParams }[] = [];
  const reply: Record<string, object> = { "/accounts": { id: "acct_9" }, "/account_links": { url: "https://connect.stripe.com/x" }, "/checkout/sessions": { id: "cs_1", url: "https://checkout.stripe.com/x" }, "/refunds": { id: "re_1", status: "succeeded" } };
  const fake = (async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string>, body: new URLSearchParams(String(init.body ?? "")) });
    return Response.json(reply[url.replace("https://api.stripe.com/v1", "")] ?? {});
  }) as unknown as typeof fetch;
  const c = createStripeConnect({ secretKey: "sk_test_x", webhookSecret: "whsec_connect", fetch: fake, now: () => 1_000_000 });
  assert.equal(await c.createAccount({ tenantId: "t1", email: "a@b.co", country: "FR", website: null }), "acct_9");
  const a = calls[0]!.body;
  assert.deepEqual([a.get("controller[stripe_dashboard][type]"), a.get("controller[requirement_collection]"), a.get("controller[losses][payments]"), a.get("controller[fees][payer]")], ["full", "stripe", "stripe", "account"]);
  await c.createCheckout({ accountId: "acct_9", orderId: "o1", label: "S-1", currency: "EUR", lines: [{ name: "Toy", unitAmount: 1990, quantity: 2, imageUrl: "http://localhost/x.webp" }], shipping: { amount: 490, label: "Delivery", daysMin: 5, daysMax: 9 }, country: "FR", successUrl: "https://s/ok", cancelUrl: "https://s/no", notice: "n" });
  const s = calls[1]!;
  assert.equal(s.headers["Stripe-Account"], "acct_9");
  assert.equal(s.headers["Idempotency-Key"], "shop-order:o1");
  assert.equal(s.body.get("line_items[0][price_data][unit_amount]"), "1990");
  assert.equal(s.body.get("shipping_address_collection[allowed_countries][0]"), "FR");
  assert.equal(s.body.get("client_reference_id"), "shoporder_o1");
  assert.equal(s.body.get("line_items[0][price_data][product_data][images][0]"), null, "only public https pictures");
  assert.equal(s.body.get("payment_intent_data[application_fee_amount]"), null, "we take nothing from the sale");
  await c.refund("acct_9", "pi_1", 500, "k1");
  assert.equal(calls[2]!.headers["Stripe-Account"], "acct_9");
  reply["/refunds"] = { id: "re_2", status: "failed" };
  await assert.rejects(c.refund("acct_9", "pi_1", 500, "k2"), StripeApiError);
});

test("Stripe messages: signature, renter accounts only, address in both known places", async () => {
  const now = 1_700_000_000;
  const c = createStripeConnect({ secretKey: "sk_test_x", webhookSecret: "whsec_connect", now: () => now });
  const raw = JSON.stringify({ id: "evt_1", type: "checkout.session.completed", account: "acct_9", livemode: false, data: { object: { id: "cs_1", payment_status: "paid", client_reference_id: `${SHOP_ORDER_PREFIX}o1` } } });
  const signed = (secret: string) => new Headers({ "stripe-signature": `t=${now},v1=${createHmac("sha256", secret).update(`${now}.${raw}`).digest("hex")}` });
  assert.deepEqual(await c.verifyWebhook(raw, signed("whsec_connect")), { eventId: "evt_1", accountId: "acct_9", test: true, type: "session.paid", sessionId: "cs_1", orderId: "o1" });
  await assert.rejects(c.verifyWebhook(raw, signed("whsec_other")));
  const e = (type: string, object: object, account: string | undefined = "acct_9") => mapConnectEvent({ id: "e", type, account, data: { object: object as Record<string, unknown> } });
  assert.equal(e("checkout.session.completed", { id: "cs", payment_status: "unpaid" }), null);
  assert.equal(e("charge.refunded", { payment_intent: "pi", amount_refunded: 5 }, ""), null, "our own account's messages are not for this address");
  assert.equal(e("invoice.paid", {}), null);

  const base = { currency: "eur", amount_total: 4470, payment_status: "paid", payment_intent: "pi_1", client_reference_id: "shoporder_o1", customer_details: { email: "x@y.z", name: "Card Name", phone: "+33" } };
  const ship = { name: "Ann", address: { line1: "1 rue", city: "Paris", postal_code: "75001", country: "FR" } };
  for (const p of [mapSession({ ...base, collected_information: { shipping_details: ship } }), mapSession({ ...base, shipping_details: ship })]) {
    assert.deepEqual(p.shipTo, { name: "Ann", line1: "1 rue", line2: null, city: "Paris", postalCode: "75001", region: null, country: "FR" });
    assert.deepEqual([p.orderId, p.paid, p.amount, p.currency], ["o1", true, 4470, "EUR"]);
  }
  assert.equal(mapSession({ ...base, client_reference_id: "lease_1" }).orderId, null);
});

test("no renter payments without their own webhook secret; the simulator never runs in production", () => {
  const live = { NODE_ENV: "production", STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_a" } as NodeJS.ProcessEnv;
  assert.match(connectProvider(live).reason!, /STRIPE_CONNECT_WEBHOOK_SECRET/);
  assert.equal(connectProvider({ ...live, STRIPE_CONNECT_WEBHOOK_SECRET: "whsec_b" }).provider!.id, "stripe");
  assert.equal(connectProvider({ ...live, STRIPE_SECRET_KEY: "sk_live_x", STRIPE_CONNECT_WEBHOOK_SECRET: "whsec_b" }).provider, null, "live keys need STRIPE_ALLOW_LIVE");
  const sim = { PAYMENT_PROVIDER: "dev-simulator", DEV_PAYMENT_WEBHOOK_SECRET: "a-long-enough-secret" };
  assert.equal(connectProvider({ ...sim, NODE_ENV: "development" } as NodeJS.ProcessEnv).provider!.id, "dev-simulator");
  assert.equal(connectProvider({ ...sim, NODE_ENV: "production" } as NodeJS.ProcessEnv).provider, null);
});
