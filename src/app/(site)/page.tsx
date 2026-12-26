import { BrandText } from "@/components/Brand";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "@/components/SmartLink";
import park from "@/assets/home/mall/park.webp";
import wardrobe from "@/assets/club/wardrobe.webp";
import claw from "@/assets/home/mall/claw.webp";
import duck from "@/assets/home/mall/duck.webp";
import { cash } from "@/features/club/format";
import { BrandShop } from "@/features/home/BrandShop";
import { MallWalk } from "@/features/home/MallWalk";
import { PracticeWheel } from "@/features/home/PracticeWheel";
import { EnterStoreButton } from "@/features/home/StorePortal";
import { OrderingNotice } from "@/features/checkout/OrderingNotice";
import { MarketPrice } from "@/features/rentals/MarketPrice";
import { fmtDay } from "@/features/rentals/format";
import { shopsFreeText } from "@/features/rentals/free-text";
import { multiplayerEnabled } from "@/features/store3d/multiplayer/rooms";
import { DEFAULT_PROGRAM, type ClubProgram } from "@/lib/club/program";
import { loadProgram } from "@/lib/club/service";
import { getSql, isDbConfigured } from "@/lib/db/client";
import { logError } from "@/lib/log";
import { loadPublicShops } from "@/lib/rentals/public";
import { TRIAL_DAYS } from "@/lib/rentals/trial";
import { LAUNCH_PROMO, promoActive, quotePlan, type RentalPlanId } from "@/lib/rentals/pricing";
import { getStorefrontSettings } from "@/lib/storefront/settings";
import { PET_CATEGORIES } from "@/lib/catalog/pet-categories";
import { getCatalog } from "@/lib/catalog/source";
import { getChampions } from "@/lib/club/looks";
import { findPiece, pointsFor } from "@/lib/club/wardrobe";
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
export const revalidate = 3600;

/** Facts the code guarantees (no review counts, sales numbers or delivery promises). */
const TRUST = [
  { title: "Secure payment", body: "Card details go straight to Stripe, never to us." },
  { title: "Guest checkout", body: "No account needed to order." },
  { title: "14 days to change your mind", body: "EU orders can be withdrawn online, from the order page." },
  { title: "Clear prices", body: "EU prices include VAT. Shipping is shown before you pay." },
];

const RENTAL_POINTS = [
  { title: "Your sign", body: "Brand name and logo in lights above the door." },
  { title: "Your colours", body: "Front, door lights and screens, changed whenever you like." },
  { title: "Your products", body: "On the shelves, each one linked to your own site." },
  { title: "Our work", body: "We set it up with you. Nothing to install." },
];

async function clubProgram(): Promise<ClubProgram> {
  if (!isDbConfigured()) return DEFAULT_PROGRAM;
  try {
    return await loadProgram(getSql());
  } catch (e) {
    logError("home page: club programme not loaded", e);
    return DEFAULT_PROGRAM;
  }
}

const FAQ = [
  { q: "Do I need to download anything?", a: "No. The 3D store opens in the web browser you already have, on a computer or a phone." },
  { q: "What if my device can't run the 3D store?", a: "Use the catalog. It has the same products at the same prices, and it shares the same cart." },
  { q: "Where do you deliver?", a: "To the European Union, with prices in euros, and to the United States, with prices in US dollars. The delivery options and costs for your address are shown before you pay." },
  { q: "Can I change my mind after ordering?", a: "Yes. If you are a consumer in the EU you have 14 days from delivery to withdraw, and you can do it online from your order page." },
  { q: "How does the free shop trial work?", a: "Choose a free shop and a monthly or yearly plan. We check your card without charging it, and your shop is yours for 7 days. If you keep it, your card is charged when the trial ends. If not, cancel online before then and you pay nothing." },
  { q: "Who can rent a shop?", a: "Businesses and sellers with their own brand. We check every brand before it appears in the store." },
];

export default async function HomePage() {
  const [{ home, supporters, saver }, { categories, products }, shops, club, champions] = await Promise.all([getStorefrontSettings(), getCatalog(), loadPublicShops(), clubProgram(), getChampions()]);
  const freeShops = shops.filter((s) => s.state === "available").length;
  const site = siteUrl();
  const now = new Date();
  // Real products only on the homepage grid (never mock data presented as stock); in development the sample
  // catalog is shown, labelled by the product cards / catalog banner.
  const featured = (products.some(isIndexable) ? products.filter(isIndexable) : products).filter((p) => p.variants.some((v) => v.stockQuantity > 0)).slice(0, 6);
  const few = featured.length > 0 && featured.length < 3;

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

      <MallWalk
        title={home.heroTitle || "The pet store that opens into a mall."}
        text={home.heroSubtitle || "Food, toys and beds for dogs and cats, on shelves you can walk along. Behind them, two glass-roofed avenues of shops. All in your browser, nothing to download."}
        shopHref={featured.length ? "#in-stock" : "/catalog"}
        freeText={shopsFreeText(freeShops, shops.length)}
        company={multiplayerEnabled()}
        shops={shops.map((s) => ({ id: s.id, label: s.label.replace("SHOP", "Shop"), where: s.where, size: `${s.widthM} by ${s.depthM} metres`, brand: s.state === "rented" ? s.brand : null, free: s.state === "available" }))}
        catalog={{ categories, products, supporters, shops, champions, saver }}
      />

      {/* Brands: type a name, see it on a real shop of the mall. Prices are the ones the checkout charges. */}
      <section id="brands" aria-labelledby="brands-title" className="relative scroll-mt-16 overflow-hidden bg-brand-deep text-white">
        <div aria-hidden className="vsw-awning [--a:#fcfcf9] [--b:var(--color-amber)]" />
        <div className="mx-auto max-w-[88rem] px-5 pb-16 pt-10 sm:px-8 sm:pb-24 lg:px-12 lg:pt-14">
          <BrandShop
            cta={freeShops ? "Start my free trial" : "See the shops"}
            intro={
              <>
                <h2 id="brands-title" className="font-display text-[clamp(2.7rem,5vw,5.25rem)] font-extrabold leading-[0.9] tracking-[-0.045em]">
                  <span className="block">Put your name on the door.</span> <span className="block text-amber">{TRIAL_DAYS} days free.</span>
                </h2>
                <p className="mt-5 max-w-md text-pretty text-lg leading-relaxed text-white/85">An ad gets scrolled past. A shop gets walked into. Rent one of the {shops.length} in our mall and give people a door.</p>
              </>
            }
          >
            <dl className="mt-8 grid grid-cols-3 divide-x divide-white/25 border-y border-white/25 py-4">
              <div className="pr-3"><dt className="text-sm text-white/75">Today</dt><dd className="font-display text-3xl sm:text-4xl"><MarketPrice amounts={{ EUR: 0, USD: 0 }} /></dd></div>
              <div className="px-3 sm:px-4"><dt className="text-sm text-white/75">After {TRIAL_DAYS} days</dt><dd className="font-display text-3xl sm:text-4xl"><MarketPrice amounts={price("monthly", "amount")} /><span className="block font-sans text-sm font-medium tracking-normal">a month</span></dd></div>
              <div className="pl-3 sm:pl-4"><dt className="text-sm text-white/75">Or</dt><dd className="font-display text-3xl sm:text-4xl"><MarketPrice amounts={price("yearly", "amount")} /><span className="block font-sans text-sm font-medium tracking-normal">a year</span></dd></div>
            </dl>
            <p className="mt-4 max-w-lg text-sm leading-relaxed text-white/80">
              Your card is checked today and charged when the {TRIAL_DAYS} days end, then every month or year until you cancel. Cancel online before that and you pay nothing.
              {promoActive(now) && <> Introductory price for bookings made by {fmtDay(LAUNCH_PROMO.endsAt)}; later bookings cost <MarketPrice amounts={price("monthly", "regularAmount")} /> a month.</>}
            </p>
          </BrandShop>

          <ul className="mt-14 grid gap-x-8 gap-y-6 border-t-[3px] border-amber pt-6 sm:grid-cols-2 lg:mt-16 lg:grid-cols-4">
            {RENTAL_POINTS.map((t) => (
              <li key={t.title}><b className="font-display text-2xl leading-tight">{t.title}</b><p className="mt-1 leading-relaxed text-white/80"><BrandText>{t.body}</BrandText></p></li>
            ))}
          </ul>
        </div>
      </section>

      {/* Products beside the department board, like the board at the entrance of a real store. */}
      <section id="in-stock" aria-labelledby="in-stock-title" className="scroll-mt-20 bg-cream">
        <div className="mx-auto max-w-[88rem] px-5 py-16 sm:px-8 sm:py-24 lg:px-12">
          <div className={`grid gap-x-12 gap-y-16 ${few ? "lg:grid-cols-[1fr_1fr]" : "lg:grid-cols-[1fr_25rem]"}`}>
            {featured.length > 0 && (
              <div>
                <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
                  <h2 id="in-stock-title" className="font-display text-[clamp(2.7rem,5vw,5.25rem)] font-extrabold leading-[0.9] tracking-[-0.045em]">On the shelves now</h2>
                  <Link href="/catalog" className="pb-1 text-lg font-bold underline decoration-amber decoration-[3px] underline-offset-[6px] hover:decoration-ink">See everything</Link>
                </div>
                <OrderingNotice className="mt-6 !bg-amber/30 sm:px-6 sm:py-5 sm:text-base" />
                <ul className={`mt-8 grid grid-cols-2 gap-3 sm:gap-4 ${few ? "" : "md:grid-cols-3"}`}>
                  {featured.map((p) => (
                    <li key={p.id} className="flex"><div className="flex w-full flex-col [&>article]:flex-1"><ProductCard product={p} categoryName={categories.find((c) => c.id === p.categoryId)?.name} /></div></li>
                  ))}
                </ul>
              </div>
            )}

            <div className={`relative self-start ${featured.length ? "" : "lg:col-span-2"}`}>
              <Image src={duck} alt="" sizes="150px" className="absolute -top-[4.9rem] right-8 w-24 sm:-top-[6.4rem] sm:w-32" />
              <div className="relative rounded-xl border-4 border-[#d8a850] bg-brand px-5 pb-3 pt-6 text-white shadow-lift sm:px-7">
                {featured.length ? <h3 className="font-display text-3xl">Departments</h3> : <h2 id="in-stock-title" className="font-display text-4xl sm:text-5xl">Departments</h2>}
                <ol className="mt-4 divide-y divide-white/20">
                  {departments.map((d, i) => {
                    const row = (
                      <>
                        <span aria-hidden className={`w-9 shrink-0 font-display text-xl font-extrabold ${d.count ? "text-amber" : "text-white/50"}`}>{i + 1}</span>
                        <span className={`flex-1 text-lg font-bold ${d.count ? "" : "text-white/75"}`}>{d.name}</span>
                        <span className={`text-sm ${d.count ? "font-semibold text-amber" : "text-white/70"}`}>{d.count ? `${d.count} product${d.count === 1 ? "" : "s"}` : "Opening soon"}</span>
                      </>
                    );
                    const cls = "-mx-2 flex min-h-13 items-center rounded-md px-2 py-2";
                    return <li key={d.slug}>{d.count ? <Link href={categoryPath(d.slug)} className={`${cls} transition hover:bg-white/15`}>{row}</Link> : <div className={cls}>{row}</div>}</li>;
                  })}
                </ol>
              </div>
            </div>
          </div>

          {/* Only facts the shop's code guarantees. */}
          <ul aria-label="Why shop with us" className="mt-16 grid gap-x-8 gap-y-6 border-t-[3px] border-ink pt-6 min-[480px]:grid-cols-2 lg:grid-cols-4">
            {TRUST.map((t) => (
              <li key={t.title}><b className="font-display text-2xl leading-tight">{t.title}</b><p className="mt-1 leading-relaxed text-ink-soft">{t.body}</p></li>
            ))}
          </ul>
        </div>
      </section>

      {/* Rewards club: numbers are the programme's own (Admin → Rewards club). */}
      {club.enabled && (
        <section aria-labelledby="club-title" className="prize-booth relative overflow-hidden text-white">
          <div className="mx-auto grid max-w-[88rem] items-center gap-x-14 gap-y-10 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-[1.05fr_1fr] lg:px-12">
            <div className="relative mx-auto w-full max-w-xl lg:-ml-10 lg:max-w-none">
              <PracticeWheel max={club.spinMax} />
            </div>
            <div>
              <h2 id="club-title" className="font-display text-[clamp(2.7rem,5vw,5.25rem)] font-extrabold leading-[0.9] tracking-[-0.045em]">Spin the wheel. Keep the points.</h2>
              <p className="mt-5 max-w-lg text-pretty text-lg leading-relaxed text-white/90">
                The rewards club is free. You start with {club.welcomePoints} points, get {club.pointsPerUnit} for every euro or dollar you spend, and one spin of the real wheel a day. Then trade them in:
              </p>
              <ul className="mt-7 grid gap-3">
                {club.rewards.map((r) => (
                  <li key={r.id} className="prize-ticket flex items-stretch bg-[#fff6dd] text-ink">
                    <span className="flex w-32 shrink-0 flex-col justify-center border-r-2 border-dashed border-ink/30 py-3.5 pl-7 sm:w-40"><b className="font-display text-3xl leading-none sm:text-4xl">{r.points.toLocaleString("en")}</b><span className="text-sm font-semibold">points</span></span>
                    <span className="flex flex-1 flex-col justify-center py-3.5 pl-5 pr-7"><b className="font-display text-2xl leading-tight sm:text-3xl">{cash(r.amount, "EUR")} off</b><span className="text-sm font-medium">an order from {cash(r.minOrder, "EUR")}</span></span>
                  </li>
                ))}
              </ul>
              <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
                <Link href="/club" className="btn-yellow min-h-14 px-7 text-lg">Join the club</Link>
                <Link href="/store?at=wheel" className="font-bold underline decoration-amber decoration-[3px] underline-offset-[6px]">Find the wheel in 3D</Link>
              </div>
            </div>
            <div className="border-t-2 border-dashed border-white/30 pt-10 lg:col-span-2 lg:grid lg:grid-cols-[1fr_1.9fr] lg:items-end lg:gap-10">
              <div className="lg:pb-10">
                <h3 className="text-balance font-display text-[clamp(2rem,3.4vw,3.4rem)] font-extrabold leading-[0.94] tracking-[-0.035em]">Hoodie on day one. Crown at {pointsFor(findPiece("hat", "crown")!, club).toLocaleString("en")} points.</h3>
                <p className="mt-4 max-w-md text-pretty text-lg leading-relaxed text-white/90">Your points dress your character in the 3D store, too. The three best members can stand at the entrance for everyone to see.</p>
                <Link href="/store?wardrobe=1" className="mt-6 inline-block text-lg font-bold underline decoration-amber decoration-[3px] underline-offset-[6px]">Try the costumes on</Link>
              </div>
              <Image src={wardrobe} alt="Five characters from the 3D store: in a hoodie, as an explorer, as a rock star, in a royal gown with a crown, and in gold with wings" sizes="(min-width: 1024px) 62vw, 100vw" className="mt-8 h-auto w-full lg:mt-0" />
            </div>
          </div>
        </section>
      )}

      <section aria-labelledby="faq-title" className="relative bg-white">
        <div className="mx-auto grid max-w-[88rem] gap-x-16 gap-y-8 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-[1fr_1.5fr] lg:px-12">
          <div className="relative">
            <h2 id="faq-title" className="text-balance font-display text-[clamp(2.4rem,4vw,4.25rem)] font-extrabold leading-[0.92] tracking-[-0.045em]">Before you walk in</h2>
            <p className="mt-4 max-w-sm text-ink-soft">Not in the list? <Link href="/contact" className="font-semibold text-ink underline underline-offset-4">Write to us</Link>.</p>
            <Image src={claw} alt="" sizes="300px" className="mt-8 hidden w-60 lg:block" />
          </div>
          <div className="divide-y divide-line self-start border-y border-line">
            {FAQ.map((f) => (
              <details key={f.q} className="group">
                <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 text-lg font-bold sm:text-xl [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span aria-hidden className="text-3xl font-light leading-none transition group-open:rotate-45">+</span>
                </summary>
                <p className="max-w-xl pb-6 leading-relaxed text-ink-soft">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section aria-labelledby="doors-title" className="relative isolate flex min-h-[38rem] items-end overflow-hidden bg-brand text-white sm:min-h-[46rem]">
        <Image src={park} alt="The pet park at the end of the mall: a lawn with an agility course, trees and a glass roof" fill sizes="100vw" className="-z-10 object-cover object-[50%_60%]" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-linear-to-t from-[#06140d] via-[#06140d]/70 via-35% to-transparent to-75%" />
        <div className="mx-auto w-full max-w-[88rem] px-5 pb-12 sm:px-8 sm:pb-16 lg:px-12">
          <h2 id="doors-title" className="max-w-[12ch] text-balance font-display text-[clamp(3rem,8vw,8.5rem)] font-extrabold leading-[0.86] tracking-[-0.045em]">The doors are open.</h2>
          <div className="mt-7 flex flex-wrap items-center gap-x-8 gap-y-5">
            <div className="flex flex-wrap gap-3">
              <EnterStoreButton className="btn-yellow min-h-14 px-7 text-lg">Enter the store</EnterStoreButton>
              <Link href="/catalog" className="inline-flex min-h-14 items-center rounded-full px-7 text-lg font-semibold ring-2 ring-white transition hover:bg-white hover:text-ink">Browse the catalog</Link>
            </div>
            <p className="max-w-sm font-medium text-white/90 pointer-coarse:hidden"><Key>W</Key><Key>A</Key><Key>S</Key><Key>D</Key> to walk, mouse to look, <Key>E</Key> to pick things up, <Key>N</Key> for the map.</p>
            <p className="hidden max-w-sm font-medium text-white/90 pointer-coarse:block">Turn your phone sideways: joystick to walk, swipe to look, tap the hand to pick things up.</p>
          </div>
        </div>
      </section>
    </>
  );
}

function Key({ children }: { children: string }) {
  return <kbd className="mr-1 inline-block min-w-7 rounded border border-white/50 border-b-[3px] px-1.5 text-center font-mono text-sm">{children}</kbd>;
}
