/**
 * Stripe Connect for shop renters: each renter has their own Stripe account and shoppers pay straight into it
 * ("direct charges"). The renter is the merchant: Stripe checks who they are, charges them its fees and covers
 * negative balances. This platform only opens the payment page and reads the result.
 * Docs: https://docs.stripe.com/connect/direct-charges, https://docs.stripe.com/connect/migrate-to-controller-properties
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
}

export type ConnectEvent = { eventId: string; accountId: string; test: boolean } & (
  | { type: "session.paid" | "session.closed"; sessionId: string; orderId: string | null }
  | { type: "refunded"; paymentId: string; refundedTotal: number }
  | { type: "disputed"; paymentId: string; reason: string }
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
  refund(accountId: string, paymentId: string, amount: number, key: string): Promise<void>;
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
  return {
    orderId: ref?.startsWith(SHOP_ORDER_PREFIX) ? ref.slice(SHOP_ORDER_PREFIX.length) : null,
    paid: s.payment_status === "paid",
    paymentId: str(s.payment_intent),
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
          // Stripe's documented "Standard" set-up; other mixes of these four are refused.
          "controller[stripe_dashboard][type]": "full",
          "controller[requirement_collection]": "stripe",
          "controller[losses][payments]": "stripe",
          "controller[fees][payer]": "account",
          country: i.country,
          ...(i.email ? { email: i.email } : {}),
          ...(i.website ? { "business_profile[url]": i.website } : {}),
          "metadata[tenant_id]": i.tenantId,
        },
        key: `tenant-account:${i.tenantId}:${i.country}`,
      });
      return String(a.id);
    },

    async onboardingUrl(accountId, { returnUrl, refreshUrl }) {
      const l = await call("POST", "/account_links", { form: { account: accountId, type: "account_onboarding", return_url: returnUrl, refresh_url: refreshUrl } });
      return String(l.url);
    },

    async getAccount(accountId) {
      const a = await call("GET", `/accounts/${encodeURIComponent(accountId)}`);
      return { chargesEnabled: a.charges_enabled === true, detailsSubmitted: a.details_submitted === true };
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
      return mapSession(await call("GET", `/checkout/sessions/${encodeURIComponent(sessionId)}`, { account: accountId }));
    },

    async refund(accountId, paymentId, amount, key) {
      const r = await call("POST", "/refunds", { form: { payment_intent: paymentId, amount: String(amount) }, account: accountId, key });
      if (r.status === "failed" || r.status === "canceled") throw new StripeApiError("Stripe could not make this refund", 402);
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
  signed(event: ConnectEvent): { rawBody: string; headers: Headers };
} {
  if ((opts.env ?? process.env.NODE_ENV) === "production") throw new Error("Payment simulator is disabled in production");
  if (opts.secret.length < 16) throw new Error("Simulator webhook secret must be at least 16 characters");
  const payments = simulated.payments;
  const refunds = simulated.refunds;
  const sign = (raw: string) => createHmac("sha256", opts.secret).update(raw).digest("hex");
  return {
    id: "dev-simulator",
    isTest: true,
    payments,
    refunds,
    async createAccount(i) {
      return `sim_acct_${i.tenantId}`;
    },
    async onboardingUrl(_account, { returnUrl }) {
      return returnUrl;
    },
    async getAccount() {
      return { chargesEnabled: true, detailsSubmitted: true };
    },
    async createCheckout(i) {
      const sessionId = `sim_cs_${randomUUID()}`;
      const amount = i.lines.reduce((s, l) => s + l.unitAmount * l.quantity, 0) + i.shipping.amount;
      payments.set(sessionId, { orderId: i.orderId, paid: false, paymentId: null, amount, currency: i.currency, email: null, name: null, phone: null, shipTo: null });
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
const simulated = { payments: new Map<string, ShopPayment>(), refunds: [] as { paymentId: string; amount: number; key: string }[] };

/** The provider renters are paid through, or null with the reason (shown to the super admin). */
export function connectProvider(env: NodeJS.ProcessEnv = process.env): { provider: ConnectProvider; reason: null } | { provider: null; reason: string } {
  const [stripe, sim] = paymentProviderStatuses(env);
  if (sim?.configured) return { provider: createConnectSimulator({ secret: env.DEV_PAYMENT_WEBHOOK_SECRET!, baseUrl: (env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "") }), reason: null };
  if (!stripe?.configured) return { provider: null, reason: stripe?.detail ?? "Stripe is not set up." };
  if (!env.STRIPE_CONNECT_WEBHOOK_SECRET) return { provider: null, reason: "STRIPE_CONNECT_WEBHOOK_SECRET is missing: payments to renters can't be confirmed." };
  return { provider: createStripeConnect({ secretKey: env.STRIPE_SECRET_KEY!, webhookSecret: env.STRIPE_CONNECT_WEBHOOK_SECRET }), reason: null };
}
