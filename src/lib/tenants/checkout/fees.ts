/**
 * Commission on sales in rented shops: the rates, and what they mean in cents. Pure (browser and server, unit tested).
 *
 * The shopper pays `total`. Of that, `commission` + `processing` go to the platform's Stripe account at the moment of
 * the payment; the rest is the renter's. After a refund the renter gets the same share of the commission back. The
 * processing part stays, because Stripe keeps its card fee too.
 */
import { percentOf, money } from "../../money";

export type FeeCurrency = "EUR" | "USD";
export interface Rates {
  /** Commission in basis points: 1000 = 10%. */
  percentBps: number;
  /** Covers Stripe's card fee, which the platform pays: percent + a fixed amount per order. */
  processingBps: number;
  processingFixed: Record<FeeCurrency, number>;
}
export interface FeeSettings extends Rates {
  /** Days after the payment before an order's money can be withdrawn (it must have been sent, too). */
  holdDays: number;
  minWithdrawal: Record<FeeCurrency, number>;
  /** Renters may withdraw within minutes; Stripe bills the platform extra for each one. */
  instant: boolean;
  /** Products without checkout here lose their outside Buy link, so every sale passes through the commission. */
  onlyCheckout: boolean;
  /** An announced increase. */
  next: (Rates & { from: string }) | null;
}

export const FEES_SETTING = "tenants.fees";
/** EU rules for platforms (Regulation 2019/1150, article 3): sellers hear of a change at least 15 days before. */
export const NOTICE_DAYS = 15;
/** Stripe makes platforms pay out within 90 days (US: 2 years). We send it on our own well before that. */
export const AUTO_WITHDRAW_DAYS = 75;
export const MAX_COMMISSION_BPS = 5000;
const DAY = 86_400_000;

const int = (v: unknown, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;
const pair = (v: unknown, max: number): v is Record<FeeCurrency, number> => !!v && typeof v === "object" && int((v as Record<string, unknown>).EUR, max) && int((v as Record<string, unknown>).USD, max);
const isRates = (v: unknown): v is Rates => {
  const r = v as Rates | null;
  return !!r && typeof r === "object" && int(r.percentBps, MAX_COMMISSION_BPS) && int(r.processingBps, 2000) && pair(r.processingFixed, 1000);
};

/** The stored setting, or null when it was never saved or is damaged (then nobody can sell: no sale without clear rates). */
export function parseFeeSettings(v: unknown): FeeSettings | null {
  const s = v as FeeSettings | null;
  if (!isRates(s) || !int(s.holdDays, 60) || !pair(s.minWithdrawal, 100_000) || typeof s.instant !== "boolean" || typeof s.onlyCheckout !== "boolean") return null;
  if (s.next !== null && (!isRates(s.next) || Number.isNaN(Date.parse(s.next.from)))) return null;
  return s;
}

const rates = (r: Rates): Rates => ({ percentBps: r.percentBps, processingBps: r.processingBps, processingFixed: { EUR: r.processingFixed.EUR, USD: r.processingFixed.USD } });

/** The rates for an order placed at `now`. */
export const ratesAt = (s: FeeSettings, now = new Date()): Rates => rates(s.next && now >= new Date(s.next.from) ? s.next : s);

const higher = (a: Rates, b: Rates) => a.percentBps > b.percentBps || a.processingBps > b.processingBps || a.processingFixed.EUR > b.processingFixed.EUR || a.processingFixed.USD > b.processingFixed.USD;

/** New settings from the form. Lower rates count at once; if any part gets higher, the new rates start after the notice period. */
export function changeFees(current: FeeSettings | null, wanted: Omit<FeeSettings, "next">, anyoneSelling: boolean, now = new Date()): FeeSettings {
  if (!current || !anyoneSelling) return { ...wanted, next: null };
  const today = ratesAt(current, now);
  if (!higher(wanted, today)) return { ...wanted, next: null };
  const same = current.next && now < new Date(current.next.from) && !higher(wanted, current.next) && !higher(current.next, wanted);
  return { ...wanted, ...today, next: { ...rates(wanted), from: same ? current.next!.from : new Date(now.getTime() + NOTICE_DAYS * DAY).toISOString() } };
}

export interface OrderFees {
  commission: number;
  processing: number;
}

/** Both parts in cents, rounded half up. Together they always leave the renter at least one cent (Stripe's rule). */
export function feesOf(total: number, currency: FeeCurrency, r: Rates): OrderFees {
  const share = (bps: number) => percentOf(money(total, currency), bps).amount;
  const commission = Math.min(share(r.percentBps), total - 1);
  return { commission, processing: Math.min(share(r.processingBps) + r.processingFixed[currency], total - 1 - commission) };
}

/** Commission to give back once `refunded` of `total` was refunded, in all (half up; a full refund returns all of it). */
export function commissionBack(commission: number, total: number, refunded: number): number {
  const [c, t, r] = [BigInt(commission), BigInt(total), BigInt(refunded)];
  return Number((2n * c * r + t) / (2n * t));
}

export interface FeeOrder {
  total: number;
  refunded_total: number;
  commission: number;
  processing: number;
  commission_returned: number;
}
/** What the renter keeps of an order. Negative after a full refund: the card fee is lost. */
export const renterShare = (o: FeeOrder): number => o.total - o.refunded_total - o.commission - o.processing + o.commission_returned;

/** First moment the money of an order can be withdrawn, if it has been sent by then. */
export const unlocksAt = (paidAt: Date, holdDays: number): Date => new Date(paidAt.getTime() + holdDays * DAY);

export const percentText = (bps: number): string => `${(bps / 100).toFixed(2).replace(/\.?0+$/, "")}%`;
