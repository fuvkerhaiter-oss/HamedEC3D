import { checkoutAllowed } from "@/lib/tenants/checkout/setup";
import { BrandName } from "@/components/Brand";
import Link from "@/components/SmartLink";
import { ImportProducts } from "@/features/seller/ImportProducts";
import { Callout, PageTitle, Panel } from "@/features/seller/ui";
import { getSql } from "@/lib/db/client";
import { requireSeller } from "@/lib/tenants/access";
import { listProducts, MAX_PRODUCTS } from "@/lib/tenants/service";

export const metadata = { title: "Import products" };

const ORDER_STEPS = [
  { title: "A shopper taps Buy", body: "They see the product in your 3D shop, then pay on your own store or payment page." },
  { title: "You order from your supplier", body: "By hand with the supplier link you saved, or automatically with the dropshipping app of your store." },
  { title: "Your supplier ships it", body: "Straight to the shopper. You keep the difference." },
];

export default async function ImportProductsPage() {
  const ctx = await requireSeller();
  if (!ctx) return null;
  const products = await listProducts(getSql(), ctx.tenant.id);
  return (
    <>
      <PageTitle title="Import products" description="Bring the products you already sell into your 3D shop, with their photos, prices and Buy links." actions={<Link href="/seller/products" className="btn-ghost px-5 py-2.5">← All products</Link>} />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <ImportProducts
          known={products.flatMap((p) => p.import_key ?? [])}
          count={products.length}
          max={MAX_PRODUCTS}
          defaultCurrency={ctx.leases[0]?.currency === "USD" ? "USD" : "EUR"}
          hasDefaultLink={!!ctx.tenant.default_payment_url}
          withOptions={await checkoutAllowed(getSql())}
        />
        <div className="space-y-6">
          <Panel title="Dropshipping with your shop">
            <ol className="space-y-4">
              {ORDER_STEPS.map((s, i) => (
                <li key={s.title} className="flex gap-3">
                  <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink text-sm font-bold text-white">{i + 1}</span>
                  <span className="text-sm">
                    <b className="block">{s.title}</b>
                    <span className="text-ink-soft">{s.body}</span>
                  </span>
                </li>
              ))}
            </ol>
          </Panel>
          <Callout title="No online store yet?">
            You can still sell: <Link href="/seller/products/new" className="font-semibold underline">add a product by hand</Link> with a payment link from <BrandName id="stripe" /> or <BrandName id="paypal" />. Make sure your payment page asks for the delivery address, because you need it to order from your supplier.
          </Callout>
          <Callout title="Import again any time">
            It refreshes the name, text, price and Buy link of the products you already have here. Your own photos, supplier details and shelf order stay.
          </Callout>
        </div>
      </div>
    </>
  );
}
