import { percentText, renterShare } from "@/lib/tenants/checkout/fees";
import { ArrowUpRight } from "lucide-react";
import { notFound } from "next/navigation";
import { BrandLogo, BrandText } from "@/components/Brand";
import Link from "@/components/SmartLink";
import { fmtDay, fmtPrice } from "@/features/rentals/format";
import { RowAction } from "@/features/seller/forms";
import { CopyButton, OrderedForm, RefundForm, TrackingForm } from "@/features/seller/order-forms";
import { Callout, PageTitle, Panel, Pill } from "@/features/seller/ui";
import { brandOf } from "@/lib/brands";
import { resizedImageUrl } from "@/lib/catalog/image";
import { getSql } from "@/lib/db/client";
import { toDecimalString } from "@/lib/money";
import { countryName } from "@/lib/storefront/supporters";
import { requireSeller } from "@/lib/tenants/access";
import { addressLines } from "@/lib/tenants/checkout/emails";
import { getShopOrder, orderProfit } from "@/lib/tenants/checkout/orders";
import { orderName, STATUS_LABEL } from "@/lib/tenants/checkout/rules";
import { ordersVisible } from "@/lib/tenants/checkout/setup";
import { mediaUrl } from "@/lib/tenants/service";
import { deliveredAction } from "../../checkout-actions";
import { STATUS_TONE } from "../tone";

export const metadata = { title: "Order" };
const EVENT: Record<string, string> = { pending: "Payment page opened", paid: "Paid", ordered: "Ordered from supplier", shipped: "Sent", tracking_changed: "Tracking changed", delivered: "Delivered", refunded: "Refunded", partial_refund: "Partly refunded", cancelled: "Payment page closed", commission_returned: "Part of our commission returned to you", review: "Needs a look" };

export default async function SellerOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireSeller();
  if (!ctx) return null;
  const sql = getSql();
  const found = (await ordersVisible(sql, ctx.tenant.id)) ? await getShopOrder(sql, ctx.tenant.id, (await params).id) : null;
  if (!found) notFound();
  const { order: o, items, events } = found;
  const money = (n: number) => fmtPrice(n, o.currency);
  const profit = orderProfit(o, items);
  const address = addressLines(o);
  const left = o.total - o.refunded_total;
  const canWork = o.status === "paid" || o.status === "ordered" || o.status === "shipped";
  return (
    <>
      <PageTitle eyebrow={`Order ${orderName(o.number)}`} title={`${o.customer_name ?? "Customer"}, ${countryName(o.country)}`} description={<span className="flex flex-wrap items-center gap-2"><Pill tone={STATUS_TONE[o.status]}>{STATUS_LABEL[o.status]}</Pill>{o.is_test && <Pill>Test order: send nothing</Pill>}{o.paid_at && <>Paid on {fmtDay(o.paid_at)}</>}</span>} actions={<Link href="/seller/orders" className="btn-ghost px-5 py-2.5">← All orders</Link>} />
      {o.review && <div className="mb-5"><Callout tone="bad" title="Check this order before you send anything">{o.review}</Callout></div>}
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Panel title="1. Order it from your supplier" pad={false}>
            <ul className="divide-y divide-line">
              {items.map((i) => {
                const img = mediaUrl(i.image_bucket, i.image_path);
                const shop = brandOf(i.supplier_url);
                return (
                  <li key={i.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                    <span className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-sand ring-1 ring-line">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {img && <img src={resizedImageUrl(img, 256)} alt="" className="h-full w-full object-cover" />}
                    </span>
                    <span className="min-w-0 flex-1 basis-48">
                      <b className="block">{i.quantity} × {i.title}</b>
                      <span className="block text-sm text-ink-soft">{i.option_label && <b className="text-ink">{i.option_label} · </b>}{money(i.unit_price)} each{i.supplier_cost !== null && `, costs you ${money(i.supplier_cost)}`}</span>
                      {i.supplier_note && <span className="block text-sm text-ink-soft">Your note: {i.supplier_note}</span>}
                    </span>
                    {i.supplier_url ? <a href={i.supplier_url} target="_blank" rel="noopener noreferrer" className="btn-ghost">{shop && <BrandLogo id={shop} className="mr-1.5" />}Open supplier page<ArrowUpRight aria-hidden className="ml-1 inline h-4 w-4 align-[-3px]" /></a> : i.product_id && <Link href={`/seller/products/${i.product_id}`} className="text-sm underline">Add a supplier link</Link>}
                  </li>
                );
              })}
            </ul>
            <div className="grid gap-5 border-t border-line p-5 sm:grid-cols-2">
              <div>
                <h3 className="text-sm font-semibold">Send it to</h3>
                {address.length ? <address className="mt-1 text-sm not-italic leading-relaxed">{address.map((l, n) => <span key={n} className="block">{n === address.length - 1 ? countryName(l) : l}</span>)}{o.customer_phone && <span className="block text-ink-soft">{o.customer_phone}</span>}</address> : <p className="mt-1 text-sm text-ink-soft">No address yet.</p>}
                {address.length > 0 && <div className="mt-3"><CopyButton label="Copy address" text={[...address, o.customer_phone ?? ""].filter(Boolean).join("\n")} /></div>}
              </div>
              {(o.status === "paid" || o.status === "ordered") && <OrderedForm id={o.id} supplierRef={o.supplier_ref} again={o.status === "ordered"} />}
              {o.supplier_ref && !(o.status === "paid" || o.status === "ordered") && <p className="text-sm">Supplier&apos;s order number: <span className="font-mono">{o.supplier_ref}</span></p>}
            </div>
          </Panel>
          {(canWork || o.tracking_number) && (
            <Panel title="2. Add the tracking number" actions={o.status === "shipped" ? <RowAction action={deliveredAction} fields={{ id: o.id }}>It has arrived</RowAction> : undefined}>
              {o.tracking_number && <p className="mb-4 text-sm"><b><BrandText>{o.carrier ?? ""}</BrandText></b> · <span className="font-mono">{o.tracking_number}</span>{o.tracking_url && <> · <a href={o.tracking_url} target="_blank" rel="noopener noreferrer" className="underline">Track</a></>}</p>}
              {canWork && <TrackingForm id={o.id} carrier={o.carrier} number={o.tracking_number} url={o.tracking_url} again={o.status === "shipped"} />}
            </Panel>
          )}
          <Panel title="What happened">
            <ol className="space-y-2 text-sm">{events.map((e, n) => <li key={n} className="flex gap-4"><time className="w-36 shrink-0 text-ink-soft" dateTime={e.at.toISOString()}>{e.at.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" })}</time><span>{EVENT[e.kind] ?? e.kind}{e.kind === "partial_refund" || e.kind === "commission_returned" ? `: ${money(Number(e.note))}` : e.note && e.kind !== "review" ? `: ${e.note}` : ""}</span></li>)}</ol>
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel title="Money">
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between"><dt className="text-ink-soft">Products</dt><dd className="tabular-nums">{money(o.items_total)}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-soft">Delivery</dt><dd className="tabular-nums">{money(o.shipping_total)}</dd></div>
              <div className="flex justify-between font-bold"><dt>Customer paid</dt><dd className="tabular-nums">{money(o.total)}</dd></div>
              {o.refunded_total > 0 && <div className="flex justify-between text-red-700"><dt>Refunded</dt><dd className="tabular-nums">−{money(o.refunded_total)}</dd></div>}
              {o.commission + o.processing > 0 && <>
                <div className="flex justify-between"><dt className="text-ink-soft">Our commission ({percentText(o.commission_bps)})</dt><dd className="tabular-nums">−{money(o.commission - o.commission_returned)}</dd></div>
                <div className="flex justify-between"><dt className="text-ink-soft">Card costs</dt><dd className="tabular-nums">−{money(o.processing)}</dd></div>
                <div className="flex justify-between border-t border-line pt-2 font-bold"><dt>You get</dt><dd className="tabular-nums">{money(renterShare(o))}</dd></div>
              </>}
              {profit !== null ? <div className="flex justify-between border-t border-line pt-2"><dt>Your profit<span className="block text-xs text-ink-soft">After supplier costs, before taxes and ads</span></dt><dd className={`font-display text-xl font-extrabold tabular-nums ${profit > 0 ? "text-brand-light" : "text-red-700"}`}>{money(profit)}</dd></div> : null}
            </dl>
            {profit === null && <p className="mt-1.5 border-t border-line pt-2 text-xs text-ink-soft">Add your costs to the products to see your profit on the next orders.</p>}
          </Panel>
          {o.customer_email && <Panel title="Customer"><p className="text-sm">{o.customer_name}<br /><a href={`mailto:${o.customer_email}?subject=${encodeURIComponent(`Your order ${orderName(o.number)}`)}`} className="break-all underline">{o.customer_email}</a></p></Panel>}
          {o.paid_at && left > 0 && <Panel title="Refund"><RefundForm key={left} id={o.id} left={toDecimalString({ amount: left, currency: o.currency })} symbol={o.currency === "EUR" ? "€" : "$"} /></Panel>}
        </div>
      </div>
    </>
  );
}
