import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { BedDouble, Cat, Check, Dog, Footprints, HeartPulse, PawPrint, ReceiptText, Scissors, ShieldCheck, Soup, Undo2, UserRound, Volleyball, type LucideIcon } from "lucide-react";
import petFriends from "@/assets/hero/mega-market-hero.webp";
import stepInsideSign from "@/assets/hero/enter-store-sign.webp";
import clawMachine from "@/assets/home/claw-machine.webp";
import luckyWheel from "@/assets/home/lucky-wheel.webp";
import shopGold from "@/assets/home/shop-front-gold.webp";
import shopGreen from "@/assets/home/shop-front-green.webp";
import shopPink from "@/assets/home/shop-front-pink.webp";
import filmPoster from "@/assets/home/walkthrough-poster.webp";
import { EnterStoreButton, StorePortal } from "@/features/home/StorePortal";
import { SignMaker } from "@/features/home/SignMaker";
import { StoreFilm } from "@/features/home/StoreFilm";
import { OrderingNotice } from "@/features/checkout/OrderingNotice";
import { MarketPrice } from "@/features/rentals/MarketPrice";
import { fmtDay } from "@/features/rentals/format";
import { ShopCounter } from "@/features/rentals/ShopCounter";
import { loadPublicShops } from "@/lib/rentals/public";
import { TRIAL_DAYS } from "@/lib/rentals/trial";
import { LAUNCH_PROMO, promoActive, quotePlan, type RentalPlanId } from "@/lib/rentals/pricing";
import { getStorefrontSettings } from "@/lib/storefront/settings";
import { PET_CATEGORIES } from "@/lib/catalog/pet-categories";
import { getCatalog } from "@/lib/catalog/source";
import { JsonLd } from "@/components/JsonLd";
import { ProductCard } from "@/components/ProductCard";
import { categoryPath, isIndexable, organizationLd, siteUrl, websiteLd } from "@/lib/seo/site";

export const metadata: Metadata = {
  title: { absolute: "WEGO SHIIIP · Online Pet Store · Happy Family, Happy Animals" },
  description: "WEGO SHIIIP is an online pet store: products for dogs, cats and the families who love them. Shop the catalog, or walk our 3D store in your browser. Prices in EUR and USD.",
  alternates: { canonical: "/" },
};

/** Public profile URLs for schema.org sameAs (comma-separated, e.g. Instagram/TikTok). Empty = none listed. */
const SOCIAL = (process.env.NEXT_PUBLIC_SOCIAL_URLS ?? "").split(",").map((s) => s.trim()).filter((s) => s.startsWith("https://"));

// Hero copy is editable in Admin → Website Content (empty fields keep the defaults below).
export const revalidate = 60;

/** Facts the code guarantees (no review counts, sales numbers or delivery promises). */
const TRUST: { title: string; body: string; icon: LucideIcon }[] = [
  { title: "Secure payment", body: "Card details go straight to Stripe, never to us.", icon: ShieldCheck },
  { title: "Guest checkout", body: "No account needed to order.", icon: UserRound },
  { title: "14-day withdrawal (EU)", body: "Cancel online from your order page.", icon: Undo2 },
  { title: "Clear prices", body: "EU prices include VAT. Shipping shown before you pay.", icon: ReceiptText },
];

const STEPS: { title: string; body: string; keys: string[]; touchBody: string; touchKeys: string[] }[] = [
  { title: "Walk in", body: "Click into the store and look around with your mouse.", keys: ["Click"], touchBody: "Tap the picture to step inside. Turn your phone sideways for the best view.", touchKeys: ["Tap"] },
  { title: "Look closer", body: "Walk the aisles, aim at a product and press E to inspect it.", keys: ["W", "A", "S", "D", "E"], touchBody: "Use the joystick to walk and swipe anywhere else to look around.", touchKeys: ["Joystick", "Swipe"] },
  { title: "Fill your cart", body: "Add it from the shelf, keep exploring, check out when you're ready.", keys: ["C"], touchBody: "Face a product, tap the hand button and add it to your cart.", touchKeys: ["Hand", "Cart"] },
];

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  dogs: Dog, cats: Cat, toys: Volleyball, feeding: Soup, "beds-comfort": BedDouble, grooming: Scissors, "walking-travel": Footprints, "health-care": HeartPulse,
};

/** From the store artwork: sky, coral, leaf, sun. All pass AA with ink text. */
const TILE_COLORS = ["bg-amber", "bg-[#7fb8fb]", "bg-[#ff8a75]", "bg-[#7fd4a8]", "bg-[#ffb3cd]"];

const RENTAL_POINTS = [
  "Your brand name and logo on the lit sign above the door",
  "Your own colours, door lights and screens",
  "Your products on the shelves, linked to your own site",
  "We set it up with you. Nothing to install.",
];

const FAQ = [
  { q: "Do I need to download anything?", a: "No. The 3D store opens in the web browser you already have, on a computer or a phone." },
  { q: "What if my device can't run the 3D store?", a: "Use the catalog. It has the same products at the same prices, and it shares the same cart." },
  { q: "Where do you deliver?", a: "To the European Union, with prices in euros, and to the United States, with prices in US dollars. The delivery options and costs for your address are shown before you pay." },
  { q: "Can I change my mind after ordering?", a: "Yes. If you are a consumer in the EU you have 14 days from delivery to withdraw, and you can do it online from your order page." },
  { q: "How does the free shop trial work?", a: "Choose a free shop and a monthly or yearly plan. We check your card without charging it, and your shop is yours for 7 days. If you keep it, your card is charged when the trial ends. If not, cancel online before then and you pay nothing." },
  { q: "Who can rent a shop?", a: "Businesses and sellers with their own brand. We check every brand before it appears in the store." },
];

export default async function HomePage() {
  const [{ home, stockAllFaces, supporters }, { categories, products }, shops] = await Promise.all([getStorefrontSettings(), getCatalog(), loadPublicShops()]);
  const freeShops = shops.filter((s) => s.state === "available").length;
  const site = siteUrl();
  const now = new Date();
  // Real products only on the homepage grid (never mock data presented as stock); in development the sample
  // catalog is shown, labelled by the product cards / catalog banner.
  const featured = (products.some(isIndexable) ? products.filter(isIndexable) : products).filter((p) => p.variants.some((v) => v.stockQuantity > 0)).slice(0, 8);
  const few = featured.length > 0 && featured.length < 4;

  // Departments with products come first and are links; the planned pet departments without products yet are shown
  // as "Opening soon" (not links), so the page never sends anyone to an empty shelf.
  const stocked = categories
    .map((c) => ({ slug: c.slug, name: c.name, count: products.filter((p) => p.categoryId === c.id && p.status === "published").length }))
    .filter((c) => c.count > 0);
  const departments = [...stocked, ...PET_CATEGORIES.filter((c) => !stocked.some((s) => s.slug === c.slug)).map((c) => ({ slug: c.slug, name: c.name, count: 0 }))];

  const price = (plan: RentalPlanId, field: "amount" | "perMonth" | "regularAmount") => ({ EUR: quotePlan(plan, "EUR", now)[field], USD: quotePlan(plan, "USD", now)[field] });

  return (
    <>
      <JsonLd data={[organizationLd(site, SOCIAL), websiteLd(site)]} />

      {/* Hero: yellow behind the floating nav bar; copy left, the door to the 3D store right (phones: below the copy).
          The portal's slot must stay a direct child of this section, without transforms (StorePortal detaches it). */}
      <section className="relative isolate -mt-[6.875rem] flex flex-col overflow-hidden bg-amber pt-[6.875rem] text-ink lg:-mt-16 lg:pt-16 lg:min-h-[min(54rem,94svh)] lg:flex-row lg:items-center">
        <div className="relative z-0 order-2 mx-3 mb-3 aspect-[5/4] overflow-hidden rounded-[1.75rem] bg-ink sm:mx-5 sm:mb-5 sm:aspect-[16/10] lg:absolute lg:bottom-5 lg:left-[47%] lg:right-5 lg:top-[5.75rem] lg:order-none lg:m-0 lg:aspect-auto lg:rounded-[2.5rem]">
          <StorePortal image={petFriends} catalog={{ categories, products, stockAllFaces, supporters }} />
        </div>
        <div className="pointer-events-none order-1 mx-auto w-full max-w-[88rem] px-5 pb-6 pt-7 sm:pt-12 lg:order-none lg:px-10 lg:py-14">
          <div className="pointer-events-auto flex flex-col items-start lg:w-[43%]">
            <p className="text-sm font-bold sm:text-base">Happy Family, Happy Animals</p>
            <h1 className="mt-3 text-balance font-display text-[2.75rem] leading-[0.95] sm:text-7xl lg:text-[clamp(3.5rem,5.6vw,5.5rem)]">
              {home.heroTitle || "The pet store you can walk through."}
            </h1>
            <p className="mt-5 max-w-lg text-pretty text-base leading-relaxed text-ink/85 sm:text-lg">
              {home.heroSubtitle || "A pet store for dogs, cats and their families, in 3D, right in your browser. Stroll the aisles like a real shop, or use the catalog and be done in seconds."}
            </p>
            <div className="mt-7 grid w-full grid-cols-1 gap-2.5 min-[360px]:grid-cols-2 sm:flex sm:gap-3 sm:w-auto">
              <Link href={featured.length ? "#in-stock" : "/catalog"} className="btn-dark min-h-13 whitespace-nowrap px-3 py-3.5 text-[15px] sm:px-8 sm:text-base">
                Shop pet products
              </Link>
              <EnterStoreButton className="btn-outline min-h-13 whitespace-nowrap px-3 py-3.5 text-[15px] sm:px-8 sm:text-base">
                Enter the 3D store
              </EnterStoreButton>
            </div>
            <p className="mt-5 text-sm font-medium text-ink/80">No download. Works on phones and computers.</p>
          </div>
        </div>
      </section>

      {/* Hook for brands: a shop awning hangs from the hero; visitors put their own name on a shop sign, then start the
          free trial. Availability is live (real bookings), prices are the ones the checkout charges. */}
      <section aria-labelledby="brands-title" className="relative overflow-hidden bg-brand-deep text-white">
        <div aria-hidden className="vsw-awning [--a:#fcfcf9] [--b:var(--color-amber)]" />
        <div className="mx-auto max-w-6xl px-5 pb-16 pt-12 sm:pb-24">
          <div>
            <SignMaker
              open={freeShops > 0}
              cta={freeShops ? "Start my free trial" : "See the shops"}
              intro={
                <>
                  <h2 id="brands-title" className="text-balance font-display text-[2.6rem] leading-[0.98] sm:text-6xl lg:text-[4.1rem]">
                    Put your name on the door. <span className="text-amber">{TRIAL_DAYS} days free.</span>
                  </h2>
                  <p className="mt-5 max-w-lg text-pretty text-lg leading-relaxed text-white/85">Have a brand? Rent a shop in our 3D store and give shoppers a door to walk through, not one more ad to scroll past.</p>
                </>
              }
            >
              <p className="mt-5 max-w-md leading-relaxed text-white/85">
                You pay nothing today. After {TRIAL_DAYS} days it&apos;s <b className="text-white"><MarketPrice amounts={price("monthly", "amount")} /> a month</b> or <b className="text-white"><MarketPrice amounts={price("yearly", "amount")} /> a year</b>, charged to your card until you cancel. Cancel online before that and it costs nothing.
              </p>
              {promoActive(now) && (
                <p className="mt-2 max-w-md text-sm leading-relaxed text-white/70">
                  Introductory price for bookings made by {fmtDay(LAUNCH_PROMO.endsAt)}. Later bookings cost <MarketPrice amounts={price("monthly", "regularAmount")} /> a month.
                </p>
              )}
            </SignMaker>
          </div>

          <div className="mt-16 grid items-center gap-x-14 gap-y-10 rounded-[2rem] bg-white/[0.07] p-6 sm:p-10 lg:grid-cols-[auto_1fr]">
            <ShopCounter shops={shops} />
            <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
              {RENTAL_POINTS.map((t) => (
                <li key={t} className="flex gap-3"><Check aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-amber" strokeWidth={2.5} /><span className="text-white/90">{t}</span></li>
              ))}
            </ul>
          </div>

          <figure className="mt-5">
            <div className="grid gap-4 sm:grid-cols-3 sm:gap-5">
              {[
                { img: shopPink, alt: "Example shop front with pink door lights", pos: "object-[58%_50%]" },
                { img: shopGreen, alt: "Example shop front with green door lights", pos: "object-[64%_50%]" },
                { img: shopGold, alt: "Example shop front with golden door lights", pos: "object-[42%_50%]" },
              ].map((x, i) => (
                <div key={x.alt} className={`relative aspect-[16/11] overflow-hidden rounded-[1.5rem] sm:aspect-square ${i ? "max-sm:hidden" : ""}`}>
                  <Image src={x.img} alt={x.alt} fill sizes="(min-width: 640px) 360px, 92vw" className={`object-cover ${x.pos}`} />
                </div>
              ))}
            </div>
            <figcaption className="mt-3 text-sm text-white/70">Shop fronts as they look in our 3D store. The names are demo brands, not customers.</figcaption>
          </figure>
        </div>
      </section>

      {/* The real 3D store: film + how it works + things to do inside. */}
      <section aria-labelledby="inside-title" className="bg-ink text-white">
        <div className="mx-auto max-w-[88rem] px-5 pb-16 pt-16 sm:pb-24 sm:pt-28 lg:px-10">
          <h2 id="inside-title" className="mx-auto max-w-4xl text-balance text-center font-display text-[2.6rem] leading-[0.98] sm:text-7xl">
            This is the real store, <span className="text-amber">running in a browser.</span>
          </h2>
          <p className="mx-auto mt-5 max-w-2xl text-pretty text-center text-lg leading-relaxed text-white/80">
            No app to install. Walk it at your own pace, and everything you pick up lands in the same cart as the catalog.
          </p>
          <div className="vsw-rise-in relative mt-10 sm:mt-14">
            <div aria-hidden className="absolute inset-x-[10%] -bottom-6 top-1/3 rounded-full bg-amber/35 blur-[90px]" />
            <StoreFilm src="/video/store-walkthrough.mp4" poster={filmPoster} label="Walking through the main hall of the WEGO SHIIIP 3D store, past lit shop fronts" />
          </div>
          <p className="mt-4 text-center text-sm text-white/70">Recorded in our 3D store. The shop names on screen are demo brands.</p>

          <ol className="mx-auto mt-14 grid max-w-6xl gap-x-12 gap-y-9 sm:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-4">
                <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-amber font-display text-2xl font-extrabold text-ink">{i + 1}</span>
                <span className="flex flex-col">
                  <h3 className="font-display text-2xl leading-tight">{s.title}</h3>
                  {/* Phones/tablets get touch instructions instead of keyboard keys. */}
                  <p className="mt-1.5 leading-relaxed text-white/80 pointer-coarse:hidden">{s.body}</p>
                  <p className="mt-1.5 hidden leading-relaxed text-white/80 pointer-coarse:block">{s.touchBody}</p>
                  <span className="mt-auto flex flex-wrap gap-1.5 pt-3.5 pointer-coarse:hidden">
                    {s.keys.map((k) => <kbd key={k} className="min-w-8 rounded-md border border-white/30 border-b-[3px] bg-white/10 px-2 py-1 text-center font-mono text-xs">{k}</kbd>)}
                  </span>
                </span>
              </li>
            ))}
          </ol>

          <div className="mx-auto mt-16 grid max-w-6xl gap-5 sm:mt-20 md:grid-cols-[1.25fr_1fr]">
            {[
              { img: clawMachine, alt: "Red prize claw machine filled with plush toys inside the 3D store", pos: "object-[12%_50%]", title: "Play the claw machine", body: "It really works. Line up the claw, drop it and see what you catch. Free, and just for fun.", card: "bg-[#f2553d] text-ink" },
              { img: luckyWheel, alt: "Lucky wheel with golden lights inside the 3D store", pos: "object-[52%_40%]", title: "Lucky wheel", body: "Already standing in the hall. Spins open soon.", card: "bg-[#5aa2f7] text-ink" },
            ].map((c) => (
              <figure key={c.title} className={`vsw-rise-in flex flex-col overflow-hidden rounded-[2rem] ${c.card}`}>
                <div className="relative h-72 overflow-hidden sm:h-96">
                  <Image src={c.img} alt={c.alt} fill sizes="(min-width: 768px) 620px, 96vw" className={`object-cover ${c.pos}`} />
                </div>
                <figcaption className="p-6 sm:p-8">
                  <span className="block font-display text-3xl leading-tight sm:text-4xl">{c.title}</span>
                  <span className="mt-2 block max-w-md text-[17px] font-medium leading-relaxed">{c.body}</span>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* Products + departments. With fewer than four products they sit beside the departments, so the row never looks empty. */}
      <section id="in-stock" aria-labelledby="in-stock-title" className="scroll-mt-20 bg-cream">
        <div className="mx-auto max-w-6xl px-5 py-16 sm:py-24">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
            <h2 id="in-stock-title" className="text-balance font-display text-[2.6rem] leading-[0.98] sm:text-7xl">{featured.length ? "On the shelves now" : "Shop by department"}</h2>
            <Link href="/catalog" className="btn-dark px-6 py-3">Shop all products</Link>
          </div>
          <OrderingNotice className="mt-8 !bg-amber/30 sm:px-6 sm:py-5 sm:text-base" />

          <div className={few ? "mt-8 grid items-start gap-5 sm:mt-10 lg:grid-cols-[17.5rem_1fr]" : "mt-8 sm:mt-10"}>
            {featured.length > 0 && (
              <ul className={few ? "grid gap-4 min-[480px]:grid-cols-2 lg:grid-cols-1" : "mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4"}>
                {featured.map((p) => (
                  <li key={p.id} className="flex"><div className="flex w-full flex-col [&>article]:flex-1"><ProductCard product={p} categoryName={categories.find((c) => c.id === p.categoryId)?.name} /></div></li>
                ))}
              </ul>
            )}
            <ul aria-label="Departments" className={`grid grid-cols-2 gap-3 ${few ? "md:grid-cols-3" : "md:grid-cols-4"} sm:gap-4`}>
              {departments.map((d, i) => {
                const Icon = CATEGORY_ICONS[d.slug] ?? PawPrint;
                const cls = `relative flex h-full min-h-44 flex-col justify-end overflow-hidden rounded-[1.5rem] p-5 text-ink ${TILE_COLORS[i % TILE_COLORS.length]}`;
                const inner = (
                  <>
                    <Icon aria-hidden className="absolute -right-4 -top-4 h-32 w-32 opacity-25 transition duration-500 group-hover:-rotate-6 group-hover:scale-110" strokeWidth={1.4} />
                    <span className="relative block font-display text-2xl leading-tight">{d.name}</span>
                    <span className="relative mt-1 block text-sm font-semibold">{d.count ? `${d.count} product${d.count === 1 ? "" : "s"}` : "Opening soon"}</span>
                  </>
                );
                return (
                  <li key={d.slug} className="group">
                    {d.count ? <Link href={categoryPath(d.slug)} className={`${cls} ring-4 ring-ink transition hover:-translate-y-1`}>{inner}</Link> : <div className={cls}>{inner}</div>}
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Only facts the shop's code guarantees. */}
          <ul aria-label="Why shop with us" className="mt-14 grid grid-cols-2 gap-x-6 gap-y-8 border-t border-line pt-10 text-sm lg:grid-cols-4">
            {TRUST.map((t) => (
              <li key={t.title} className="flex flex-col gap-3">
                <t.icon aria-hidden className="h-7 w-7 text-brand" strokeWidth={1.75} />
                <span><b className="block text-base font-semibold">{t.title}</b><span className="mt-0.5 block leading-snug text-ink-soft">{t.body}</span></span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="faq-title" className="bg-white">
        <div className="mx-auto grid max-w-6xl gap-8 px-5 py-16 sm:py-24 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
          <div>
            <h2 id="faq-title" className="text-balance font-display text-4xl leading-[1.02] sm:text-5xl">Good questions, short answers</h2>
            <p className="mt-4 text-ink-soft">Something else? <Link href="/contact" className="font-semibold text-ink underline underline-offset-4">Ask us</Link>.</p>
          </div>
          <div className="divide-y divide-line border-y border-line">
            {FAQ.map((f) => (
              <details key={f.q} className="group">
                <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 text-lg font-semibold [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span aria-hidden className="text-2xl leading-none text-brand-light transition group-open:rotate-45">+</span>
                </summary>
                <p className="max-w-xl pb-6 leading-relaxed text-ink-soft">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section aria-labelledby="doors-title" className="bg-amber">
        <div aria-hidden className="vsw-awning [--a:#c2281d] [--b:#fcfcf9]" />
        <div className="mx-auto grid max-w-6xl items-center gap-8 px-5 py-14 sm:py-20 lg:grid-cols-[1fr_26rem]">
          <div>
            <h2 id="doors-title" className="text-balance font-display text-[2.6rem] leading-[0.98] sm:text-7xl">The doors are open. Come in.</h2>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/store" className="btn-dark min-h-13 px-8 py-3.5 text-base">Enter the store</Link>
              <Link href="/catalog" className="btn-outline min-h-13 px-8 py-3.5 text-base">Browse the catalog</Link>
            </div>
          </div>
          <Image src={stepInsideSign} alt="" sizes="(min-width: 1024px) 416px, 80vw" className="mx-auto h-auto w-full max-w-xs sm:max-w-sm lg:max-w-none" />
        </div>
      </section>
    </>
  );
}
