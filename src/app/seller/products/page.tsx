import { connectProvider } from "@/lib/payments/connect";
import { openCheckouts } from "@/lib/tenants/checkout/setup";
import { brandOf } from "@/lib/brands";
import { BrandLogo } from "@/components/Brand";
import Link from "@/components/SmartLink";
import { ArrowUpRight } from "lucide-react";
import { fmtPrice } from "@/features/rentals/format";
import { ImportLink } from "@/features/seller/ImportLink";
import { PhotoCopier } from "@/features/seller/PhotoCopier";
import { RowAction } from "@/features/seller/forms";
import { Callout, PageTitle, Panel, Pill } from "@/features/seller/ui";
import { getSql } from "@/lib/db/client";
import { requireSeller } from "@/lib/tenants/access";
import { linkHost } from "@/lib/tenants/payment-links";
import { profitOf } from "@/lib/tenants/profit";
import { listProducts, MAX_PRODUCTS, mediaUrl } from "@/lib/tenants/service";
import { moveProductAction, productStatusAction } from "../actions";
import { resizedImageUrl } from "@/lib/catalog/image";

export const metadata = { title: "Products" };

export default async function SellerProductsPage({ searchParams }: { searchParams: Promise<{ deleted?: string; imported?: string; updated?: string; noroom?: string }> }) {
  const ctx = await requireSeller();
  if (!ctx) return null;
  const { deleted, ...done } = await searchParams;
  const [added, refreshed, noRoom] = [done.imported, done.updated, done.noroom].map((v) => Math.min(MAX_PRODUCTS, Math.max(0, Math.trunc(Number(v)) || 0))) as [number, number, number];
  const products = await listProducts(getSql(), ctx.tenant.id);
  const full = products.length >= MAX_PRODUCTS;
  const { provider } = connectProvider();
  const checkoutIn = provider ? (await openCheckouts(getSql(), [ctx.tenant.id], provider.isTest)).get(ctx.tenant.id) : undefined;
  const waiting = products.filter((p) => p.photo_source_url && !p.image_path).map((p) => ({ id: p.id, title: p.title }));
  return (
    <>
      <PageTitle
        title="Products"
        description={`What's on your shelves, in shelf order (first = most visible, at eye level near the door). Up to ${MAX_PRODUCTS} products.`}
        actions={
          <>
            <ImportLink className="btn-ghost px-5 py-2.5">Import products</ImportLink>
            {full ? <span className="self-center text-sm text-ink-soft">Shelves full</span> : <Link href="/seller/products/new" className="btn-primary px-5 py-2.5">+ Add product</Link>}
          </>
        }
      />
      {deleted && (
        <div className="mb-4">
          <Callout tone="ok">Product deleted.</Callout>
        </div>
      )}
      {added + refreshed > 0 && (
        <div className="mb-4">
          <Callout tone="ok" title={[added && `${added} product${added === 1 ? "" : "s"} added`, refreshed && `${refreshed} refreshed`].filter(Boolean).join(", ")}>
            {noRoom > 0 && `${noRoom} left out because your shelves are full. `}Next: open a product to add your supplier link and cost, and you&apos;ll see your profit here.
          </Callout>
        </div>
      )}
      <PhotoCopier waiting={waiting} />
      {products.length === 0 ? (
        <Panel>
          <div className="py-10 text-center">
            <p className="font-display text-2xl font-bold">Your shelves are empty</p>
            <p className="mx-auto mt-2 max-w-md text-sm text-ink-soft">Bring in your products from your Shopify store or a file, or add them one by one with a photo, a price and your payment link.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <ImportLink className="btn-yellow px-6 py-3 text-sm">Import products</ImportLink>
              <Link href="/seller/products/new" className="btn-ghost px-6 py-3 text-sm">Add one by hand</Link>
            </div>
          </div>
        </Panel>
      ) : (
        <Panel pad={false}>
          <ul className="divide-y divide-line">
            {products.map((p, i) => {
              const img = mediaUrl(p.image_bucket, p.image_path);
              const host = linkHost(p.payment_url ?? ctx.tenant.default_payment_url);
              const profit = profitOf(p.price, p.supplier_cost);
              const [paysOn, buysAt] = [brandOf(host), brandOf(p.supplier_url)];
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                  <span className="w-6 text-center text-xs font-semibold text-ink-soft tabular-nums">{i + 1}</span>
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-sand ring-1 ring-line">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {img ? <img src={resizedImageUrl(img, 256)} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full items-center justify-center text-[10px] text-ink-soft">No photo</span>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <Link href={`/seller/products/${p.id}`} className="font-semibold hover:underline">{p.title}</Link>
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-ink-soft">
                      <span className="font-semibold text-ink">{fmtPrice(p.price, p.currency)}</span>
                      {p.hidden_by_admin ? <Pill tone="red">Hidden by our team</Pill> : p.status === "published" ? <Pill tone="green">On the shelves</Pill> : <Pill>Draft</Pill>}
                      {checkoutIn === p.currency && p.price > 0 ? <span className="text-xs">Sold with your checkout</span> : host ? <span className="text-xs">Pays on {paysOn && <BrandLogo id={paysOn} />} {host}</span> : <Pill tone="amber">No payment link</Pill>}
                      <span className="text-xs">{p.views} views · {p.buy_clicks} buy clicks</span>
                    </p>
                    {(profit || p.supplier_url) && (
                      <p className="mt-0.5 flex flex-wrap items-center gap-3 text-sm">
                        {profit && <span className={profit.amount > 0 ? "text-brand-light" : "text-red-700"}><b>{fmtPrice(profit.amount, p.currency)}</b> {profit.amount < 0 ? "loss" : "profit"} per sale{profit.percent !== null && ` (${profit.percent}%)`}</span>}
                        {p.supplier_url && <a href={p.supplier_url} target="_blank" rel="noopener noreferrer" className="font-semibold underline">{buysAt && <><BrandLogo id={buysAt} /> </>}Order from supplier<ArrowUpRight aria-hidden className="ml-0.5 inline h-3.5 w-3.5 align-[-2px]" /></a>}
                      </p>
                    )}
                    {p.hidden_by_admin && p.hidden_reason && <p className="mt-1 text-xs text-red-700">{p.hidden_reason}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <RowAction action={moveProductAction} fields={{ id: p.id, dir: "up" }} className="btn-ghost px-2.5" >↑<span className="sr-only">Move up</span></RowAction>
                    <RowAction action={moveProductAction} fields={{ id: p.id, dir: "down" }} className="btn-ghost px-2.5">↓<span className="sr-only">Move down</span></RowAction>
                    <RowAction action={productStatusAction} fields={{ id: p.id, publish: p.status === "published" ? "false" : "true" }}>
                      {p.status === "published" ? "Unpublish" : "Publish"}
                    </RowAction>
                    <Link href={`/seller/products/${p.id}`} className="btn-primary">Edit</Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}
    </>
  );
}
