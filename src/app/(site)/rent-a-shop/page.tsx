import { checkoutAllowed } from "@/lib/tenants/checkout/setup";
import { connectProvider } from "@/lib/payments/connect";
import { getSql, isDbConfigured } from "@/lib/db/client";
import { BRAND_NAMES } from "@/lib/brands";
import { BrandLogo, BrandText } from "@/components/Brand";
import type { Metadata } from "next";
import Image from "next/image";
import avenue from "@/assets/home/mall/avenue.webp";
import Link from "@/components/SmartLink";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { RentShop } from "@/features/rentals/RentShop";
import { fmtDay, fmtPrice } from "@/features/rentals/format";
import { percentText, ratesAt, type Rates } from "@/lib/tenants/checkout/fees";
import { loadFees } from "@/lib/tenants/checkout/wallet";
import { shopsFreeText } from "@/features/rentals/free-text";
import { checkoutProvider, checkoutUnavailableReason } from "@/lib/checkout/service";
import { RENEWAL_GRACE_DAYS, TRIAL_DAYS, trialEnd } from "@/lib/rentals/trial";
import { LAUNCH_PROMO, promoActive, quoteAll } from "@/lib/rentals/pricing";
import { MarketPrice } from "@/features/rentals/MarketPrice";
import { MALL_ROOM } from "@/features/store3d/env/mall";
import { loadPublicShops } from "@/lib/rentals/public";
import { countryOptions } from "@/lib/storefront/supporters";

export const dynamic = "force-dynamic"; // ?shop= and ?cancelled=; the shops themselves come from the shared cache
export const metadata: Metadata = {
  title: "Rent a shop in the 3D mall",
  description: "Open your brand's own shop inside the WEGO SHIIIP 3D mall: 40 shops on two avenues, one step from the entrance hall. Try it free for 7 days, then pay monthly or yearly. Cancel online.",
  alternates: { canonical: "/rent-a-shop" },
};

const STEPS = [
  { title: "Choose a shop and a plan", body: "Pick a free unit and a plan. You see what you pay today and later before you start." },
  { title: "Start your free trial", body: "Stripe checks your card without charging it. Your 7 free days start right away." },
  { title: "Fill your shelves", body: "Sign in to your shop dashboard with the email you booked with. Import your products from Shopify or a file, or add them by hand." },
  { title: "Open your doors", body: "Add your logo and colours, then open your shop with one click. We check your brand name before it goes on the sign." },
];

const FEATURES = [
  { title: "A real shop unit", body: `A glass-fronted room with lighting, shelves and a counter: ${MALL_ROOM.width} × ${MALL_ROOM.depth} m, right on one of the mall's two avenues.` },
  { title: "Your brand on the sign", body: "Your brand name on the illuminated sign above the door, seen by every shopper who walks past." },
  { title: "EU + US shoppers", body: "The 3D store runs in the browser on computers and phones, for shoppers in Europe and the United States." },
  { title: "Your products, imported", body: "Bring them in from your Shopify store or a product file, with photos, prices and Buy links. Up to 48 on your shelves." },
  { title: "Ready for dropshipping", body: "Keep each product's supplier link and cost in your dashboard and see your profit per sale. Shoppers never see it." },
  { title: "Your store, your payments", body: "Your Buy buttons open your own store or payment page, and shoppers pay you there." },
  { title: "Help if you want it", body: "No time to set it up? Send us your logo and products, and our team dresses your shop. Nothing to install." },
];

/** What each company is used for in a rented shop. Only what works today. */
const TOOLS = [
  ["shopify", "Import and checkout"],
  ["stripe", "Payment links"],
  ["paypal", "Payment links"],
  ["square", "Payment links"],
  ["etsy", "Your listings"],
  ["gumroad", "Your checkout"],
  ["lemonsqueezy", "Your checkout"],
  ["kofi", "Your Ko-fi shop"],
  ["aliexpress", "Supplier links"],
] as const;

/** Shown only while renters can really use it (live payments and the super admin's switch). */
const checkoutFeature = (r: Rates) => ({ title: "Checkout built in", body: `Connect your Stripe account and shoppers buy without leaving the mall. Orders reach your dashboard with the address and your supplier link. Per sale we keep ${percentText(r.percentBps)} commission, plus ${percentText(r.processingBps)} and ${fmtPrice(r.processingFixed.EUR, "EUR")} for card costs. You withdraw the rest to your bank account.` });

const TERMS = [
  `Free trial (monthly and yearly plans): ${TRIAL_DAYS} days, once per business. It starts when your card check is accepted. If you don't cancel before the trial ends, we charge the plan price shown when you booked, and charge it again every month or year until you cancel.`,
  "Card check: before a trial starts, your bank sets aside 50 (monthly plan) or 250 (yearly plan), in euros or US dollars. We never collect this money and release it right away; your bank may take a few days to show it. If your card can't cover that amount, the trial doesn't start.",
  "Cancel online on your rental page at any time. Cancel during the trial and you pay nothing; cancel later and no further payment is taken. Your shop stays open until the end of the trial or the period you paid for.",
  `If an automatic payment fails we email you and try again. A shop that is still unpaid ${RENEWAL_GRACE_DAYS} days after the due date closes.`,
  "The price of an automatic plan stays the same until you cancel. If we ever need to change it, we tell you at least 30 days before, so you can cancel first.",
  "Without a trial (“Pay now”, and the 3-month plan) you pay once for the whole term and nothing renews automatically. Extend from your rental page before it ends; the new term starts the day after, so you never lose days.",
  "Your brand name and content must be your own and lawful. We check every brand before it is shown and may decline one; if we decline your brand before your shop opens, you get a full refund.",
  "We may move your shop to an equal or bigger unit if the store layout changes; we'll tell you first.",
  "Bookings are for businesses and sellers. Need to cancel? Contact us and we'll work it out fairly; refunds for unused time are at our discretion unless the law gives you more.",
];

const FAQ = [
  { q: "Can I sell my products from my shop?", a: "Yes. Put up to 48 products on your shelves from your shop dashboard. Each one has a Buy button that opens your own store or payment page, where the shopper pays you directly. You handle delivery, returns and support." },
  { q: "Can I do dropshipping with my shop?", a: "Yes. Import your products, and save each one's supplier link and cost to see your profit. When a shopper buys on your store, your dropshipping app sends the order to your supplier as usual, or you place it yourself with the saved link. We don't place supplier orders for you." },
  { q: "Do I need a Shopify store?", a: "No. You can also import a product file from another shop, or add products by hand with a payment link from Stripe, PayPal or another provider." },
  { q: "When does my shop appear in the 3D store?", a: "Your shop is reserved the moment you pay. Your brand name usually appears on the sign within 2 business days, after a quick check." },
  { q: "Is the free trial really free?", a: "Yes. You pay nothing for 7 days. We ask for a card so your shop can stay open after the trial, and we email you before the first charge. Cancel before the trial ends and you pay nothing." },
  { q: "Why does my bank show 50 or 250 on hold?", a: "It's a temporary card check, not a payment: 50 for the monthly plan, 250 for the yearly plan. We release it as soon as your trial starts. Some banks take a few days to remove it from your statement." },
  { q: "What happens when my rental ends?", a: "Plans that started with a trial renew until you cancel. One-time rentals end on their date: we email you before, and if you don't extend, the shop becomes free for other brands." },
  { q: "Do I get an invoice?", a: "Yes. Add your company name and VAT number when you book and we'll send an invoice with them." },
  { q: "Which currency do I pay in?", a: "Euros or US dollars: switch the region at the top of the page. The price is the same number in both." },
];

export default async function RentAShopPage({ searchParams }: { searchParams: Promise<{ shop?: string; cancelled?: string }> }) {
  const { shop, cancelled } = await searchParams;
  const shops = await loadPublicShops();
  const now = new Date();
  const { provider: renters } = connectProvider();
  const checkout = !!renters && !renters.isTest && isDbConfigured() && (await checkoutAllowed(getSql()).catch(() => false));
  const fees = checkout ? await loadFees(getSql()) : null;
  const features = fees ? [...FEATURES.slice(0, 5), checkoutFeature(ratesAt(fees)), ...FEATURES.slice(5)].filter((f) => !fees.onlyCheckout || f.title !== "Your store, your payments") : FEATURES;
  const quotes = { USD: quoteAll("USD", now), EUR: quoteAll("EUR", now) };
  const promo = promoActive(now);
  const provider = checkoutProvider();
  const trials = !provider || !!provider.trials;

  return (
    <div className="w-full">
      <section className="relative overflow-hidden bg-brand-deep text-white">
        <div className="relative mx-auto max-w-6xl px-5 pb-20 pt-10 sm:pb-28">
          <Breadcrumbs items={[{ name: "Home", path: "/" }, { name: "Rent a shop", path: "/rent-a-shop" }]} className="mb-10 text-white/70 [&_*]:!text-white/75" />
          <div className="grid items-center gap-x-14 gap-y-12 lg:grid-cols-[1.05fr_1fr]">
          <div>
          <h1 className="max-w-4xl text-balance font-display font-extrabold leading-[0.92] tracking-[-0.045em] text-[clamp(2.7rem,5.6vw,5.25rem)]">
            {trials ? <>Open your own shop in 3D. <span className="block text-amber">{TRIAL_DAYS} days free.</span></> : <>Open your own shop inside the <span className="text-amber">3D store</span></>}
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/80">
            Rent one of 40 glass-fronted shops inside WEGO SHIIIP, the 3D mall people walk through in their browser. Your brand on the sign, your products on the shelves.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-4">
            <a href={trials ? "#book" : "#plans"} className="btn-yellow px-7 py-4 text-base">
              {trials ? "Start my free trial" : "See the plans"}
            </a>
            <Link href="/store" className="rounded-full px-6 py-4 text-base font-semibold text-white ring-1 ring-white/40 transition hover:bg-white hover:text-ink">
              Walk past the shops in 3D →
            </Link>
          </div>
          <p className="mt-5 max-w-xl text-sm leading-relaxed text-white/80">
            {trials && "Nothing to pay today. "}{trials ? "After that from " : "From "}<MarketPrice amounts={{ EUR: quotes.EUR[0]!.amount, USD: quotes.USD[0]!.amount }} /> a month{promo && <> (introductory price for bookings made by {fmtDay(LAUNCH_PROMO.endsAt)})</>}.{trials && " Cancel online."}
          </p>
          <p className="mt-5 text-sm font-semibold text-white">{shopsFreeText(shops.filter((s) => s.state === "available").length, shops.length)}. <a href="#book" className="underline underline-offset-4">See the floor plan</a></p>
          </div>
          <figure>
            <div className="relative aspect-[5/4] overflow-hidden rounded-xl border-4 border-[#d8a850]">
              <Image src={avenue} alt="Golden Avenue in the 3D mall: glass-fronted shops with lit signs on both sides, trees and a glass roof" fill priority sizes="(min-width: 1024px) 540px, 92vw" className="object-cover" />
            </div>
            <figcaption className="mt-3 text-sm text-white/70">Golden Avenue, 20 of the 40 shops. A picture from the store itself.</figcaption>
          </figure>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-5 py-20">
        {cancelled && (
          <p role="status" className="mb-10 rounded-2xl bg-amber/20 px-5 py-4 text-sm">
            Payment cancelled. You have not been charged, and the shop is released after 30 minutes if you don&apos;t book it again.
          </p>
        )}
        <RentShop shops={shops} quotes={quotes} initialShop={shop ?? null} paymentsReady={!checkoutUnavailableReason()} countries={countryOptions()} trialEndsAt={trials ? trialEnd(now).toISOString() : null} />

        <section aria-labelledby="get-title" className="mt-28 grid gap-x-16 gap-y-8 lg:grid-cols-[1fr_1.5fr]">
          <h2 id="get-title" className="max-w-[10ch] font-display font-extrabold leading-[0.92] tracking-[-0.045em] text-[clamp(2.4rem,4vw,4.25rem)]">A shop people walk past. And into.</h2>
          <dl className="divide-y divide-line border-y border-line">
            {features.map((f) => (
              <div key={f.title} className="grid gap-x-8 gap-y-1 py-5 sm:grid-cols-[13rem_1fr]">
                <dt className="font-display text-2xl leading-tight">{f.title}</dt>
                <dd className="leading-relaxed text-ink-soft"><BrandText>{f.body}</BrandText></dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="tools-title" className="mt-28 grid gap-x-16 gap-y-8 lg:grid-cols-[1fr_1.5fr]">
          <h2 id="tools-title" className="max-w-[12ch] font-display font-extrabold leading-[0.92] tracking-[-0.045em] text-[clamp(2.4rem,4vw,4.25rem)]">Keep the tools you sell with.</h2>
          <div>
            <p className="max-w-xl text-lg leading-relaxed text-ink-soft">Your Buy buttons open the checkout you already have, and your products come over from your store.</p>
            <ul className="mt-7 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
              {TOOLS.map(([id, use]) => (
                <li key={id} className="flex items-center gap-3">
                  <BrandLogo id={id} size={48} />
                  <span className="leading-tight"><b className="block">{BRAND_NAMES[id]}</b><span className="text-sm text-ink-soft">{use}</span></span>
                </li>
              ))}
            </ul>
            <p className="mt-7 text-xs text-ink-soft">Names and logos belong to their owners. WEGO SHIIIP is not affiliated with these companies.</p>
          </div>
        </section>

        <section aria-labelledby="how-title" className="mt-28">
          <h2 id="how-title" className="font-display font-extrabold leading-[0.92] tracking-[-0.045em] text-[clamp(2.4rem,4vw,4.25rem)]">From booking to open shop</h2>
          <ol className="mt-10 grid gap-x-8 gap-y-8 border-t-[3px] border-ink pt-5 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <span aria-hidden className="block font-display text-6xl font-extrabold leading-none text-amber-deep">{i + 1}</span>
                <h3 className="mt-3 font-display text-2xl leading-tight">{s.title}</h3>
                <p className="mt-1.5 leading-relaxed text-ink-soft"><BrandText>{s.body}</BrandText></p>
              </li>
            ))}
          </ol>
        </section>

        <div className="mt-28 grid gap-12 lg:grid-cols-2">
          <section id="terms" className="scroll-mt-28">
            <h2 className="font-display text-4xl">Shop rental terms</h2>
            <ul className="mt-6 space-y-3 text-sm leading-relaxed text-ink-soft">
              {TERMS.map((t) => (
                <li key={t} className="flex gap-3"><span aria-hidden className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber" />{t}</li>
              ))}
              {promo && (
                <li className="flex gap-3">
                  <span aria-hidden className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber" />
                  Introductory prices apply to bookings made by {fmtDay(LAUNCH_PROMO.endsAt)}. Bookings made after that date are charged the standard price shown under each plan. You keep the price you paid for the whole term you booked.
                </li>
              )}
            </ul>
          </section>
          <section>
            <h2 className="font-display text-4xl">Frequently asked</h2>
            <div className="mt-6 divide-y divide-line border-y border-line">
              {FAQ.map((f) => (
                <details key={f.q} className="group py-4">
                  <summary className="cursor-pointer list-none font-semibold marker:hidden">
                    <span className="flex items-center justify-between gap-4">{f.q}<span aria-hidden className="text-xl text-brand transition group-open:rotate-45">+</span></span>
                  </summary>
                  <p className="mt-2 text-sm leading-relaxed text-ink-soft"><BrandText>{f.a}</BrandText></p>
                </details>
              ))}
            </div>
            <p className="mt-5 text-sm text-ink-soft">
              Something else? <Link href="/contact" className="font-semibold underline">Contact us</Link>.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
