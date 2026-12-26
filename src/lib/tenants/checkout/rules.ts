/** Checkout of shop renters: prices, order states and what must be ready first. Pure (browser and server, unit tested). */

export type ShopOrderStatus = "pending" | "paid" | "ordered" | "shipped" | "delivered" | "cancelled" | "refunded";

/** paid → "ordered" (bought from the supplier) → shipped → delivered; a full refund can end it at any point after payment. */
const NEXT: Record<ShopOrderStatus, readonly ShopOrderStatus[]> = {
  pending: ["paid", "cancelled"],
  // The payment page closed, then the bank confirmed after all: the money was taken, so the order is real.
  cancelled: ["paid"],
  paid: ["ordered", "shipped", "refunded"],
  ordered: ["shipped", "refunded"],
  shipped: ["delivered", "refunded"],
  delivered: ["refunded"],
  refunded: [],
};
export const canMove = (from: ShopOrderStatus, to: ShopOrderStatus): boolean => NEXT[from].includes(to);

export const MAX_LINES = 10;
export const MAX_QUANTITY = 10;

export interface Totals {
  items: number;
  shipping: number;
  total: number;
}

/** Minor units. Shipping is one price per order, free from an amount of goods when the renter set one. */
export function totalsOf(lines: readonly { unitPrice: number; quantity: number }[], ship: { price: number; freeFrom: number | null }): Totals {
  const items = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  if (!Number.isSafeInteger(items) || items <= 0) throw new Error("Order total must be a positive whole number of cents");
  const shipping = ship.freeFrom !== null && items >= ship.freeFrom ? 0 : ship.price;
  return { items, shipping, total: items + shipping };
}

export interface CheckoutSetup {
  stripe_account_id: string | null;
  stripe_test: boolean;
  charges_enabled: boolean;
  /** Stripe has a bank account or debit card to pay to. */
  payouts_enabled?: boolean;
  details_submitted: boolean;
  enabled: boolean;
  currency: "EUR" | "USD";
  legal_name: string | null;
  address: string | null;
  country: string | null;
  registration: string | null;
  vat_id: string | null;
  support_email: string | null;
  ship_countries: string[];
  ship_price: number;
  ship_free_from: number | null;
  ship_days_min: number | null;
  ship_days_max: number | null;
  returns_policy: string | null;
  accepted_terms_at: Date | null;
}

export type SetupStep = "stripe" | "seller" | "delivery";

/** What is still missing before shoppers can pay (empty = ready to be switched on). */
export function missingSteps(c: CheckoutSetup | null, paymentsAreTest: boolean): SetupStep[] {
  const out: SetupStep[] = [];
  if (!c?.stripe_account_id || !c.charges_enabled || c.stripe_test !== paymentsAreTest) out.push("stripe");
  if (!c?.legal_name || !c.address || !c.country || !c.registration || !c.support_email || !c.accepted_terms_at) out.push("seller");
  if (!c?.ship_countries.length || !c.ship_days_min || !c.ship_days_max || !c.returns_policy) out.push("delivery");
  return out;
}

export const STATUS_LABEL: Record<ShopOrderStatus, string> = {
  pending: "Waiting for payment",
  paid: "New: order it",
  ordered: "Ordered from supplier",
  shipped: "On its way",
  delivered: "Delivered",
  cancelled: "Not paid",
  refunded: "Refunded",
};
/** The same states in the shopper's words. */
export const SHOPPER_STATUS: Record<ShopOrderStatus, string> = {
  pending: "Waiting for your payment",
  paid: "Paid. The shop is preparing it",
  ordered: "Paid. The shop is preparing it",
  shipped: "On its way to you",
  delivered: "Delivered",
  cancelled: "Not paid, nothing was charged",
  refunded: "Refunded",
};

export const orderName = (n: number | string) => `S-${n}`;
