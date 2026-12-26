import type { Metadata } from "next";
import Link from "@/components/SmartLink";
import { redirect } from "next/navigation";
import { BuyForm } from "@/features/shop-checkout/BuyForm";
import { getSql, isDbConfigured } from "@/lib/db/client";
import { connectProvider } from "@/lib/payments/connect";
import { countryName } from "@/lib/storefront/supporters";
import { loadBuyShop } from "@/lib/tenants/checkout/orders";
import { mediaUrl } from "@/lib/tenants/service";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Buy", robots: { index: false, follow: false } };

/** Buying at a renter's shop: who sells, what it costs in all, delivery and returns, all before the payment page. */
export default async function BuyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ cancelled?: string }> }) {
  const [{ id }, { cancelled }] = await Promise.all([params, searchParams]);
  const { provider } = connectProvider();
  const shop = provider && isDbConfigured() ? await loadBuyShop(getSql(), provider, id) : null;
  if (!shop || !provider) redirect(`/leaving/${id}`); // no checkout here: the product's own link, or "not found"
  const { setup, tenant } = shop;
  const days = `${setup.ship_days_min}–${setup.ship_days_max} business days`;
  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-10 sm:py-14">
      <Link href={`/store?shop=${tenant.shop_id}`} className="text-sm font-semibold underline underline-offset-4">← Back to {tenant.brand_name}</Link>
      {provider.isTest && <p className="mt-4 rounded-xl bg-amber/20 px-4 py-3 text-sm"><b>Test mode.</b> No real money is taken and nothing is sent.</p>}
      {cancelled && <p role="status" className="mt-4 rounded-xl bg-sand px-4 py-3 text-sm">Payment cancelled. You have not been charged.</p>}
      <div className="mt-8">
        <BuyForm
          firstId={id}
          brand={tenant.brand_name}
          currency={setup.currency}
          days={days}
          ship={{ price: setup.ship_price, freeFrom: setup.ship_free_from }}
          countries={setup.ship_countries.map((code) => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name))}
          products={shop.products.map((p) => ({
            id: p.id, title: p.title, description: p.description, price: p.price, imageUrl: mediaUrl(p.image_bucket, p.image_path),
            options: shop.options.filter((o) => o.product_id === p.id).map(({ id, label, price, available }) => ({ id, label, price, available })),
          }))}
        />
      </div>
      <section aria-labelledby="seller-title" className="mt-14 grid gap-x-14 gap-y-8 border-t border-line pt-8 text-sm leading-relaxed sm:grid-cols-2">
        <div>
          <h2 id="seller-title" className="font-display text-xl font-bold">You buy from {setup.legal_name}</h2>
          <p className="mt-2 whitespace-pre-line text-ink-soft">{setup.address}</p>
          <p className="text-ink-soft">{countryName(setup.country!)} · Registration {setup.registration}{setup.vat_id && ` · VAT ${setup.vat_id}`}</p>
          <p className="mt-1"><a href={`mailto:${setup.support_email}`} className="underline">{setup.support_email}</a></p>
          <p className="mt-3 text-ink-soft">{tenant.brand_name} is a business renting a shop in our 3D mall. It is the seller: it handles delivery, returns and questions. WEGO SHIIIP is not part of the sale and does not receive your payment.</p>
        </div>
        <div>
          <h2 className="font-display text-xl font-bold">Delivery and returns</h2>
          <p className="mt-2 text-ink-soft">Delivered in {days}.</p>
          <p className="mt-2 whitespace-pre-line text-ink-soft">{setup.returns_policy}</p>
          <p className="mt-2 text-ink-soft">In the EU you can change your mind within 14 days of receiving an online order, except for a few kinds of goods.</p>
        </div>
      </section>
    </div>
  );
}
