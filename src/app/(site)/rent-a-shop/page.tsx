import { ArrowLeft, CircleHelp } from "lucide-react";
import { BrandText } from "@/components/Brand";
import type { Metadata } from "next";
import Link from "@/components/SmartLink";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { RentShop } from "@/features/rentals/RentShop";
import { fmtDay } from "@/features/rentals/format";
import { shopsFreeText } from "@/features/rentals/free-text";
import { checkoutProvider, checkoutUnavailableReason } from "@/lib/checkout/service";
import { RENEWAL_GRACE_DAYS, TRIAL_DAYS, trialEnd } from "@/lib/rentals/trial";
import { LAUNCH_PROMO, promoActive, quoteAll } from "@/lib/rentals/pricing";
import { loadPublicShops } from "@/lib/rentals/public";
import { countryOptions } from "@/lib/storefront/supporters";

export const dynamic = "force-dynamic"; // ?shop= and ?cancelled=; the shops themselves come from the shared cache
export const metadata: Metadata = {
  title: "Book your shop in the 3D mall",
  description: "Choose a plan and one of 40 shops in the WEGO SHIIIP 3D mall. Floor plan with free shops, prices in euros and US dollars, 7 days free. Cancel online.",
  alternates: { canonical: "/rent-a-shop" },
};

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
  const quotes = { USD: quoteAll("USD", now), EUR: quoteAll("EUR", now) };
  const promo = promoActive(now);
  const provider = checkoutProvider();
  const trials = !provider || !!provider.trials;

  return (
    <div className="w-full">
      <section className="bg-brand-deep text-white">
        <div className="mx-auto max-w-6xl px-5 pb-12 pt-8 sm:pb-16">
          <Breadcrumbs items={[{ name: "Sell", path: "/sell" }, { name: "Book a shop", path: "/rent-a-shop" }]} className="mb-7 text-white/70 [&_*]:!text-white/75" />
          <h1 className="max-w-3xl font-display text-[clamp(2.7rem,5.6vw,5rem)] font-extrabold leading-[0.92] tracking-[-0.045em]">Book your shop.{trials && <span className="block text-amber">{TRIAL_DAYS} days free.</span>}</h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-white/85">{shopsFreeText(shops.filter((s) => s.state === "available").length, shops.length)}. Choose a plan, pick your place on the floor plan, tell us about your brand.</p>
          <Link href="/sell" className="mt-6 inline-flex items-center gap-2 font-bold underline decoration-amber decoration-[3px] underline-offset-[6px]"><ArrowLeft aria-hidden className="size-5" />What you get with a shop</Link>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-5 py-14 sm:py-20">
        {cancelled && (
          <p role="status" className="mb-10 rounded-2xl bg-amber/20 px-5 py-4 text-sm">
            Payment cancelled. You have not been charged, and the shop is released after 30 minutes if you don&apos;t book it again.
          </p>
        )}
        <RentShop shops={shops} quotes={quotes} initialShop={shop ?? null} paymentsReady={!checkoutUnavailableReason()} countries={countryOptions()} trialEndsAt={trials ? trialEnd(now).toISOString() : null} />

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
            <Link href="/contact" className="btn-outline mt-6 min-h-11 px-5"><CircleHelp aria-hidden className="size-5" />Ask something else</Link>
          </section>
        </div>
      </div>
    </div>
  );
}
