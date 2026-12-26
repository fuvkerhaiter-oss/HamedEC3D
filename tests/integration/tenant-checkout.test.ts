/** Orders at renters' shops on a real Postgres with the payment simulator: from the buy page to the refund. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { shopOrderToken, verifyShopOrderToken } from "../../src/lib/checkout/order-link";
import type { Tx } from "../../src/lib/db/client";
import { createConnectSimulator, type ConnectEvent, type ShopPayment } from "../../src/lib/payments/connect";
import { addTracking, closeStaleShopOrders, countShopOrders, getShopOrder, listShopOrders, loadBuyShop, markDelivered, markOrdered, refundShopOrder, shopperOrder, startShopOrder } from "../../src/lib/tenants/checkout/orders";
import { CHECKOUT_SETTING, getSetup, listOptions, openCheckouts, ordersVisible, saveOptions, saveSetup, setCheckoutEnabled, startStripe } from "../../src/lib/tenants/checkout/setup";
import { FEES_SETTING, type FeeSettings } from "../../src/lib/tenants/checkout/fees";
import { handleConnectWebhook } from "../../src/lib/tenants/checkout/webhook";
import { cleanupOrphans } from "../../src/lib/admin/services/images";
import type { MediaStorage } from "../../src/lib/media/storage";
import { createProduct, deleteProduct, getTenant, newImageKey, removeImageIfUnused, setProductImage, setProductHidden, setProductStatus, setSupplier, setSuspended, TenantError } from "../../src/lib/tenants/service";
import { startTestDb, type TestDb } from "./helpers";

let t: TestDb;
let a: string;
let b: string;
let toy: string;
let bed: string;
const sim = createConnectSimulator({ secret: "integration-test-secret", baseUrl: "http://localhost", env: "test" });
const SITE = "http://localhost";
const setup = { currency: "EUR" as const, legalName: "Paws SAS", address: "1 rue de Test, 75001 Paris", country: "FR", registration: "123 456 789", vatId: null, supportEmail: "help@paws.test", shipCountries: ["FR", "DE"], shipPrice: 490, shipFreeFrom: 10000, shipDaysMin: 5, shipDaysMax: 9, returnsPolicy: "Send it back within 14 days.", terms: true };
const FEES: FeeSettings = { percentBps: 1000, processingBps: 150, processingFixed: { EUR: 25, USD: 30 }, holdDays: 14, minWithdrawal: { EUR: 1000, USD: 1000 }, instant: false, onlyCheckout: false, next: null };
const setFees = (f: FeeSettings | null) => t.sql`insert into public.store_settings (key, value) values (${FEES_SETTING}, ${t.sql.json(JSON.parse(JSON.stringify(f ?? {})))}) on conflict (key) do update set value = excluded.value`;
const allow = (on: boolean) => t.sql`insert into public.store_settings (key, value) values (${CHECKOUT_SETTING}, ${t.sql.json(on)}) on conflict (key) do update set value = excluded.value`;

before(async () => {
  t = await startTestDb("tenant-checkout");
  const tenant = async (name: string, shop: string, ref: string) => {
    const user = randomUUID();
    const [row] = await t.sql<{ id: string }[]>`insert into public.tenant_accounts (user_id, brand_name, storefront_open) values (${user}, ${name}, true) returning id`;
    await t.sql`insert into public.shop_leases (reference, shop_id, plan, months, currency, amount, regular_amount, status, user_id, brand_name, contact_name, email, category, description, country, starts_at, ends_at, hold_expires_at, terms_accepted_at)
      values (${ref}, ${shop}, 'monthly', 1, 'EUR', 2000, 2000, 'active', ${user}, ${name}, 'Test person', 'x@test.local', 'Pets', 'A test booking for checkout.', 'FR', now() - interval '1 day', now() + interval '20 days', now(), now())`;
    return row!.id;
  };
  [a, b] = [await tenant("Paws", "shop-2", "RS-TEST04"), await tenant("Other", "shop-3", "RS-TEST05")];
  const make = async (title: string, price: number) => (await createProduct(t.sql, a, { title, description: null, price, currency: "EUR", paymentUrl: null, publish: true })).id;
  [toy, bed] = [await make("Rope toy", 1990), await make("Dog bed", 3900)];
});
after(() => t.close());

const send = (event: ConnectEvent) => {
  const { rawBody, headers } = sim.signed(event);
  return t.sql.begin((tx) => handleConnectWebhook(tx as unknown as Tx, sim, rawBody, headers));
};
const account = () => `sim_acct_${a}`;
const ev = (o: object) => ({ eventId: randomUUID(), accountId: account(), test: true, ...o }) as ConnectEvent;
const row = async (id: string) => (await t.sql<{ status: string; review: string | null; refunded_total: number; session_id: string; total: number; payment_id: string }[]>`select * from public.tenant_orders where id = ${id}`)[0]!;
const mails = (id: string) => t.sql<{ template: string; to_address: string; body_text: string }[]>`select template, to_address, body_text from public.email_outbox where dedupe_key like ${`shop-order:${id}:%`} order by created_at, template`;
async function pay(orderId: string, o: Partial<ShopPayment> = {}) {
  const { session_id } = await row(orderId);
  const p = sim.payments.get(session_id)!;
  Object.assign(p, { paid: true, paymentId: `sim_pi_${orderId}`, email: "ann@test.local", name: "Ann", phone: "+33600000000", shipTo: { name: "Ann Test", line1: "2 rue du Parc", line2: null, city: "Lyon", postalCode: "69001", region: null, country: "FR" } }, o);
  return send(ev({ type: "session.paid", sessionId: session_id, orderId }));
}
const buy = async (lines = [{ productId: toy, optionId: null as string | null, quantity: 2 }], country = "FR") => (await startShopOrder(t.sql, sim, { lines, country }, SITE)).orderId;

test("nothing can be bought until the super admin, Stripe and the renter all say yes", async () => {
  assert.equal(await loadBuyShop(t.sql, sim, toy), null);
  await startStripe(t.sql, sim, (await getTenant(t.sql, a))!, { country: "FR", email: null, returnUrl: SITE, refreshUrl: SITE });
  assert.equal((await getSetup(t.sql, a))!.stripe_account_id, account());
  await assert.rejects(setCheckoutEnabled(t.sql, a, true, true), TenantError);
  await saveSetup(t.sql, a, setup);
  await setFees(FEES);
  await assert.rejects(setCheckoutEnabled(t.sql, a, true, true), TenantError, "Stripe hasn't approved the account yet");
  assert.equal((await send(ev({ type: "account.updated" }))).status, "processed");
  await setCheckoutEnabled(t.sql, a, true, true);
  assert.equal((await openCheckouts(t.sql, [a, b], true)).size, 0, "the super admin's switch is still off");
  await allow(true);
  assert.deepEqual([...(await openCheckouts(t.sql, [a, b], true))], [[a, "EUR"]]);
  await setFees(null);
  assert.equal((await openCheckouts(t.sql, [a], true)).size, 0, "no sale without clear rates");
  await setFees(FEES);
  assert.equal((await openCheckouts(t.sql, [a], false)).size, 0, "a test account never sells in live mode");
  assert.equal((await loadBuyShop(t.sql, sim, toy))!.products.length, 2);
});

test("an order is priced by the server and paid only when Stripe's records say so", async () => {
  await setSupplier(t.sql, a, toy, { supplierUrl: "https://supplier.example/toy", supplierCost: 500, supplierNote: "blue" });
  const id = await buy([{ productId: toy, optionId: null, quantity: 2 }, { productId: bed, optionId: null, quantity: 1 }]);
  const o = await row(id);
  assert.equal(o.total, 1990 * 2 + 3900 + 490);
  assert.equal(o.status, "pending");
  assert.deepEqual(await listShopOrders(t.sql, a, "all"), [], "open payment pages aren't orders yet");

  // A message that claims "paid" while Stripe's record says it isn't.
  await send(ev({ type: "session.paid", sessionId: o.session_id, orderId: id }));
  assert.equal((await row(id)).status, "pending");
  // Forged and foreign messages.
  const forged = sim.signed(ev({ type: "session.paid", sessionId: o.session_id, orderId: id }));
  await assert.rejects(t.sql.begin((tx) => handleConnectWebhook(tx as unknown as Tx, sim, forged.rawBody.replace("true", "true "), forged.headers)), /signature/);
  Object.assign(sim.payments.get(o.session_id)!, { paid: true, paymentId: "sim_pi_x" });
  await send({ ...ev({ type: "session.paid", sessionId: o.session_id, orderId: id }), accountId: `sim_acct_${b}` } as ConnectEvent);
  await send({ ...ev({ type: "session.paid", sessionId: o.session_id, orderId: id }), test: false } as ConnectEvent);
  assert.equal((await row(id)).status, "pending", "another account or live mode can't pay this order");

  assert.equal((await pay(id)).status, "processed");
  assert.equal((await row(id)).status, "paid");
  assert.equal((await pay(id)).status, "ignored", "a second message changes nothing");
  const sent = await mails(id);
  assert.deepEqual(sent.map((m) => [m.template, m.to_address]).sort(), [["shop_order_new", "help@paws.test"], ["shop_order_paid", "ann@test.local"]]);
  const toShopper = sent.find((m) => m.template === "shop_order_paid")!.body_text;
  assert.match(toShopper, /Paws SAS[\s\S]*Registration: 123 456 789[\s\S]*Send it back within 14 days/);
  assert.doesNotMatch(toShopper + JSON.stringify(await shopperOrder(t.sql, id)), /supplier|blue/, "suppliers stay private");

  const full = (await getShopOrder(t.sql, a, id))!;
  assert.equal(full.order.ship_to!.city, "Lyon");
  assert.deepEqual([full.items[0]!.supplier_cost, full.items[0]!.supplier_note, full.items[1]!.supplier_cost], [500, "blue", null]);
  assert.equal(await getShopOrder(t.sql, b, id), null, "another renter can't see it");
  assert.equal(verifyShopOrderToken(id, shopOrderToken(id)), true);
  assert.equal(verifyShopOrderToken(id, shopOrderToken(randomUUID())), false);
});

test("the same message twice is handled once", async () => {
  const id = await buy();
  const { session_id } = await row(id);
  Object.assign(sim.payments.get(session_id)!, { paid: true, paymentId: `sim_pi_${id}` });
  const e = ev({ type: "session.paid", sessionId: session_id, orderId: id });
  assert.equal((await send(e)).status, "processed");
  assert.equal((await send(e)).status, "duplicate");
  assert.match((await row(id)).review!, /no delivery address/);
});

test("a wrong amount is never counted as paid; a wrong country is flagged", async () => {
  const id = await buy();
  await pay(id, { amount: 100 });
  assert.equal((await row(id)).status, "pending");
  assert.match((await row(id)).review!, /Stripe received 100 EUR/);
  assert.ok((await listShopOrders(t.sql, a, "todo")).some((o) => o.id === id), "the renter sees it");
  const other = await buy();
  await pay(other, { shipTo: { name: "X", line1: "1 St", line2: null, city: "Berlin", postalCode: "10115", region: null, country: "DE" } });
  assert.equal((await row(other)).status, "paid");
  assert.match((await row(other)).review!, /DE, but delivery was paid for FR/);
});

test("bad orders are refused before any payment page opens", async () => {
  const pages = sim.payments.size;
  const line = { productId: toy, optionId: null, quantity: 1 };
  await assert.rejects(buy([]), TenantError);
  await assert.rejects(buy([line], "US"), /doesn't deliver/);
  for (const quantity of [0, -1, 1.5, 11, NaN]) await assert.rejects(buy([{ ...line, quantity }]), /1 to 10/);
  await assert.rejects(buy([line, line]), /listed twice/);
  await assert.rejects(buy([line, { ...line, productId: randomUUID() }]), /no longer for sale/);
  const foreign = await createProduct(t.sql, b, { title: "Not yours", description: null, price: 100, currency: "EUR", paymentUrl: null, publish: true });
  await assert.rejects(buy([line, { ...line, productId: foreign.id }]), /no longer for sale/, "no products of another shop");
  await assert.rejects(buy([{ ...line, productId: foreign.id }]), /can't take orders/);
  await setProductHidden(t.sql, bed, true, "check");
  await assert.rejects(buy([line, { ...line, productId: bed }]), /no longer for sale/);
  await setProductHidden(t.sql, bed, false, null);
  await setProductStatus(t.sql, a, toy, false);
  await assert.rejects(buy([line]), TenantError);
  await setProductStatus(t.sql, a, toy, true);
  await setSuspended(t.sql, a, true, "check");
  await assert.rejects(buy([line]), TenantError);
  await setSuspended(t.sql, a, false, null);
  assert.equal(sim.payments.size, pages);
});

test("sizes: own price and cost, sold-out ones refused, saved again without losing their identity", async () => {
  await saveOptions(t.sql, a, bed, [{ label: "S", price: 2900, cost: 900, available: true }, { label: "L", price: 4900, cost: null, available: true }, { label: "XL", price: 100, cost: null, available: false }]);
  const [s, l, xl] = await listOptions(t.sql, [bed]);
  assert.equal((await t.sql`select price from public.tenant_products where id = ${bed}`)[0]!.price, 2900, "shelf price = lowest one for sale");
  await assert.rejects(buy([{ productId: bed, optionId: null, quantity: 1 }]), /Choose an option/);
  await assert.rejects(buy([{ productId: bed, optionId: xl!.id, quantity: 1 }]), /sold out/);
  const id = await buy([{ productId: bed, optionId: s!.id, quantity: 1 }, { productId: bed, optionId: l!.id, quantity: 2 }]);
  assert.deepEqual([(await row(id)).total], [2900 + 9800], "free delivery from 100 €");
  assert.deepEqual((await getShopOrder(t.sql, a, id))!.items.map((i) => [i.option_label, i.unit_price, i.supplier_cost]), [["S", 2900, 900], ["L", 4900, null]]);
  await saveOptions(t.sql, a, bed, [{ label: "L", price: 5000, cost: null, available: true }]);
  assert.deepEqual((await listOptions(t.sql, [bed])).map((o) => [o.id, o.price]), [[l!.id, 5000]]);
  await assert.rejects(saveOptions(t.sql, b, bed, []), TenantError);
  await saveOptions(t.sql, a, bed, []);
});

test("a bought product's photo stays with the order after the product is deleted", async () => {
  const gone = await createProduct(t.sql, a, { title: "Old toy", description: null, price: 500, currency: "EUR", paymentUrl: null, publish: true });
  const key = newImageKey(a);
  await setProductImage(t.sql, a, gone.id, "local", key);
  const id = await buy([{ productId: gone.id, optionId: null, quantity: 1 }]);
  const removed: string[] = [];
  const storage = { driver: "local", bucket: "local", put: async () => {}, list: async () => [{ key, createdAt: new Date(0) }], remove: async (k: string[]) => void removed.push(...k) } as MediaStorage;
  await deleteProduct(t.sql, a, gone.id);
  await removeImageIfUnused(t.sql, storage, "local", key);
  await cleanupOrphans(t.sql, storage, null, 0);
  assert.deepEqual(removed, []);
  assert.equal((await getShopOrder(t.sql, a, id))!.items[0]!.image_path, key);
});

test("supplier order, tracking, delivery: each step once and in order, with one email", async () => {
  const id = await buy();
  await assert.rejects(addTracking(t.sql, a, id, { carrier: "DHL", number: "12345", url: null }), TenantError, "not paid yet");
  await pay(id);
  await assert.rejects(markOrdered(t.sql, b, id, null), TenantError);
  await markOrdered(t.sql, a, id, "AE-1");
  await markOrdered(t.sql, a, id, "AE-2");
  await assert.rejects(markDelivered(t.sql, a, id), TenantError);
  await addTracking(t.sql, a, id, { carrier: "DHL", number: "12345", url: "https://track.example/12345" });
  await addTracking(t.sql, a, id, { carrier: "DHL", number: "99999", url: null });
  await markDelivered(t.sql, a, id);
  const { order, events } = (await getShopOrder(t.sql, a, id))!;
  assert.deepEqual([order.status, order.supplier_ref, order.tracking_number], ["delivered", "AE-2", "99999"]);
  assert.deepEqual(events.map((e) => e.kind), ["pending", "paid", "ordered", "shipped", "tracking_changed", "delivered"]);
  assert.equal((await mails(id)).filter((m) => m.template === "shop_order_shipped").length, 1);
});

test("refunds: never more than paid, never twice, also when made at Stripe", async () => {
  const id = await buy();
  await assert.rejects(refundShopOrder(t.sql, sim, a, id, 100), /never paid/);
  await pay(id);
  const { total, payment_id } = await row(id);
  await assert.rejects(refundShopOrder(t.sql, sim, b, id, 100), TenantError);
  for (const n of [0, -5, 1.5, total + 1]) await assert.rejects(refundShopOrder(t.sql, sim, a, id, n), TenantError);
  // Two clicks at once: together more than was paid.
  const two = await Promise.allSettled([refundShopOrder(t.sql, sim, a, id, total - 100), refundShopOrder(t.sql, sim, a, id, total - 100)]);
  assert.equal(two.filter((r) => r.status === "fulfilled").length, 1);
  assert.deepEqual([(await row(id)).refunded_total, (await row(id)).status], [total - 100, "paid"]);
  assert.equal((await send(ev({ type: "refunded", paymentId: payment_id, refundedTotal: total - 100 }))).status, "ignored", "Stripe's echo of our own refund");
  await send(ev({ type: "refunded", paymentId: payment_id, refundedTotal: total }));
  assert.equal((await row(id)).status, "refunded");
  assert.equal((await mails(id)).filter((m) => m.template === "shop_order_refunded").length, 2);
  await assert.rejects(refundShopOrder(t.sql, sim, a, id, 1), TenantError);
});

test("closed pages, late payments, disputes and a disconnected account", async () => {
  const id = await buy();
  const { session_id } = await row(id);
  await send(ev({ type: "session.closed", sessionId: "sim_cs_old", orderId: id }));
  assert.equal((await row(id)).status, "pending", "an older page doesn't close the order");
  await send(ev({ type: "session.closed", sessionId: session_id, orderId: id }));
  assert.equal((await row(id)).status, "cancelled");
  await pay(id);
  assert.equal((await row(id)).status, "paid", "the money was taken, so the order counts");
  await send(ev({ type: "disputed", paymentId: (await row(id)).payment_id, reason: "fraudulent" }));
  assert.match((await row(id)).review!, /disputed/);

  const old = await buy();
  await t.sql`update public.tenant_orders set created_at = now() - interval '3 days' where id = ${old}`;
  assert.equal(await closeStaleShopOrders(t.sql), 1);
  assert.ok((await countShopOrders(t.sql, a)).all >= 6);

  await allow(false);
  assert.equal(await ordersVisible(t.sql, a), true, "paid orders stay reachable when the switch is turned off");
  assert.equal(await ordersVisible(t.sql, b), false);
  await assert.rejects(buy(), TenantError);
  await allow(true);
  await send(ev({ type: "account.disconnected" }));
  assert.equal((await getSetup(t.sql, a))!.enabled, false);
  await assert.rejects(buy(), TenantError);
});
