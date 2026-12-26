/** Commission, balances and withdrawals of rented shops on a real Postgres with the payment simulator. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import type { Tx } from "../../src/lib/db/client";
import { createConnectSimulator, type ConnectEvent } from "../../src/lib/payments/connect";
import { StripeApiError } from "../../src/lib/payments/stripe";
import { FEES_SETTING, renterShare, type FeeSettings } from "../../src/lib/tenants/checkout/fees";
import { addTracking, markDelivered, refundShopOrder, settleCommissions, startShopOrder, type ShopOrderRow } from "../../src/lib/tenants/checkout/orders";
import { CHECKOUT_SETTING, outsideLinksClosed, refreshStripe, saveSetup, setCheckoutEnabled, startStripe } from "../../src/lib/tenants/checkout/setup";
import { listWithdrawals, maintainWithdrawals, readEarnings, readWallets, withdraw } from "../../src/lib/tenants/checkout/wallet";
import { handleConnectWebhook } from "../../src/lib/tenants/checkout/webhook";
import { createProduct, getTenant, setSuspended, TenantError } from "../../src/lib/tenants/service";
import { startTestDb, type TestDb } from "./helpers";

let t: TestDb;
const sim = createConnectSimulator({ secret: "integration-test-secret", baseUrl: "http://localhost", env: "test" });
const FEES: FeeSettings = { percentBps: 1000, processingBps: 150, processingFixed: { EUR: 25, USD: 30 }, holdDays: 14, minWithdrawal: { EUR: 1000, USD: 1000 }, instant: true, onlyCheckout: false, next: null };
const set = (key: string, v: unknown) => t.sql`insert into public.store_settings (key, value) values (${key}, ${t.sql.json(JSON.parse(JSON.stringify(v)))}) on conflict (key) do update set value = excluded.value`;
const DAY = 86_400_000;
let n = 0;

before(async () => {
  t = await startTestDb("tenant-commission");
  await set(CHECKOUT_SETTING, true);
  await set(FEES_SETTING, FEES);
});
after(() => t.close());
beforeEach(() => {
  Object.assign(sim.state, { payoutError: null, feeError: null });
  sim.state.available.clear();
});

interface Shop { id: string; account: string; product: string }
/** A renter with a running shop, checkout on, and one product of €100 with free delivery. */
async function shop(price = 10_000): Promise<Shop> {
  const user = randomUUID();
  const k = ++n;
  const [row] = await t.sql<{ id: string }[]>`insert into public.tenant_accounts (user_id, brand_name, storefront_open) values (${user}, ${`Shop ${k}`}, true) returning id`;
  await t.sql`insert into public.shop_leases (reference, shop_id, plan, months, currency, amount, regular_amount, status, user_id, brand_name, contact_name, email, category, description, country, starts_at, ends_at, hold_expires_at, terms_accepted_at)
    values (${`RS-COMM${String(k).padStart(2, "0")}`}, ${`shop-${k + 1}`}, 'monthly', 1, 'EUR', 2000, 2000, 'active', ${user}, 'Shop', 'Test person', 'x@test.local', 'Pets', 'A test booking for commission.', 'FR', now() - interval '1 day', now() + interval '20 days', now(), now())`;
  const id = row!.id;
  await startStripe(t.sql, sim, (await getTenant(t.sql, id))!, { country: "FR", email: null, returnUrl: "http://localhost", refreshUrl: "http://localhost" });
  await saveSetup(t.sql, id, { currency: "EUR", legalName: "Test SAS", address: "1 rue de Test, 75001 Paris", country: "FR", registration: "123 456", vatId: null, supportEmail: `shop${k}@test.local`, shipCountries: ["FR"], shipPrice: 0, shipFreeFrom: null, shipDaysMin: 3, shipDaysMax: 5, returnsPolicy: "Send it back within 14 days.", terms: true });
  await refreshStripe(t.sql, sim, `sim_acct_${id}`);
  await setCheckoutEnabled(t.sql, id, true, true);
  const product = (await createProduct(t.sql, id, { title: "Thing", description: null, price, currency: "EUR", paymentUrl: null, publish: true })).id;
  return { id, account: `sim_acct_${id}`, product };
}
const order = async (id: string) => (await t.sql<ShopOrderRow[]>`select * from public.tenant_orders where id = ${id}`)[0]!;
const send = (e: object, account: string) => {
  const { rawBody, headers } = sim.signed({ eventId: randomUUID(), accountId: account, test: true, ...e } as ConnectEvent);
  return t.sql.begin((tx) => handleConnectWebhook(tx as unknown as Tx, sim, rawBody, headers));
};
/** A paid order, placed `daysAgo`, sent unless told otherwise. */
async function sale(s: Shop, daysAgo = 20, sent = true, platformFee?: number): Promise<string> {
  const { orderId } = await startShopOrder(t.sql, sim, { lines: [{ productId: s.product, optionId: null, quantity: 1 }], country: "FR" }, "http://localhost");
  const { session_id } = await order(orderId);
  const p = sim.payments.get(session_id!)!;
  Object.assign(p, { paid: true, paymentId: `pi_${orderId}`, email: "a@test.local", name: "Ann", shipTo: { name: "Ann", line1: "1 rue", line2: null, city: "Lyon", postalCode: "69001", region: null, country: "FR" }, ...(platformFee === undefined ? {} : { platformFee }) });
  await send({ type: "session.paid", sessionId: session_id, orderId }, s.account);
  if (sent) await addTracking(t.sql, s.id, orderId, { carrier: "DHL", number: "12345", url: null });
  await t.sql`update public.tenant_orders set paid_at = now() - make_interval(days => ${daysAgo}) where id = ${orderId}`;
  return orderId;
}
const wallet = async (s: Shop) => (await readWallets(t.sql, s.id, s.account))[0]!;
const take = (s: Shop, amount: number, o: object = {}) => withdraw(t.sql, sim, s.id, { amount, currency: "EUR", method: "standard", destinationId: null, ...o });

test("every sale: commission and card costs go to the platform, the order keeps its own rates", async () => {
  const s = await shop();
  const id = await sale(s);
  const o = await order(id);
  assert.deepEqual([o.commission_bps, o.commission, o.processing, renterShare(o)], [1000, 1000, 175, 8825]);
  assert.equal(sim.payments.get(o.session_id!)!.platformFee, 1175, "Stripe was told the same amount");
  await set(FEES_SETTING, { ...FEES, percentBps: 2000, holdDays: 30 });
  const later = await order(await sale(s));
  assert.deepEqual([later.commission, (await order(id)).commission, later.hold_days, o.hold_days], [2000, 1000, 30, 14]);
  await set(FEES_SETTING, FEES);
  await sale(s, 20, true, 1);
  assert.equal((await t.sql`select 1 from public.admin_notifications where title like 'Commission of%differs'`).length, 1, "the super admin hears about a wrong commission");
});

test("money unlocks when it was sent AND the waiting time is over AND nobody disputes it", async () => {
  const s = await shop();
  await sale(s, 20, false);
  await sale(s, 5, true);
  assert.deepEqual([(await wallet(s)).ready, (await wallet(s)).held], [0, 17_650]);
  assert.ok((await wallet(s)).nextUnlock! > new Date());
  const id = await sale(s, 14, true);
  const { paid_at } = await order(id);
  const at = async (ms: number) => (await readWallets(t.sql, s.id, s.account, new Date(paid_at!.getTime() + 14 * DAY + ms)))[0]!;
  assert.deepEqual([(await at(-60_000)).ready, (await at(60_000)).ready, (await at(0)).earned], [0, 8825, 26_475]);
  await t.sql`update public.tenant_orders set paid_at = paid_at - interval '1 hour' where id = ${id}`;
  assert.equal((await wallet(s)).ready, 8825);
  await send({ type: "disputed", paymentId: `pi_${id}`, reason: "fraudulent" }, s.account);
  assert.equal((await wallet(s)).ready, 0);
  await assert.rejects(take(s, 1000), /up to €0/);
});

test("withdrawals: never more than is ready, also with two clicks at once", async () => {
  const s = await shop();
  await sale(s);
  for (const bad of [0, -1, 1.5, NaN, 999, 8826, 1e12]) await assert.rejects(take(s, bad), TenantError, String(bad));
  const two = await Promise.allSettled([take(s, 8000), take(s, 8000), take(s, 8000)]);
  assert.equal(two.filter((r) => r.status === "fulfilled").length, 1);
  assert.deepEqual([(await wallet(s)).ready, (await wallet(s)).onTheWay], [825, 8000]);
  assert.equal([...sim.payouts.values()].filter((p) => p.accountId === s.account).length, 1);

  const [w] = await listWithdrawals(t.sql, s.id);
  await send({ type: "payout", payoutId: w!.provider_payout_id, withdrawalId: w!.id, status: "paid", failure: null }, s.account);
  assert.deepEqual([(await wallet(s)).withdrawn, (await wallet(s)).ready], [8000, 825]);
  // The bank sends it back days later.
  await send({ type: "payout", payoutId: w!.provider_payout_id, withdrawalId: w!.id, status: "failed", failure: "Account closed" }, s.account);
  assert.equal((await wallet(s)).ready, 8825);
  assert.equal((await t.sql`select 1 from public.email_outbox where dedupe_key = ${`shop-withdrawal:${w!.id}:failed`}`).length, 1);
  await send({ type: "payout", payoutId: w!.provider_payout_id, withdrawalId: w!.id, status: "paid", failure: null }, s.account);
  assert.equal((await wallet(s)).ready, 8825, "a late message can't revive it");

  const other = await shop();
  await assert.rejects(take(other, 1000), TenantError, "another renter has nothing to take");
  await assert.rejects(send({ type: "payout", payoutId: w!.provider_payout_id, withdrawalId: w!.id, status: "paid", failure: null }, other.account).then((r) => { if (r.status === "ignored") throw new TenantError("ignored"); }), TenantError);
});

test("Stripe says no: the money is free again. Stripe says nothing: it stays reserved and is asked again with the same key", async () => {
  const s = await shop();
  await sale(s);
  sim.state.payoutError = new StripeApiError("Insufficient funds", 400);
  await assert.rejects(take(s, 5000), /didn't accept/);
  assert.equal((await wallet(s)).ready, 8825);
  sim.state.payoutError = new TypeError("fetch failed");
  assert.equal(await take(s, 5000), "unknown");
  assert.equal((await wallet(s)).ready, 3825, "might have worked, so it counts");
  sim.state.payoutError = null;
  await t.sql`update public.tenant_withdrawals set created_at = now() - interval '1 hour' where status = 'requested'`;
  assert.equal((await maintainWithdrawals(t.sql, sim)).retried, 1);
  assert.deepEqual((await listWithdrawals(t.sql, s.id)).map((w) => w.status).sort(), ["failed", "on_the_way"]);
  assert.equal([...sim.payouts.values()].filter((p) => p.accountId === s.account).length, 1);
  // After a day the key is no longer safe: a human looks instead.
  sim.state.payoutError = new TypeError("fetch failed");
  await take(s, 2000);
  sim.state.payoutError = null;
  await t.sql`update public.tenant_withdrawals set created_at = now() - interval '2 days' where status = 'requested'`;
  assert.equal((await maintainWithdrawals(t.sql, sim)).retried, 0);
  assert.equal((await t.sql`select 1 from public.admin_notifications where dedupe_key like 'withdrawal-lost:%'`).length, 1);
});

test("where and how: known accounts only, instant only where allowed, settled money only", async () => {
  const s = await shop();
  await sale(s);
  await assert.rejects(take(s, 5000, { destinationId: "ba_of_someone_else" }), /where the money should go/);
  await assert.rejects(take(s, 5000, { destinationId: "sim_ba", method: "instant" }), /Instant/);
  sim.state.available.set(s.account, 3000);
  await assert.rejects(take(s, 5000), /still settling.*€30\.00/);
  await take(s, 3000, { destinationId: "sim_card", method: "instant" });
  assert.deepEqual((await listWithdrawals(t.sql, s.id)).map((w) => [w.method, w.destination]), [["instant", "Test debit card •••• 5556"]]);
  await set(FEES_SETTING, { ...FEES, instant: false });
  await assert.rejects(take(s, 1000, { destinationId: "sim_card", method: "instant" }), /Instant/);
  await set(FEES_SETTING, FEES);
  await setSuspended(t.sql, s.id, true, "check");
  await assert.rejects(take(s, 1000), /paused/);
});

test("refunds give the commission back in step; a failure is made good later; nothing is returned twice", async () => {
  const s = await shop();
  const id = await sale(s);
  const back = () => sim.feeReturns.filter((r) => r.paymentId === `pi_${id}`).map((r) => r.amount);
  await refundShopOrder(t.sql, sim, s.id, id, 3333);
  assert.deepEqual(back(), [333]);
  sim.state.feeError = new StripeApiError("not booked yet", 409);
  await refundShopOrder(t.sql, sim, s.id, id, 3333);
  assert.deepEqual([(await order(id)).commission_returned, (await order(id)).refunded_total], [333, 6666], "the shopper has their money either way");
  sim.state.feeError = null;
  assert.equal(await settleCommissions(t.sql, sim), 1);
  assert.equal(await settleCommissions(t.sql, sim), 0);
  assert.deepEqual(back(), [333, 334]);
  await send({ type: "refunded", paymentId: `pi_${id}`, refundedTotal: 10_000 }, s.account); // the rest, made at Stripe
  await settleCommissions(t.sql, sim);
  const o = await order(id);
  assert.deepEqual([back().reduce((a, b) => a + b, 0), o.commission_returned, o.status, renterShare(o)], [1000, 1000, "refunded", -175]);
  assert.equal((await wallet(s)).earned, -175, "Stripe keeps its card fee, so it is taken off the renter's next sales");
  await sale(s);
  assert.equal((await wallet(s)).ready, 8825 - 175);
});

test("a refund after the withdrawal is taken off the next sales", async () => {
  const s = await shop();
  const id = await sale(s);
  await take(s, 8825);
  await refundShopOrder(t.sql, sim, s.id, id, 10_000);
  assert.equal((await wallet(s)).ready, 0);
  await sale(s);
  assert.equal((await wallet(s)).ready, 0, "8825 earned, 9000 owed");
  await sale(s);
  assert.equal((await wallet(s)).ready, 8825 * 2 - 9000);
});

test("money can't wait past Stripe's limit: it leaves by itself, or the super admin is told", async () => {
  const s = await shop();
  await sale(s, 80);
  await sale(s, 20);
  await sale(s, 2);
  const stuck = await shop();
  await sale(stuck, 80, false);
  const r = await maintainWithdrawals(t.sql, sim);
  assert.equal(r.automatic, 1);
  assert.deepEqual((await listWithdrawals(t.sql, s.id)).map((w) => [w.amount, w.automatic]), [[17_650, true]]);
  assert.equal((await listWithdrawals(t.sql, stuck.id)).length, 0);
  assert.equal((await t.sql`select 1 from public.admin_notifications where dedupe_key like ${`withdrawal-old:${stuck.id}%`}`).length, 1);
  assert.equal((await maintainWithdrawals(t.sql, sim)).automatic, 0);
});

test("the platform's earnings match the orders", async () => {
  const s = await shop(1995);
  const id = await sale(s, 0);
  await sale(s, 0);
  await refundShopOrder(t.sql, sim, s.id, id, 1995);
  const now = Date.now();
  const mine = (await readEarnings(t.sql, true, new Date(now - DAY), new Date(now + DAY))).filter((r) => r.tenant_id === s.id);
  assert.deepEqual(mine.map(({ orders, sales, commission, processing }) => ({ orders, sales, commission, processing })), [{ orders: 2, sales: 1995, commission: 200, processing: 110 }]);
  assert.equal((await readEarnings(t.sql, false, new Date(0), new Date(now + DAY))).length, 0, "test and real sales are never mixed");
  await markDelivered(t.sql, s.id, id).catch((e) => assert.ok(e instanceof TenantError));
});

test("only-checkout closes outside links with real payments, never because of a test", async () => {
  await set(FEES_SETTING, { ...FEES, onlyCheckout: true });
  const live = { ...sim, isTest: false };
  assert.deepEqual([await outsideLinksClosed(t.sql, live), await outsideLinksClosed(t.sql, sim), await outsideLinksClosed(t.sql, null)], [true, false, false]);
  await set(FEES_SETTING, FEES);
  assert.equal(await outsideLinksClosed(t.sql, live), false);
});
