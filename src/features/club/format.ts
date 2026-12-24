import type { ClubCode, PublicEvent } from "@/lib/club/types";
import { MARKETS } from "@/lib/markets";
import { formatMoney, type CurrencyCode } from "@/lib/money";

const locale = (c: CurrencyCode) => (c === "USD" ? MARKETS.US.locale : "en-IE");
export const cash = (amount: number, currency: CurrencyCode) => formatMoney({ amount, currency }, locale(currency)).replace(/[.,]00(?=\D|$)/, "");

/** "€3 off", "10% off". */
export function offText(c: Pick<ClubCode, "kind" | "basisPoints" | "amount" | "currency">): string {
  if (c.kind === "percent") return `${((c.basisPoints ?? 0) / 100).toLocaleString("en", { maximumFractionDigits: 2 })}% off`;
  return c.amount && c.currency ? `${cash(c.amount, c.currency)} off` : "";
}
export function termsText(c: ClubCode): string {
  return [
    c.minSubtotal && c.currency ? `orders from ${cash(c.minSubtotal, c.currency)}` : "",
    c.currency ? `${c.currency} orders` : "",
    c.endsAt ? `until ${day(c.endsAt)}` : "",
  ].filter(Boolean).join(" · ");
}

export const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const moment = (iso: string) => `${new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC`;

export function eventWhen(e: PublicEvent): string {
  if (e.phase === "soon") return `Starts ${moment(e.startsAt)}`;
  if (e.phase === "open") return `Until ${moment(e.endsAt)}`;
  return `Ended ${day(e.endsAt)}`;
}

const region = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
export const countryName = (code: string) => region?.of(code) ?? code;
