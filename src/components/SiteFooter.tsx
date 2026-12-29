import Image from "next/image";
import brandLogo from "@/assets/hero/wego-shiiip-logo.webp";
import Link from "@/components/SmartLink";
import { getCatalog } from "@/lib/catalog/source";
import { GUIDES } from "@/lib/content/guides";
import { getStorefrontSettings, listPublishedPages } from "@/lib/storefront/settings";

const link = "text-white/80 transition hover:text-white hover:underline hover:decoration-amber hover:decoration-2 hover:underline-offset-4";

function Column({ title, links, children }: { title: string; links: { href: string; label: string }[]; children?: React.ReactNode }) {
  return (
    <div>
      <p className="font-display text-xl text-amber">{title}</p>
      <ul className="mt-3 space-y-2.5 text-sm">
        {links.map((n) => <li key={n.href}><Link href={n.href} className={link}>{n.label}</Link></li>)}
      </ul>
      {children}
    </div>
  );
}

/** Same footer everywhere: one column for shoppers, one for brands, one for help and the legal pages. */
export async function SiteFooter() {
  const [{ business }, pages, catalog] = await Promise.all([getStorefrontSettings(), listPublishedPages(), getCatalog().catch(() => null)]);
  // Crawlable links to every department that has products (the 3D store and filters are not crawlable paths).
  const departments = catalog ? catalog.categories.filter((c) => catalog.products.some((p) => p.categoryId === c.id)) : [];
  return (
    <footer className="bg-brand-deep text-white">
      <div className="mx-auto grid max-w-6xl gap-x-10 gap-y-12 px-5 pb-12 pt-16 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Link href="/" className="inline-flex" aria-label="WEGO SHIIIP, front door">
            <Image src={brandLogo} alt="" sizes="160px" className="h-16 w-auto" />
          </Link>
          <p className="mt-5 max-w-xs text-sm leading-relaxed text-white/75">A 3D mall for families and their animals. Shoppers find things for dogs and cats, brands open their own shop.</p>
          <p className="mt-4 text-sm text-white/75">European Union in euros, United States in US dollars.</p>
        </div>
        <Column
          title="Shop"
          links={[
            { href: "/shop", label: "Shopping at WEGO SHIIIP" }, { href: "/store", label: "3D store" }, { href: "/catalog", label: "Catalog" },
            ...departments.map((c) => ({ href: `/category/${c.slug}`, label: c.name })), { href: "/club", label: "Rewards" },
            ...(GUIDES.length ? [{ href: "/guides", label: "Guides" }] : []), { href: "/account", label: "Your account & orders" },
          ]}
        />
        <Column title="Sell" links={[{ href: "/sell", label: "Open your own shop" }, { href: "/rent-a-shop", label: "Plans and booking" }, { href: "/seller", label: "Shop dashboard" }]} />
        <Column
          title="Help"
          links={[{ href: "/contact", label: "Help, order tracking & contact" }, { href: "/withdraw", label: "Withdraw from contract" }, { href: "/about", label: "About us" }, ...pages.map((p) => ({ href: `/pages/${p.slug}`, label: p.title }))]}
        />
      </div>
      <div className="bg-ink">
        <div className="mx-auto flex max-w-6xl flex-col justify-between gap-2 px-5 py-5 text-xs text-white/70 sm:flex-row">
          <p>© {new Date().getFullYear()} WEGO SHIIIP{business.verified ? ` · Operated by ${business.legalName}` : ""}</p>
          <p className="font-semibold">Happy Family, Happy Animals</p>
        </div>
      </div>
    </footer>
  );
}
