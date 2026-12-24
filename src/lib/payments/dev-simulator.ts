/**
 * DEVELOPMENT PAYMENT SIMULATOR — clearly labelled, never usable in production.
 * Signs webhooks with HMAC-SHA256 so the real verification path is exercised.
 */
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { money, type Money } from "../money";
import { WebhookVerificationError, type PaymentEvent, type PaymentProvider, type PaymentStatus, type SubscriptionState, type TrialBilling } from "./types";

export const SIMULATOR_SIGNATURE_HEADER = "x-sim-signature";
const MAX_SKEW_SECONDS = 300;

export function assertSimulatorAllowed(env: string | undefined = process.env.NODE_ENV): void {
  if (env === "production") throw new Error("Payment simulator is disabled in production");
}

export function signSimulatorPayload(rawBody: string, secret: string, timestamp: number): string {
  const sig = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
  return `t=${timestamp},v1=${sig}`;
}

export function createDevPaymentSimulator(opts: { secret: string; baseUrl: string; now?: () => number; env?: string }): PaymentProvider & {
  /** Build a signed webhook as the simulator "provider" would send it. */
  buildWebhook(event: Omit<PaymentEvent, "eventId" | "occurredAt"> & { eventId?: string }): { rawBody: string; headers: Headers };
  readonly trials: TrialBilling;
  readonly state: { holds: Map<string, { amount: Money; released: boolean }>; subscriptions: Map<string, SubscriptionState>; invoices: Map<string, { paid: boolean; amount: Money; paymentId: string | null }> };
} {
  assertSimulatorAllowed(opts.env);
  if (opts.secret.length < 16) throw new Error("Simulator webhook secret must be at least 16 characters");
  const now = opts.now ?? (() => Math.floor(Date.now() / 1000));
  const payments = new Map<string, PaymentStatus>();
  /** Holds, subscriptions and invoices live in memory; tests set them through `sim.state`. */
  const state = {
    holds: new Map<string, { amount: Money; released: boolean }>(),
    subscriptions: new Map<string, SubscriptionState>(),
    invoices: new Map<string, { paid: boolean; amount: Money; paymentId: string | null }>(),
  };
  const getSub = (id: string) => {
    const s = state.subscriptions.get(id);
    if (!s) throw new Error(`Simulator: unknown subscription ${id}`);
    return s;
  };
  const trials: TrialBilling = {
    async createHoldSession(input) {
      const providerSessionId = `sim_sess_${randomUUID()}`;
      const url = new URL("/dev/payment-simulator", opts.baseUrl);
      url.searchParams.set("session", providerSessionId);
      url.searchParams.set("order", input.orderId);
      return { providerSessionId, redirectUrl: url.toString() };
    },
    async getHold(id) {
      const h = state.holds.get(id);
      return { status: !h ? "other" : h.released ? "released" : "authorized", amount: h?.amount ?? money(0, "EUR"), customerId: "sim_cus", paymentMethodId: "sim_pm" };
    },
    async releaseHold(id) {
      const h = state.holds.get(id);
      if (h) h.released = true;
    },
    async startSubscription(input) {
      const id = `sim_sub_${input.orderId}`;
      const s = state.subscriptions.get(id) ?? { id, status: "trialing" as const, cancelAtPeriodEnd: false, currentPeriodEnd: input.trialEnd };
      state.subscriptions.set(id, s);
      return s;
    },
    async getSubscription(id) {
      return getSub(id);
    },
    async getInvoice(id) {
      const inv = state.invoices.get(id);
      if (!inv) throw new Error(`Simulator: unknown invoice ${id}`);
      return inv;
    },
    async setCancelAtPeriodEnd(id, cancel) {
      // Dev-server restarts lose the memory; cancelling must still work there.
      const s: SubscriptionState = { ...(state.subscriptions.get(id) ?? { id, status: "trialing" as const, currentPeriodEnd: new Date() }), cancelAtPeriodEnd: cancel };
      state.subscriptions.set(id, s);
      return s;
    },
    async cancelSubscription(id) {
      const s = state.subscriptions.get(id);
      if (s) state.subscriptions.set(id, { ...s, status: "ended" });
    },
    async billingPortalUrl(_customerId, returnUrl) {
      return returnUrl;
    },
  };

  return {
    id: "dev-simulator",
    isSandbox: true,
    trials,
    state,

    async createSession(input) {
      const providerSessionId = `sim_sess_${randomUUID()}`;
      const url = new URL("/dev/payment-simulator", opts.baseUrl);
      url.searchParams.set("session", providerSessionId);
      url.searchParams.set("order", input.orderId);
      return { providerSessionId, redirectUrl: url.toString() };
    },

    buildWebhook(event) {
      const full: PaymentEvent = { ...event, eventId: event.eventId ?? `sim_evt_${randomUUID()}`, occurredAt: new Date(now() * 1000).toISOString() };
      if (full.type === "hold.authorized") state.holds.set(full.providerPaymentId, { amount: full.amount, released: false });
      payments.set(full.providerPaymentId, full.type === "payment.succeeded" ? "succeeded" : full.type === "refund.succeeded" ? "refunded" : "failed");
      const rawBody = JSON.stringify(full);
      const headers = new Headers({ [SIMULATOR_SIGNATURE_HEADER]: signSimulatorPayload(rawBody, opts.secret, now()) });
      return { rawBody, headers };
    },

    async verifyWebhook(rawBody, headers) {
      const header = headers.get(SIMULATOR_SIGNATURE_HEADER);
      const match = header && /^t=(\d+),v1=([a-f0-9]{64})$/.exec(header);
      if (!match) throw new WebhookVerificationError("Missing or malformed signature");
      const ts = Number(match[1]);
      if (Math.abs(now() - ts) > MAX_SKEW_SECONDS) throw new WebhookVerificationError("Signature timestamp outside tolerance");
      const expected = Buffer.from(signSimulatorPayload(rawBody, opts.secret, ts).split("v1=")[1]!, "hex");
      const given = Buffer.from(match[2]!, "hex");
      if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
        throw new WebhookVerificationError("Invalid signature");
      }
      return JSON.parse(rawBody) as PaymentEvent;
    },

    async getPaymentStatus(providerPaymentId) {
      return payments.get(providerPaymentId) ?? "pending";
    },

    async refund(providerPaymentId, _amount: Money, idempotencyKey) {
      payments.set(providerPaymentId, "refunded");
      return { refundId: `sim_ref_${idempotencyKey}`, status: "succeeded" as const };
    },
  };
}
