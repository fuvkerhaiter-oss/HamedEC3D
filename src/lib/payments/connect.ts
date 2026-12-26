/**
 * Stripe Connect for shop renters: each renter has their own Stripe account and shoppers pay straight into it
 * ("direct charges"), so the renter is the seller. With each payment Stripe moves the platform's commission to the
 * platform's own account (application fee). The renter's share waits in their Stripe balance until they withdraw it.
 * Withdrawals from our dashboard need the set-up in which the PLATFORM pays Stripe's fees and covers negative
 * balances; lib/tenants/checkout/fees.ts and wallet.ts are built around that.
 * Docs: https://docs.stripe.com/connect/direct-charges, /connect/migrate-to-controller-properties, /connect/manual-payouts
 */
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { isCurrencyCode, type CurrencyCode } from "../money";
import { paymentProviderStatuses } from "./registry";
import { StripeApiError, verifyStripeSignature } from "./stripe";
import { WebhookVerificationError } from "./types";

const API = "https://api.stripe.com/v1";
/** Pinned: the place of the delivery address in a session differs between versions. */
const VERSION = "2025-06-30.basil";
export const SHOP_ORDER_PREFIX = "shoporder_";

export interface ConnectAccount {
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  detailsSubmitted: boolean;
}

export interface ShopCheckoutInput {
  accountId: string;
  orderId: string;
  /** "S-1001 · Pawsome" */
  label: string;
  currency: "EUR" | "USD";
  lines: { name: string; unitAmount: number; quantity: number; imageUrl: string | null }[];
  shipping: { amount: number; label: string; daysMin: number; daysMax: number };
  country: string;
  successUrl: string;
  cancelUrl: string;
  /** Commission + payment costs, moved to the platform's account with the payment. */
  platformFee: number;
  /** Shown above the Pay button. */
  notice: string;
}

export interface ShipTo {
  name: string;
  line1: string;
  line2: string | null;
  city: string;
  postalCode: string;
  region: string | null;
  country: string;
}

/** A payment as the provider's own records show it (never taken from the webhook's text). */
export interface ShopPayment {
  orderId: string | null;
  paid: boolean;
  paymentId: string | null;
  amount: number;
  currency: CurrencyCode;
  email: string | null;
  name: string | null;
  phone: string | null;
  shipTo: ShipTo | null;
  /** What the platform really received; null when Stripe doesn't say. */
  platformFee: number | null;
}

/** Where a renter's money can go. */
export interface Destination {
  id: string;
  kind: "bank" | "card";
  /** "BNP PARIBAS •••• 1234" */
  label: string;
  currency: string;
  instant: boolean;
  isDefault: boolean;
}
export type PayoutStatus = "on_the_way" | "paid" | "failed";
export interface Payout {
  id: string;
  status: PayoutStatus;
  arrivesAt: Date | null;
  failure: string | null;
}

export type ConnectEvent = { eventId: string; accountId: string; test: boolean } & (
  | { type: "session.paid" | "session.closed"; sessionId: string; orderId: string | null }
  | { type: "refunded"; paymentId: string; refundedTotal: number }
  | { type: "disputed"; paymentId: string; reason: string }
  | ({ type: "payout"; withdrawalId: string | null } & Pick<Payout, "status" | "failure"> & { payoutId: string })
  | { type: "account.updated" | "account.disconnected" }
);

export interface ConnectProvider {
  readonly id: "stripe" | "dev-simulator";
  readonly isTest: boolean;
  createAccount(input: { tenantId: string; email: string | null; country: string; website: string | null }): Promise<string>;
  /** One-time link to Stripe's own sign-up form for this account. */
  onboardingUrl(accountId: string, urls: { returnUrl: string; refreshUrl: string }): Promise<string>;
  getAccount(accountId: string): Promise<ConnectAccount>;
  createCheckout(input: ShopCheckoutInput): Promise<{ sessionId: string; url: string }>;
  getPayment(accountId: string, sessionId: string): Promise<ShopPayment>;
  /** Money back to the shopper, from the renter's balance. The commission is settled separately. */
  refund(accountId: string, paymentId: string, amount: number, key: string): Promise<void>;
  /** Gives part of the commission of a payment back to the renter. */
  returnFee(accountId: string, paymentId: string, amount: number, key: string): Promise<void>;
  /** Settled money in the renter's Stripe balance, minor units. */
  getAvailable(accountId: string, currency: "EUR" | "USD", instant: boolean): Promise<number>;
  getDestinations(accountId: string): Promise<Destination[]>;
  createPayout(accountId: string, input: { withdrawalId: string; amount: number; currency: "EUR" | "USD"; method: "standard" | "instant"; destinationId: string | null }): Promise<Payout>;
  /** One-time link to the renter's own page at Stripe (bank account, receipts, tax forms). */
  dashboardUrl(accountId: string): Promise<string>;
  /** Throws WebhookVerificationError; null = genuine, but nothing we act on. */
  verifyWebhook(rawBody: string, headers: Headers): Promise<ConnectEvent | null>;
}

type Obj = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

export function mapSession(s: Obj): ShopPayment {
  const cur = String(s.currency ?? "").toUpperCase();
  if (!isCurrencyCode(cur) || typeof s.amount_total !== "number") throw new StripeApiError("Unexpected checkout session", 0);
  const who = (s.customer_details ?? {}) as Obj;
  const ship = ((s.collected_information as Obj | null)?.shipping_details ?? s.shipping_details ?? null) as Obj | null;
  const a = (ship?.address ?? {}) as Obj;
  const ref = str(s.client_reference_id);
  const pi = s.payment_intent && typeof s.payment_intent === "object" ? (s.payment_intent as Obj) : null; // expanded
  return {
    orderId: ref?.startsWith(SHOP_ORDER_PREFIX) ? ref.slice(SHOP_ORDER_PREFIX.length) : null,
    paid: s.payment_status === "paid",
    paymentId: str(pi?.id ?? s.payment_intent),
    platformFee: typeof pi?.application_fee_amount === "number" ? pi.application_fee_amount : null,
    amount: s.amount_total,
    currency: cur,
    email: str(who.email),
    name: str(who.name),
    phone: str(who.phone),
    shipTo: str(a.line1) && str(a.country)
      ? { name: str(ship?.name) ?? str(who.name) ?? "", line1: str(a.line1)!, line2: str(a.line2), city: str(a.city) ?? "", postalCode: str(a.postal_code) ?? "", region: str(a.state), country: str(a.country)! }
      : null,
  };
}

export function mapPayout(o: Obj): Payout {
  const s = String(o.status);
  return {
    id: String(o.id),
    status: s === "paid" ? "paid" : s === "failed" || s === "canceled" ? "failed" : "on_the_way",
    arrivesAt: typeof o.arrival_date === "number" ? new Date(o.arrival_date * 1000) : null,
    failure: str(o.failure_message) ?? (s === "canceled" ? "The withdrawal was cancelled." : null),
  };
}

export function mapConnectEvent(e: { id: string; type: string; account?: string; livemode?: boolean; data: { object: Obj } }): ConnectEvent | null {
  if (!e.account) return null; // our own account's events belong to /api/webhooks/stripe
  const o = e.data.object;
  const base = { eventId: e.id, accountId: e.account, test: e.livemode !== true };
  const ref = str(o.client_reference_id);
  const orderId = ref?.startsWith(SHOP_ORDER_PREFIX) ? ref.slice(SHOP_ORDER_PREFIX.length) : null;
  switch (e.type) {
    case "checkout.session.completed":
      if (o.payment_status !== "paid") return null; // slow payment methods arrive as async_payment_succeeded
    // falls through
    case "checkout.session.async_payment_succeeded":
      return { ...base, type: "session.paid", sessionId: String(o.id), orderId };
    case "checkout.session.async_payment_failed":
    case "checkout.session.expired":
      return { ...base, type: "session.closed", sessionId: String(o.id), orderId };
    case "charge.refunded":
      return str(o.payment_intent) ? { ...base, type: "refunded", paymentId: str(o.payment_intent)!, refundedTotal: Number(o.amount_refunded) || 0 } : null;
    case "charge.dispute.created":
      return str(o.payment_intent) ? { ...base, type: "disputed", paymentId: str(o.payment_intent)!, reason: str(o.reason) ?? "no reason given" } : null;
    case "payout.updated":
    case "payout.paid":
    case "payout.failed":
    case "payout.canceled": {
      const { id: payoutId, status, failure } = mapPayout(o);
      return { ...base, type: "payout", payoutId, status, failure, withdrawalId: str((o.metadata as Obj | undefined)?.withdrawal_id) };
    }
    case "account.updated":
      return { ...base, type: "account.updated" };
    case "account.application.deauthorized":
      return { ...base, type: "account.disconnected" };
    default:
      return null;
  }
}

export function createStripeConnect(cfg: { secretKey: string; webhookSecret: string; fetch?: typeof fetch; now?: () => number }): ConnectProvider {
  if (!cfg.webhookSecret.startsWith("whsec_")) throw new Error("STRIPE_CONNECT_WEBHOOK_SECRET must start with whsec_");
  const doFetch = cfg.fetch ?? fetch;
  const now = cfg.now ?? (() => Math.floor(Date.now() / 1000));

  async function call(method: "GET" | "POST", path: string, o: { form?: Record<string, string>; account?: string; key?: string } = {}): Promise<Obj> {
    const headers: Record<string, string> = { Authorization: `Bearer ${cfg.secretKey}`, "Stripe-Version": VERSION };
    if (o.form) headers["Content-Type"] = "application/x-www-form-urlencoded";
    if (o.account) headers["Stripe-Account"] = o.account; // acts on the renter's account, not ours
    if (o.key) headers["Idempotency-Key"] = o.key;
    const res = await doFetch(`${API}${path}`, { method, headers, body: o.form && new URLSearchParams(o.form).toString() });
    const json = (await res.json()) as Obj;
    if (!res.ok) {
      const err = (json.error ?? {}) as { message?: string; code?: string };
      throw new StripeApiError(err.message ?? `Stripe error ${res.status}`, res.status, err.code);
    }
    return json;
  }

  return {
    id: "stripe",
    isTest: cfg.secretKey.includes("_test_"),

    async createAccount(i) {
      const a = await call("POST", "/accounts", {
        form: {
          // Stripe checks the renter; the platform pays the fees and covers negative balances, which is what lets it
          // offer withdrawals. Can't be changed once the account exists; other mixes of these four are refused.
          "controller[stripe_dashboard][type]": "express",
          "controller[requirement_collection]": "stripe",
          "controller[losses][payments]": "application",
          "controller[fees][payer]": "application",
          "capabilities[card_payments][requested]": "true",
          "capabilities[transfers][requested]": "true",
          "settings[payouts][schedule][interval]": "manual", // the renter decides when, see wallet.ts
          "settings[payouts][debit_negative_balances]": "true",
          country: i.country,
          ...(i.email ? { email: i.email } : {}),
          ...(i.website ? { "business_profile[url]": i.website } : {}),
          "metadata[tenant_id]": i.tenantId,
        },
        key: `tenant-account:v2:${i.tenantId}:${i.country}`,
      });
      return String(a.id);
    },

    async onboardingUrl(accountId, { returnUrl, refreshUrl }) {
      const l = await call("POST", "/account_links", { form: { account: accountId, type: "account_onboarding", return_url: returnUrl, refresh_url: refreshUrl } });
      return String(l.url);
    },

    async getAccount(accountId) {
      const a = await call("GET", `/accounts/${encodeURIComponent(accountId)}`);
      return { chargesEnabled: a.charges_enabled === true, payoutsEnabled: a.payouts_enabled === true, detailsSubmitted: a.details_submitted === true };
    },

    async createCheckout(i) {
      const cur = i.currency.toLowerCase();
      const f: Record<string, string> = {
        mode: "payment",
        success_url: i.successUrl,
        cancel_url: i.cancelUrl,
        client_reference_id: `${SHOP_ORDER_PREFIX}${i.orderId}`,
        "payment_intent_data[description]": i.label.slice(0, 500),
        "payment_intent_data[metadata][shop_order_id]": i.orderId,
        "shipping_address_collection[allowed_countries][0]": i.country, // the delivery price was worked out for this country
        "phone_number_collection[enabled]": "true", // parcel services ask for it
        "custom_text[submit][message]": i.notice.slice(0, 1200),
        "shipping_options[0][shipping_rate_data][type]": "fixed_amount",
        "shipping_options[0][shipping_rate_data][display_name]": i.shipping.label.slice(0, 100),
        "shipping_options[0][shipping_rate_data][fixed_amount][amount]": String(i.shipping.amount),
        "shipping_options[0][shipping_rate_data][fixed_amount][currency]": cur,
        "shipping_options[0][shipping_rate_data][delivery_estimate][minimum][unit]": "business_day",
        "shipping_options[0][shipping_rate_data][delivery_estimate][minimum][value]": String(i.shipping.daysMin),
        "shipping_options[0][shipping_rate_data][delivery_estimate][maximum][unit]": "business_day",
        "shipping_options[0][shipping_rate_data][delivery_estimate][maximum][value]": String(i.shipping.daysMax),
        expires_at: String(now() + 3600),
      };
      if (i.platformFee > 0) f["payment_intent_data[application_fee_amount]"] = String(i.platformFee);
      i.lines.forEach((l, n) => {
        f[`line_items[${n}][quantity]`] = String(l.quantity);
        f[`line_items[${n}][price_data][currency]`] = cur;
        f[`line_items[${n}][price_data][unit_amount]`] = String(l.unitAmount);
        f[`line_items[${n}][price_data][product_data][name]`] = l.name.slice(0, 250);
        if (l.imageUrl?.startsWith("https://")) f[`line_items[${n}][price_data][product_data][images][0]`] = l.imageUrl;
      });
      const s = await call("POST", "/checkout/sessions", { form: f, account: i.accountId, key: `shop-order:${i.orderId}` });
      return { sessionId: String(s.id), url: String(s.url) };
    },

    async getPayment(accountId, sessionId) {
      return mapSession(await call("GET", `/checkout/sessions/${encodeURIComponent(sessionId)}?expand[]=payment_intent`, { account: accountId }));
    },

    async refund(accountId, paymentId, amount, key) {
      const r = await call("POST", "/refunds", { form: { payment_intent: paymentId, amount: String(amount), refund_application_fee: "false" }, account: accountId, key });
      if (r.status === "failed" || r.status === "canceled") throw new StripeApiError("Stripe could not make this refund", 402);
    },

    async returnFee(accountId, paymentId, amount, key) {
      const pi = await call("GET", `/payment_intents/${encodeURIComponent(paymentId)}?expand[]=latest_charge`, { account: accountId });
      const fee = (pi.latest_charge as Obj | null)?.application_fee;
      const id = str(typeof fee === "object" ? (fee as Obj | null)?.id : fee);
      if (!id) throw new StripeApiError("The commission of this payment isn't booked yet", 409); // Stripe books it shortly after the payment; tried again later
      await call("POST", `/application_fees/${encodeURIComponent(id)}/refunds`, { form: { amount: String(amount) }, key }); // our own account's money
    },

    async getAvailable(accountId, currency, instant) {
      const b = await call("GET", "/balance", { account: accountId });
      const rows = ((instant ? b.instant_available : b.available) ?? []) as { amount?: unknown; currency?: unknown }[];
      return rows.filter((r) => r.currency === currency.toLowerCase()).reduce((s, r) => s + (Number(r.amount) || 0), 0);
    },

    async getDestinations(accountId) {
      const list = (await call("GET", `/accounts/${encodeURIComponent(accountId)}/external_accounts?limit=20`)).data as Obj[] | undefined;
      return (list ?? []).map((d) => ({
        id: String(d.id),
        kind: d.object === "card" ? "card" as const : "bank" as const,
        label: `${str(d.object === "card" ? d.brand : d.bank_name) ?? (d.object === "card" ? "Debit card" : "Bank account")} •••• ${str(d.last4) ?? "????"}`,
        currency: String(d.currency ?? "").toUpperCase(),
        instant: Array.isArray(d.available_payout_methods) && d.available_payout_methods.includes("instant"),
        isDefault: d.default_for_currency === true,
      }));
    },

    async createPayout(accountId, i) {
      return mapPayout(await call("POST", "/payouts", {
        form: { amount: String(i.amount), currency: i.currency.toLowerCase(), method: i.method, "metadata[withdrawal_id]": i.withdrawalId, ...(i.destinationId ? { destination: i.destinationId } : {}) },
        account: accountId,
        key: `withdrawal:${i.withdrawalId}`,
      }));
    },

    async dashboardUrl(accountId) {
      return String((await call("POST", `/accounts/${encodeURIComponent(accountId)}/login_links`, { form: {} })).url);
    },

    async verifyWebhook(rawBody, headers) {
      verifyStripeSignature(rawBody, headers.get("stripe-signature"), cfg.webhookSecret, now());
      return mapConnectEvent(JSON.parse(rawBody) as Parameters<typeof mapConnectEvent>[0]);
    },
  };
}

/** DEVELOPMENT ONLY: plays Stripe Connect in memory, with signed webhooks. No money, no real accounts. */
export function createConnectSimulator(opts: { secret: string; baseUrl: string; env?: string }): ConnectProvider & {
  readonly payments: Map<string, ShopPayment>;
  readonly refunds: { paymentId: string; amount: number; key: string }[];
  readonly feeReturns: { paymentId: string; amount: number; key: string }[];
  readonly payouts: Map<string, { accountId: string; amount: number; currency: string; method: string }>;
  /** Tests: the settled balance per account, and what the next payout call does. */
  readonly state: { available: Map<string, number>; payoutError: Error | null; feeError: Error | null };
  signed(event: ConnectEvent): { rawBody: string; headers: Headers };
} {
  if ((opts.env ?? process.env.NODE_ENV) === "production") throw new Error("Payment simulator is disabled in production");
  if (opts.secret.length < 16) throw new Error("Simulator webhook secret must be at least 16 characters");
  const payments = simulated.payments;
  const { refunds, feeReturns, payouts, state } = simulated;
  const sign = (raw: string) => createHmac("sha256", opts.secret).update(raw).digest("hex");
  return {
    id: "dev-simulator",
    isTest: true,
    payments,
    refunds,
    feeReturns,
    payouts,
    state,
    async createAccount(i) {
      return `sim_acct_${i.tenantId}`;
    },
    async onboardingUrl(_account, { returnUrl }) {
      return returnUrl;
    },
    async getAccount() {
      return { chargesEnabled: true, payoutsEnabled: true, detailsSubmitted: true };
    },
    async createCheckout(i) {
      const sessionId = `sim_cs_${randomUUID()}`;
      const amount = i.lines.reduce((s, l) => s + l.unitAmount * l.quantity, 0) + i.shipping.amount;
      payments.set(sessionId, { orderId: i.orderId, paid: false, paymentId: null, amount, currency: i.currency, email: null, name: null, phone: null, shipTo: null, platformFee: i.platformFee });
      return { sessionId, url: `${opts.baseUrl}/dev/shop-payment?session=${sessionId}` };
    },
    async getPayment(_account, sessionId) {
      const p = payments.get(sessionId);
      if (!p) throw new Error(`Simulator: unknown session ${sessionId}`);
      return p;
    },
    async refund(_account, paymentId, amount, key) {
      if (!refunds.some((r) => r.key === key)) refunds.push({ paymentId, amount, key });
    },
    async returnFee(_account, paymentId, amount, key) {
      if (state.feeError) throw state.feeError;
      if (!feeReturns.some((r) => r.key === key)) feeReturns.push({ paymentId, amount, key });
    },
    async getAvailable(accountId) {
      return state.available.get(accountId) ?? 1_000_000_000;
    },
    async getDestinations() {
      return [
        { id: "sim_ba", kind: "bank", label: "Test bank •••• 3000", currency: "EUR", instant: false, isDefault: true },
        { id: "sim_card", kind: "card", label: "Test debit card •••• 5556", currency: "EUR", instant: true, isDefault: false },
      ];
    },
    async createPayout(accountId, i) {
      if (state.payoutError) throw state.payoutError;
      const id = `sim_po_${i.withdrawalId}`;
      payouts.set(id, { accountId, amount: i.amount, currency: i.currency, method: i.method });
      return { id, status: "on_the_way", arrivesAt: new Date(Date.now() + (i.method === "instant" ? 0 : 3 * 86_400_000)), failure: null };
    },
    async dashboardUrl() {
      return `${opts.baseUrl}/seller/balance`;
    },
    signed(event) {
      const rawBody = JSON.stringify(event);
      return { rawBody, headers: new Headers({ "x-sim-signature": sign(rawBody) }) };
    },
    async verifyWebhook(rawBody, headers) {
      const given = Buffer.from(headers.get("x-sim-signature") ?? "");
      const want = Buffer.from(sign(rawBody));
      if (given.length !== want.length || !timingSafeEqual(given, want)) throw new WebhookVerificationError("Invalid signature");
      return JSON.parse(rawBody) as ConnectEvent;
    },
  };
}
const simulated = { payments: new Map<string, ShopPayment>(), refunds: [] as { paymentId: string; amount: number; key: string }[], feeReturns: [] as { paymentId: string; amount: number; key: string }[], payouts: new Map<string, { accountId: string; amount: number; currency: string; method: string }>(), state: { available: new Map<string, number>(), payoutError: null as Error | null, feeError: null as Error | null } };

/** The provider renters are paid through, or null with the reason (shown to the super admin). */
export function connectProvider(env: NodeJS.ProcessEnv = process.env): { provider: ConnectProvider; reason: null } | { provider: null; reason: string } {
  const [stripe, sim] = paymentProviderStatuses(env);
  if (sim?.configured) return { provider: createConnectSimulator({ secret: env.DEV_PAYMENT_WEBHOOK_SECRET!, baseUrl: (env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "") }), reason: null };
  if (!stripe?.configured) return { provider: null, reason: stripe?.detail ?? "Stripe is not set up." };
  if (!env.STRIPE_CONNECT_WEBHOOK_SECRET) return { provider: null, reason: "STRIPE_CONNECT_WEBHOOK_SECRET is missing: payments to renters can't be confirmed." };
  return { provider: createStripeConnect({ secretKey: env.STRIPE_SECRET_KEY!, webhookSecret: env.STRIPE_CONNECT_WEBHOOK_SECRET }), reason: null };
}
