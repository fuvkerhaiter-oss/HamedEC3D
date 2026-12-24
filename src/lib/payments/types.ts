/**
 * Payment provider abstraction. Checkout talks only to this interface, so providers
 * can be added without rewriting checkout. Payment truth comes ONLY from verified
 * webhooks or server-side provider lookups — never from the client.
 */
import type { Money } from "../money";

export type PaymentStatus = "pending" | "succeeded" | "failed" | "refunded" | "partially_refunded";

export interface CreateSessionInput {
  orderId: string;
  amount: Money;
  customerEmail: string;
  successUrl: string;
  cancelUrl: string;
  idempotencyKey: string;
  /** Shown to the customer on the payment page, e.g. "WEGO SHIIIP order #1042". */
  label?: string;
  /**
   * Server-side order breakdown (from the saved order, never the client). When given and it adds up exactly to
   * `amount`, the provider shows every product line; otherwise it falls back to one line for `amount`.
   */
  breakdown?: OrderBreakdown;
  /** Payment page lifetime (providers clamp it to what they allow; Stripe: 30 min – 23 h). Default: SESSION_TTL_SECONDS. */
  expiresInSeconds?: number;
  /** Don't require a billing address (shop rentals already collect the business details). Default false. */
  noBillingAddress?: boolean;
}

export interface OrderBreakdown {
  lines: { name: string; unitAmount: number; quantity: number; imageUrl?: string | null }[];
  /** Order-level discount (coupon), minor units, ≥ 0. */
  discount: number;
  discountLabel?: string | null;
  shipping: number;
  shippingLabel: string;
  /** Tax ADDED on top (US, exclusive). 0 for EU prices that already include VAT. */
  taxAdded: number;
  /** Shown on the payment page, e.g. "Prices include 22% VAT". */
  note?: string | null;
}

export interface PaymentSession {
  providerSessionId: string;
  redirectUrl: string;
}

export interface PaymentEvent {
  /** Provider's unique event id — used to deduplicate webhook deliveries. */
  eventId: string;
  /**
   * payment.attempt_failed: one card attempt was declined; the hosted checkout lets the customer retry, so the order stays open.
   * payment.expired: the checkout session expired unpaid → the order is cancelled and its stock released.
   * hold.authorized: a card check (TrialBilling.createHoldSession) passed; nothing was charged.
   * subscription.*: shop rentals with automatic payments (lib/rentals/trials.ts).
   */
  type: "hold.authorized" | "subscription.paid" | "subscription.payment_failed" | "subscription.changed" | "payment.succeeded" | "payment.failed" | "payment.attempt_failed" | "payment.expired" | "refund.succeeded" | "refund.updated" | "payment.disputed";
  /** null when the provider event doesn't carry it (e.g. refunds); resolved via providerPaymentId. */
  orderId: string | null;
  providerPaymentId: string;
  amount: Money;
  occurredAt: string;
  /** The provider checkout session the event belongs to, when known. */
  providerSessionId?: string | null;
  /** payment.disputed: dispute status + reason from the provider. */
  dispute?: { id: string; status: string; reason: string } | null;
  /** payment.attempt_failed: provider's reason (e.g. "Your card was declined."). */
  failureMessage?: string | null;
  /** subscription.* only. */
  subscriptionId?: string | null;
  invoiceId?: string | null;
  /** refund.updated only: the provider refund and its current status. */
  refund?: { providerRefundId: string; status: ProviderRefundStatus; localRefundId?: string | null };
}

export type ProviderRefundStatus = "succeeded" | "pending" | "failed" | "canceled";

/** Actual settlement figures from the provider's balance transaction (never estimated). */
export interface BalanceFigures {
  transactionId: string;
  gross: number;
  fee: number;
  net: number;
  /** ISO 4217, upper case. May differ from the payment currency. */
  currency: string;
}

/** Payment as reported by the provider's own API (server-side lookup with the secret key). */
export interface VerifiedPayment {
  status: "succeeded" | "pending" | "failed" | "canceled";
  amountReceived: Money;
  /** null when the provider lookup doesn't report it. */
  amountRefunded: number | null;
  livemode: boolean | null;
  /** null when the balance transaction isn't available yet. */
  balance: BalanceFigures | null;
}

export interface SubscriptionState {
  id: string;
  status: "trialing" | "active" | "past_due" | "ended";
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: Date;
}

/** Card check (authorise, then release) + subscription with a free trial. Only providers that support it have it. */
export interface TrialBilling {
  /** Hosted page that authorises `hold` on the customer's card and saves the card. Never captures. */
  createHoldSession(input: Pick<CreateSessionInput, "orderId" | "customerEmail" | "successUrl" | "cancelUrl" | "idempotencyKey" | "expiresInSeconds"> & { hold: Money; label: string; notice: string }): Promise<PaymentSession>;
  getHold(paymentId: string): Promise<{ status: "authorized" | "released" | "other"; amount: Money; customerId: string | null; paymentMethodId: string | null }>;
  /** Idempotent. */
  releaseHold(paymentId: string): Promise<void>;
  startSubscription(input: { orderId: string; customerId: string; paymentMethodId: string; amount: Money; interval: "month" | "year"; trialEnd: Date; label: string; idempotencyKey: string }): Promise<SubscriptionState>;
  getSubscription(id: string): Promise<SubscriptionState>;
  getInvoice(id: string): Promise<{ paid: boolean; amount: Money; paymentId: string | null }>;
  setCancelAtPeriodEnd(id: string, cancel: boolean): Promise<SubscriptionState>;
  /** Ends it now, without further payments. Idempotent. */
  cancelSubscription(id: string): Promise<void>;
  /** Provider page where the customer changes the card and sees receipts. */
  billingPortalUrl(customerId: string, returnUrl: string): Promise<string>;
}

export class WebhookVerificationError extends Error {
  override name = "WebhookVerificationError";
}

export interface PaymentProvider {
  readonly id: string;
  /** True for sandbox/simulator providers. Live checkout must refuse these. */
  readonly isSandbox: boolean;
  readonly trials?: TrialBilling;
  createSession(input: CreateSessionInput): Promise<PaymentSession>;
  /**
   * Verify signature over the RAW request body, then parse. Throws WebhookVerificationError.
   * Returns null for authentic events we don't act on (they are still acknowledged with 200).
   */
  verifyWebhook(rawBody: string, headers: Headers): Promise<PaymentEvent | null>;
  getPaymentStatus(providerPaymentId: string): Promise<PaymentStatus>;
  /** Independent server-side lookup (Stripe). Absent for providers without one (dev simulator). */
  retrievePayment?(providerPaymentId: string): Promise<VerifiedPayment>;
  refund(
    providerPaymentId: string,
    amount: Money,
    idempotencyKey: string,
    meta?: { localRefundId: string; orderId: string },
  ): Promise<{ refundId: string; status: ProviderRefundStatus }>;
}
