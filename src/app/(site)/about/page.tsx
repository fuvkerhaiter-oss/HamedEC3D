import type { Metadata } from "next";
import Link from "@/components/SmartLink";
import { BusinessDetails } from "@/components/BusinessDetails";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { getStorefrontSettings, listPublishedPages } from "@/lib/storefront/settings";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: "About us",
  description: "WEGO SHIIIP is an online pet store: products for dogs, cats and the families who love them, delivered in the EU and the US.",
  alternates: { canonical: "/about" },
};

/**
 * About + contact routes. Only facts the code or the owner's Settings guarantee: what we sell, where we deliver,
 * how to reach us. No invented history, team, numbers or testimonials.
 */
export default async function AboutPage() {
  const [{ business }, pages] = await Promise.all([getStorefrontSettings(), listPublishedPages()]);
  const legal = pages.filter((p) => ["terms", "privacy", "returns", "shipping", "legal-notice", "about"].includes(p.slug));
  return (
    <div className="mx-auto w-full max-w-4xl px-5 py-12">
      <Breadcrumbs items={[{ name: "Home", path: "/" }, { name: "About us", path: "/about" }]} className="mb-6" />
      <p className="eyebrow text-brand">Happy Family, Happy Animals</p>
      <h1 className="mt-2 font-display text-5xl leading-none">About WEGO SHIIIP</h1>
      <div className="mt-6 max-w-2xl space-y-4 leading-relaxed text-ink-soft">
        <p>We are an online pet store. We sell products for dogs, cats and the families who look after them, with prices in euros for the European Union and in US dollars for the United States.</p>
        <p>You can shop the normal way in our <Link href="/catalog" className="underline">catalog</Link>, or walk through the same shelves in our <Link href="/store" className="underline">3D store</Link>. Prices, stock and delivery costs are the same in both.</p>
      </div>

      <div className="mt-10 grid gap-6 md:grid-cols-2">
        <BusinessDetails business={business} />
        <section aria-labelledby="reach-us" className="rounded-3xl bg-white p-7 ring-1 ring-line">
          <h2 id="reach-us" className="font-display text-2xl">Get in touch</h2>
          <ul className="mt-4 space-y-2 text-sm">
            <li><Link href="/contact#message" className="underline">Send us a message</Link> (we reply by email)</li>
            <li><Link href="/contact#track" className="underline">Track an order</Link> (no account needed)</li>
            <li><Link href="/withdraw" className="underline">Withdraw from a contract</Link> (EU, 14 days)</li>
          </ul>
          {legal.length > 0 && (
            <>
              <h3 className="mt-6 text-sm font-semibold">Policies</h3>
              <ul className="mt-2 space-y-1.5 text-sm">
                {legal.map((p) => <li key={p.slug}><Link href={`/pages/${p.slug}`} className="underline">{p.title}</Link></li>)}
              </ul>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
