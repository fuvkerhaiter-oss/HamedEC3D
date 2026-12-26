import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BrandText } from "@/components/Brand";
import { fmtDay, fmtPrice } from "@/features/rentals/format";
import { resizedImageUrl } from "@/lib/catalog/image";
import { verifyShopOrderToken } from "@/lib/checkout/order-link";
import { getSql, isDbConfigured } from "@/lib/db/client";
import { countryName } from "@/lib/storefront/supporters";
import { shopperOrder } from "@/lib/tenants/checkout/orders";
import { orderName, SHOPPER_STATUS } from "@/lib/tenants/checkout/rules";
import { RefreshWhilePending } from "@/features/shop-checkout/RefreshWhilePending";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your order", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** A shopper's order at a renter's shop. Opened with the signed link from the confirmation email. */
export default async function ShopOrderPage({ searchParams }: { searchParams: Promise<{ id?: string; t?: string; paid?: string }> }) {
  const { id = "", t, paid } = await searchParams;
  if (!isDbConfigured() || !verifyShopOrderToken(id, t)) notFound();
  const o = await shopperOrder(getSql(), id);
  if (!o) notFound();
  const money = (n: number) => fmtPrice(n, o.currency);
  const waiting = o.status === "pending" && !!paid; // Stripe's confirmation takes a few seconds
  const steps = [["Paid", o.paid_at], ["On its way", o.shipped_at], ["Delivered", o.delivered_at]] as const;
  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-12">
      {waiting && <RefreshWhilePending />}
      <p className="text-sm font-semibold text-ink-soft">Order {orderName(o.number)} at {o.seller.brand}</p>
      <h1 className="mt-2 font-display text-4xl font-extrabold leading-[0.95] tracking-[-0.03em] sm:text-6xl">{waiting ? "Confirming your payment…" : paid && o.status === "paid" ? "Thank you!" : SHOPPER_STATUS[o.status]}</h1>
      {o.is_test && <p className="mt-4 rounded-xl bg-amber/20 px-4 py-3 text-sm"><b>Test order.</b> No real money was taken and nothing is sent.</p>}
      {paid && o.status === "paid" && <p className="mt-4 text-lg text-ink-soft">{o.seller.brand} has your order. The confirmation is on its way to your email.</p>}
      {o.paid_at && o.status !== "refunded" && (
        <ol className="mt-8 grid grid-cols-3 gap-3">
          {steps.map(([label, at]) => (
            <li key={label} className={`border-t-4 pt-2 text-sm ${at ? "border-brand font-semibold" : "border-line text-ink-soft"}`}>{label}<span className="block text-xs font-normal text-ink-soft">{at ? fmtDay(at) : label === "On its way" ? `within ${o.seller.daysMin}–${o.seller.daysMax} business days` : ""}</span></li>
          ))}
        </ol>
      )}
      {o.tracking_number && (
        <p className="mt-6 rounded-2xl bg-sand px-5 py-4 text-sm"><b><BrandText>{o.carrier ?? ""}</BrandText></b> · <span className="font-mono">{o.tracking_number}</span>{o.tracking_url && <> · <a href={o.tracking_url} target="_blank" rel="noopener noreferrer nofollow" className="font-semibold underline">Track parcel</a></>}</p>
      )}
      <ul className="mt-10 divide-y divide-line border-y border-line">
        {o.items.map((i, n) => (
          <li key={n} className="flex items-center gap-4 py-4">
            <span className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-sand">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {i.imageUrl && <img src={resizedImageUrl(i.imageUrl, 256)} alt="" className="h-full w-full object-cover" />}
            </span>
            <span className="min-w-0 flex-1"><b className="block">{i.title}</b><span className="text-sm text-ink-soft">{i.option && `${i.option} · `}{i.quantity} × {money(i.unitPrice)}</span></span>
            <span className="tabular-nums">{money(i.unitPrice * i.quantity)}</span>
          </li>
        ))}
      </ul>
      <dl className="ml-auto mt-4 max-w-xs space-y-1 text-sm">
        <div className="flex justify-between"><dt className="text-ink-soft">Delivery</dt><dd>{o.shipping_total ? money(o.shipping_total) : "Free"}</dd></div>
        <div className="flex justify-between text-base font-bold"><dt>Total</dt><dd>{money(o.total)}</dd></div>
        {o.refunded_total > 0 && <div className="flex justify-between text-brand"><dt>Refunded</dt><dd>{money(o.refunded_total)}</dd></div>}
      </dl>
      <div className="mt-10 grid gap-8 text-sm leading-relaxed sm:grid-cols-2">
        {o.ship_to && <div><h2 className="font-display text-lg font-bold">Delivery to</h2><p className="mt-1 text-ink-soft">{o.ship_to.name}<br />{o.ship_to.line1}{o.ship_to.line2 && <><br />{o.ship_to.line2}</>}<br />{o.ship_to.postalCode} {o.ship_to.city}{o.ship_to.region && `, ${o.ship_to.region}`}<br />{countryName(o.ship_to.country)}</p></div>}
        <div>
          <h2 className="font-display text-lg font-bold">Questions, returns, changed your mind?</h2>
          <p className="mt-1 text-ink-soft">Write to the seller, {o.seller.legalName}: <a href={`mailto:${o.seller.email}?subject=${encodeURIComponent(`Order ${orderName(o.number)}`)}`} className="font-semibold text-ink underline">{o.seller.email}</a></p>
          <p className="mt-2 whitespace-pre-line text-ink-soft">{o.seller.returnsPolicy}</p>
        </div>
      </div>
    </div>
  );
}
