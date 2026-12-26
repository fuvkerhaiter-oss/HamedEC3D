/**
 * Orders at renters' shops. Prices come from the database only; an order counts as paid only after Stripe's own
 * records confirm it (./webhook.ts). Every status change goes through `move`, which writes the order's history.
 */
import { shopOrderToken } from "../../checkout/order-link";
import { inTx, type Db } from "../../db/client";
import { logError } from "../../log";
import { notify } from "../../admin/services/notifications";
import type { ConnectProvider, ShipTo, ShopPayment } from "../../payments/connect";
import { resizedImageUrl } from "../../catalog/image";
import { mediaUrl, TenantError, type TenantProductRow } from "../service";
import { emailOrderPaid, emailOrderRefunded, emailOrderShipped } from "./emails";
import { commissionBack, feesOf, ratesAt, renterShare, type FeeOrder } from "./fees";
import { loadFees } from "./wallet";
import { canMove, MAX_LINES, MAX_QUANTITY, orderName, totalsOf, type ShopOrderStatus } from "./rules";
import { getSetup, listOptions, openCheckouts, type SetupRow } from "./setup";

export interface SellerSnapshot {
  brand: string;
  legalName: string;
  address: string;
  country: string;
  registration: string;
  vatId: string | null;
  email: string;
  returnsPolicy: string;
  daysMin: number;
  daysMax: number;
}

export interface ShopOrderRow {
  id: string;
  number: number;
  tenant_id: string;
  status: ShopOrderStatus;
  currency: "EUR" | "USD";
  items_total: number;
  shipping_total: number;
  total: number;
  refunded_total: number;
  commission_bps: number;
  commission: number;
  processing: number;
  commission_returned: number;
  hold_days: number;
  country: string;
  customer_email: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  ship_to: ShipTo | null;
  provider: string;
  is_test: boolean;
  account_id: string;
  session_id: string | null;
  payment_id: string | null;
  seller: SellerSnapshot;
  supplier_ref: string | null;
  carrier: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  review: string | null;
  created_at: Date;
  paid_at: Date | null;
  ordered_at: Date | null;
  shipped_at: Date | null;
  delivered_at: Date | null;
}

export interface ShopOrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  title: string;
  option_label: string | null;
  quantity: number;
  unit_price: number;
  image_bucket: string | null;
  image_path: string | null;
  supplier_url: string | null;
  supplier_cost: number | null;
  supplier_note: string | null;
}

export type Actor = "shopper" | "renter" | "payment" | "admin" | "system";
const isUuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);

const log = (db: Db, orderId: string, actor: Actor, kind: string, note: string | null = null) =>
  db`insert into public.tenant_order_events (order_id, actor, kind, note) values (${orderId}, ${actor}, ${kind}, ${note?.slice(0, 500) ?? null})`;

async function move(db: Db, o: ShopOrderRow, to: ShopOrderStatus, actor: Actor, note: string | null = null): Promise<void> {
  if (!canMove(o.status, to)) throw new TenantError(`An order that is “${o.status}” can't become “${to}”.`);
  await db`update public.tenant_orders set status = ${to}, updated_at = now(),
             ordered_at = case when ${to} = 'ordered' then now() else ordered_at end, shipped_at = case when ${to} = 'shipped' then now() else shipped_at end,
             delivered_at = case when ${to} = 'delivered' then now() else delivered_at end, closed_at = case when ${to} in ('cancelled', 'refunded') then now() else null end
           where id = ${o.id}`;
  await log(db, o.id, actor, to, note);
}

// ───────────────────────────── buying ─────────────────────────────

export interface BuyLine {
  productId: string;
  optionId: string | null;
  quantity: number;
}

/** A renter's shop as the buy page shows it, or null when shoppers can't pay there right now. */
export async function loadBuyShop(db: Db, provider: ConnectProvider, productId: string, now = new Date()) {
  if (!isUuid(productId)) return null;
  const [t] = await db<{ id: string; brand_name: string; tagline: string | null; accent_color: string; logo_bucket: string | null; logo_path: string | null; shop_id: string }[]>`
    select t.id, t.brand_name, t.tagline, t.accent_color, t.logo_bucket, t.logo_path, l.shop_id
      from public.tenant_products p join public.tenant_accounts t on t.id = p.tenant_id
      join public.shop_leases l on l.user_id = t.user_id and l.status = 'active' and l.starts_at <= ${now} and l.ends_at > ${now}
     where p.id = ${productId} and t.storefront_open and not t.suspended order by l.ends_at desc limit 1`;
  if (!t) return null;
  const currency = (await openCheckouts(db, [t.id], provider.isTest)).get(t.id);
  if (!currency) return null;
  const setup = (await getSetup(db, t.id))!;
  const products = await db<TenantProductRow[]>`
    select * from public.tenant_products where tenant_id = ${t.id} and status = 'published' and not hidden_by_admin and currency = ${currency} and price > 0 order by sort, created_at`;
  if (!products.some((p) => p.id === productId)) return null;
  const options = await listOptions(db, products.map((p) => p.id));
  return { tenant: t, setup, products, options };
}

const snapshot = (brand: string, s: SetupRow): SellerSnapshot => ({
  brand, legalName: s.legal_name!, address: s.address!, country: s.country!, registration: s.registration!, vatId: s.vat_id, email: s.support_email!, returnsPolicy: s.returns_policy!, daysMin: s.ship_days_min!, daysMax: s.ship_days_max!,
});

/** Creates the order from database prices and opens the renter's Stripe payment page. */
export async function startShopOrder(db: Db, provider: ConnectProvider, input: { lines: readonly BuyLine[]; country: string }, siteUrl: string): Promise<{ orderId: string; url: string }> {
  const first = input.lines[0];
  if (!first || input.lines.length > MAX_LINES) throw new TenantError(`Choose between 1 and ${MAX_LINES} different products.`);
  const shop = await loadBuyShop(db, provider, first.productId);
  if (!shop) throw new TenantError("This shop can't take orders right now.");
  const { setup, tenant } = shop;
  if (!setup.ship_countries.includes(input.country)) throw new TenantError("This shop doesn't deliver to that country.");

  const seen = new Set<string>();
  const items = input.lines.map((l) => {
    const p = shop.products.find((x) => x.id === l.productId);
    if (!p) throw new TenantError("One of the products is no longer for sale. Please reload the page.");
    const options = shop.options.filter((o) => o.product_id === p.id);
    const option = options.find((o) => o.id === l.optionId) ?? null;
    if (options.length && !option) throw new TenantError(`Choose an option for “${p.title}”.`);
    if (option && !option.available) throw new TenantError(`“${p.title}”, ${option.label} is sold out.`);
    if (!Number.isInteger(l.quantity) || l.quantity < 1 || l.quantity > MAX_QUANTITY) throw new TenantError(`You can order 1 to ${MAX_QUANTITY} of each product.`);
    const key = `${p.id}:${option?.id ?? ""}`;
    if (seen.has(key)) throw new TenantError("The same product is listed twice.");
    seen.add(key);
    return { p, option, quantity: l.quantity, unitPrice: option?.price ?? p.price };
  });
  const totals = totalsOf(items, { price: setup.ship_price, freeFrom: setup.ship_free_from });
  const seller = snapshot(tenant.brand_name, setup);
  const settings = await loadFees(db);
  if (!settings) throw new TenantError("This shop can't take orders right now.");
  const rates = ratesAt(settings);
  const fees = feesOf(totals.total, setup.currency, rates);

  const order = await inTx(db, async (tx) => {
    const [o] = await tx<ShopOrderRow[]>`
      insert into public.tenant_orders (tenant_id, currency, items_total, shipping_total, total, commission_bps, commission, processing, hold_days, country, provider, is_test, account_id, seller)
      values (${tenant.id}, ${setup.currency}, ${totals.items}, ${totals.shipping}, ${totals.total}, ${rates.percentBps}, ${fees.commission}, ${fees.processing}, ${settings.holdDays}, ${input.country}, ${provider.id}, ${provider.isTest}, ${setup.stripe_account_id!}, ${tx.json(JSON.parse(JSON.stringify(seller)))})
      returning *`;
    for (const [sort, i] of items.entries()) {
      await tx`insert into public.tenant_order_items (order_id, product_id, title, option_label, quantity, unit_price, image_bucket, image_path, supplier_url, supplier_cost, supplier_note, sort)
               values (${o!.id}, ${i.p.id}, ${i.p.title}, ${i.option?.label ?? null}, ${i.quantity}, ${i.unitPrice}, ${i.p.image_bucket}, ${i.p.image_path}, ${i.p.supplier_url ?? null},
                       ${i.option ? (i.option.supplier_cost ?? i.p.supplier_cost ?? null) : (i.p.supplier_cost ?? null)}, ${i.p.supplier_note ?? null}, ${sort})`;
    }
    await log(tx, o!.id, "shopper", "pending");
    return o!;
  });

  try {
    const back = `${siteUrl}/shop-order?id=${order.id}&t=${shopOrderToken(order.id)}`;
    const session = await provider.createCheckout({
      accountId: order.account_id, orderId: order.id, label: `${orderName(order.number)} · ${tenant.brand_name}`, currency: order.currency, country: input.country,
      lines: items.map((i) => {
        const img = mediaUrl(i.p.image_bucket, i.p.image_path);
        const small = img && resizedImageUrl(img, 640);
        return { name: i.option ? `${i.p.title} (${i.option.label})` : i.p.title, unitAmount: i.unitPrice, quantity: i.quantity, imageUrl: small ? new URL(small, siteUrl).href : null };
      }),
      shipping: { amount: totals.shipping, label: totals.shipping ? "Delivery" : "Free delivery", daysMin: seller.daysMin, daysMax: seller.daysMax },
      platformFee: fees.commission + fees.processing,
      successUrl: `${back}&paid=1`,
      cancelUrl: `${siteUrl}/buy/${first.productId}?cancelled=1`,
      notice: `You are buying from ${seller.legalName}. By paying you accept their delivery and returns terms.`,
    });
    await db`update public.tenant_orders set session_id = ${session.sessionId}, updated_at = now() where id = ${order.id}`;
    return { orderId: order.id, url: session.url };
  } catch (e) {
    await inTx(db, (tx) => move(tx, order, "cancelled", "system", "The payment page could not be opened"));
    logError("[shop checkout]", e);
    throw new TenantError("The payment page couldn't be opened. Nothing was charged. Please try again in a moment.");
  }
}

// ───────────────────────────── payment results (called by ./webhook.ts inside its transaction) ─────────────────────────────

const lock = async (db: Db, id: string): Promise<ShopOrderRow | null> => (await db<ShopOrderRow[]>`select * from public.tenant_orders where id = ${id} for update`)[0] ?? null;

async function flag(db: Db, o: ShopOrderRow, reason: string): Promise<void> {
  await db`update public.tenant_orders set review = ${reason}, updated_at = now() where id = ${o.id}`;
  await log(db, o.id, "system", "review", reason);
  await notify(db, { kind: "shop_order_review", severity: "critical", title: `Shop order ${orderName(o.number)} needs a look`, body: `${o.seller.brand}: ${reason}`, link: `/admin/rentals/tenants/${o.tenant_id}`, dedupeKey: `shop-order-review:${o.id}:${reason.slice(0, 60)}` });
}

/** `payment` is Stripe's own record of the session, fetched by the caller. Returns false when nothing changed. */
export async function applyPayment(db: Db, orderId: string, accountId: string, sessionId: string, payment: ShopPayment): Promise<boolean> {
  const o = await lock(db, orderId);
  if (!o || o.account_id !== accountId || payment.orderId !== o.id || (o.session_id !== null && o.session_id !== sessionId)) return false;
  if (o.status !== "pending" && o.status !== "cancelled") return false; // already counted
  if (!payment.paid || !payment.paymentId) return false;
  if (payment.amount !== o.total || payment.currency !== o.currency) {
    await flag(db, o, `Stripe received ${payment.amount} ${payment.currency}, the order is ${o.total} ${o.currency}. Check it in Stripe before sending anything.`);
    return true;
  }
  await db`update public.tenant_orders set payment_id = ${payment.paymentId}, session_id = ${sessionId}, paid_at = now(), customer_email = ${payment.email}, customer_name = ${payment.shipTo?.name || payment.name}, customer_phone = ${payment.phone},
             ship_to = ${payment.shipTo ? db.json(JSON.parse(JSON.stringify(payment.shipTo))) : null} where id = ${o.id}`;
  await move(db, o, "paid", "payment");
  const paid = (await lock(db, o.id))!;
  if (payment.platformFee !== null && payment.platformFee !== o.commission + o.processing) {
    await notify(db, { kind: "shop_order_review", severity: "critical", title: `Commission of ${orderName(o.number)} differs`, body: `Expected ${o.commission + o.processing}, Stripe booked ${payment.platformFee} (${o.currency}, cents).`, link: `/admin/rentals/tenants/${o.tenant_id}`, dedupeKey: `commission-differs:${o.id}` });
  }
  if (!payment.shipTo || payment.shipTo.country !== o.country) await flag(db, paid, payment.shipTo ? `The delivery address is in ${payment.shipTo.country}, but delivery was paid for ${o.country}.` : "Stripe sent no delivery address. Ask the customer for it.");
  const [t] = await db<{ email: string | null }[]>`
    select coalesce(c.support_email, t.contact_email) as email from public.tenant_accounts t left join public.tenant_checkout c on c.tenant_id = t.id where t.id = ${o.tenant_id}`;
  await emailOrderPaid(db, paid, await orderItems(db, o.id), t?.email ?? null);
  return true;
}

/** The payment page closed or the payment failed. Only the order's current page counts. */
export async function closeUnpaid(db: Db, orderId: string, accountId: string, sessionId: string): Promise<boolean> {
  const o = await lock(db, orderId);
  if (!o || o.status !== "pending" || o.account_id !== accountId || o.session_id !== sessionId) return false;
  await move(db, o, "cancelled", "payment");
  return true;
}

const byPayment = async (db: Db, accountId: string, paymentId: string) =>
  (await db<ShopOrderRow[]>`select * from public.tenant_orders where payment_id = ${paymentId} and account_id = ${accountId} for update`)[0] ?? null;

/** Stripe's total refunded so far: also covers refunds the renter made in their own Stripe dashboard. */
export async function applyRefundTotal(db: Db, accountId: string, paymentId: string, refundedTotal: number): Promise<boolean> {
  const o = await byPayment(db, accountId, paymentId);
  if (!o || refundedTotal <= o.refunded_total) return false;
  await recordRefund(db, o, Math.min(refundedTotal, o.total) - o.refunded_total, "payment");
  return true;
}

export async function applyDispute(db: Db, accountId: string, paymentId: string, reason: string): Promise<boolean> {
  const o = await byPayment(db, accountId, paymentId);
  if (!o) return false;
  await flag(db, o, `The customer disputed this payment with their bank (${reason}). Answer it in your Stripe dashboard, and don't send anything until it is settled.`);
  return true;
}

async function recordRefund(db: Db, o: ShopOrderRow, amount: number, actor: Actor): Promise<void> {
  const refunded = o.refunded_total + amount;
  await db`update public.tenant_orders set refunded_total = ${refunded}, updated_at = now() where id = ${o.id}`;
  if (refunded === o.total && canMove(o.status, "refunded")) await move(db, o, "refunded", actor);
  else await log(db, o.id, actor, "partial_refund", String(amount));
  await emailOrderRefunded(db, { ...o, refunded_total: refunded }, amount);
}

/**
 * After a refund: gives the renter the matching part of the commission back. Runs after the refund is saved, and again
 * daily for any that failed, always with the same key per step, so it is never paid twice.
 */
export async function settleCommission(db: Db, provider: ConnectProvider, orderId: string): Promise<number> {
  return inTx(db, async (tx) => {
    const o = await lock(tx, orderId);
    if (!o?.payment_id || o.provider !== provider.id || o.is_test !== provider.isTest) return 0;
    const due = commissionBack(o.commission, o.total, o.refunded_total) - o.commission_returned;
    if (due <= 0) return 0;
    await provider.returnFee(o.account_id, o.payment_id, due, `fee-return:${o.id}:${o.commission_returned}:${due}`);
    await tx`update public.tenant_orders set commission_returned = commission_returned + ${due}, updated_at = now() where id = ${o.id}`;
    await log(tx, o.id, "system", "commission_returned", String(due));
    return due;
  });
}

/** Every order whose commission still has to follow a refund. */
export async function settleCommissions(db: Db, provider: ConnectProvider): Promise<number> {
  const rows = await db<{ id: string }[]>`
    select id from public.tenant_orders where refunded_total > 0 and is_test = ${provider.isTest} and provider = ${provider.id}
       and commission_returned < (2 * commission::bigint * refunded_total + total) / (2 * total::bigint) order by updated_at limit 100`;
  let n = 0;
  for (const r of rows) {
    try {
      if ((await settleCommission(db, provider, r.id)) > 0) n++;
    } catch (e) {
      logError("[commission return]", e);
    }
  }
  return n;
}

// ───────────────────────────── the renter's work ─────────────────────────────

async function ownLocked(db: Db, tenantId: string, id: string): Promise<ShopOrderRow> {
  const o = isUuid(id) ? await lock(db, id) : null;
  if (!o || o.tenant_id !== tenantId) throw new TenantError("That order doesn't exist.");
  return o;
}

export async function markOrdered(db: Db, tenantId: string, id: string, supplierRef: string | null): Promise<void> {
  await inTx(db, async (tx) => {
    const o = await ownLocked(tx, tenantId, id);
    if (o.status !== "ordered") await move(tx, o, "ordered", "renter", supplierRef);
    await tx`update public.tenant_orders set supplier_ref = ${supplierRef}, updated_at = now() where id = ${id}`;
  });
}

export async function addTracking(db: Db, tenantId: string, id: string, t: { carrier: string; number: string; url: string | null }): Promise<void> {
  await inTx(db, async (tx) => {
    const o = await ownLocked(tx, tenantId, id);
    if (o.status !== "shipped" && !canMove(o.status, "shipped")) throw new TenantError("Tracking can only be added to a paid order that isn't delivered or refunded.");
    await tx`update public.tenant_orders set carrier = ${t.carrier}, tracking_number = ${t.number}, tracking_url = ${t.url}, updated_at = now() where id = ${id}`;
    if (o.status === "shipped") await log(tx, id, "renter", "tracking_changed", `${t.carrier} ${t.number}`);
    else await move(tx, o, "shipped", "renter", `${t.carrier} ${t.number}`);
    await emailOrderShipped(tx, { ...o, carrier: t.carrier, tracking_number: t.number, tracking_url: t.url });
  });
}

export async function markDelivered(db: Db, tenantId: string, id: string): Promise<void> {
  await inTx(db, async (tx) => move(tx, await ownLocked(tx, tenantId, id), "delivered", "renter"));
}

/** Sends money back from the renter's Stripe account. The same click can't refund twice (row lock + Stripe key). */
export async function refundShopOrder(db: Db, provider: ConnectProvider, tenantId: string, id: string, amount: number): Promise<void> {
  await inTx(db, async (tx) => {
    const o = await ownLocked(tx, tenantId, id);
    if (!o.payment_id || !o.paid_at) throw new TenantError("This order was never paid.");
    if (o.is_test !== provider.isTest || o.provider !== provider.id) throw new TenantError("This order was paid in another mode. Contact us to refund it.");
    const left = o.total - o.refunded_total;
    if (!Number.isInteger(amount) || amount < 1 || amount > left) throw new TenantError("You can't refund more than was paid.");
    try {
      await provider.refund(o.account_id, o.payment_id, amount, `shop-refund:${o.id}:${o.refunded_total}:${amount}`);
    } catch (e) {
      logError("[shop refund]", e);
      throw new TenantError("Stripe didn't accept the refund. Try again, or contact us if it keeps happening.");
    }
    await recordRefund(tx, o, amount, "renter");
  });
  await settleCommission(db, provider, id).catch((e) => logError("[commission return]", e)); // the daily run tries again
}

// ───────────────────────────── reading ─────────────────────────────

export const orderItems = (db: Db, orderId: string): Promise<ShopOrderItem[]> => db<ShopOrderItem[]>`select * from public.tenant_order_items where order_id = ${orderId} order by sort` as unknown as Promise<ShopOrderItem[]>;

/** The renter's share (after refunds, commission and payment costs) minus what the supplier costs; null when a cost is missing. */
export function orderProfit(o: FeeOrder, items: readonly Pick<ShopOrderItem, "supplier_cost" | "quantity">[]): number | null {
  if (items.some((i) => i.supplier_cost === null)) return null;
  return renterShare(o) - items.reduce((s, i) => s + i.supplier_cost! * i.quantity, 0);
}

export const ORDER_FILTERS = { todo: ["paid"], ordered: ["ordered"], shipped: ["shipped"], done: ["delivered", "refunded"], all: ["paid", "ordered", "shipped", "delivered", "refunded"] } as const;
export type OrderFilter = keyof typeof ORDER_FILTERS;

/** Orders of one renter, newest first. Unpaid ones are left out: they are only open payment pages. */
export async function listShopOrders(db: Db, tenantId: string, filter: OrderFilter, limit = 100): Promise<(ShopOrderRow & { items: ShopOrderItem[] })[]> {
  const rows = await db<ShopOrderRow[]>`select * from public.tenant_orders where tenant_id = ${tenantId} and (status in ${db([...ORDER_FILTERS[filter]])} or (review is not null and ${filter === "all" || filter === "todo"})) order by created_at desc limit ${limit}`;
  if (!rows.length) return [];
  const items = await db<ShopOrderItem[]>`select * from public.tenant_order_items where order_id in ${db(rows.map((r) => r.id))} order by sort`;
  return rows.map((r) => ({ ...r, items: items.filter((i) => i.order_id === r.id) }));
}

export async function countShopOrders(db: Db, tenantId: string): Promise<Record<OrderFilter, number>> {
  const rows = await db<{ status: ShopOrderStatus; n: number }[]>`select status, count(*)::int as n from public.tenant_orders where tenant_id = ${tenantId} group by status`;
  const n = (s: readonly string[]) => rows.filter((r) => s.includes(r.status)).reduce((a, r) => a + r.n, 0);
  return Object.fromEntries(Object.entries(ORDER_FILTERS).map(([k, s]) => [k, n(s)])) as Record<OrderFilter, number>;
}

export interface ShopOrderEvent {
  at: Date;
  actor: Actor;
  kind: string;
  note: string | null;
}

export async function getShopOrder(db: Db, tenantId: string, id: string) {
  if (!isUuid(id)) return null;
  const [o] = await db<ShopOrderRow[]>`select * from public.tenant_orders where id = ${id} and tenant_id = ${tenantId}`;
  if (!o) return null;
  const [items, events] = await Promise.all([orderItems(db, id), db<ShopOrderEvent[]>`select at, actor, kind, note from public.tenant_order_events where order_id = ${id} order by id`]);
  return { order: o, items, events };
}

/** What the shopper may see of their order: nothing about suppliers or costs. The caller has checked the link's token. */
export async function shopperOrder(db: Db, id: string) {
  const [o] = await db<ShopOrderRow[]>`select * from public.tenant_orders where id = ${id}`;
  if (!o) return null;
  const items = (await orderItems(db, id)).map((i) => ({ title: i.title, option: i.option_label, quantity: i.quantity, unitPrice: i.unit_price, imageUrl: mediaUrl(i.image_bucket, i.image_path) }));
  const { number, status, currency, items_total, shipping_total, total, refunded_total, ship_to, carrier, tracking_number, tracking_url, seller, is_test, paid_at, shipped_at, delivered_at } = o;
  return { number, status, currency, items_total, shipping_total, total, refunded_total, ship_to, carrier, tracking_number, tracking_url, seller, is_test, paid_at, shipped_at, delivered_at, items };
}

/** Payment pages last an hour; anything still open after two days lost its message from Stripe. */
export async function closeStaleShopOrders(db: Db): Promise<number> {
  const rows = await db<ShopOrderRow[]>`select * from public.tenant_orders where status = 'pending' and review is null and created_at < now() - interval '2 days' limit 200`;
  for (const o of rows) await inTx(db, (tx) => move(tx, o, "cancelled", "system", "Never paid"));
  return rows.length;
}
