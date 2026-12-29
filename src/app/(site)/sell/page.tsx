import { CalendarDays, CircleHelp, CreditCard, DoorOpen, FileDown, Footprints, HandHelping, KeyRound, Link2, Package, PackagePlus, Truck, type LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import gown from "@/assets/home/cut/friend-gown.webp";
import pointing from "@/assets/home/cut/seller-point.webp";
import seller from "@/assets/home/cut/seller.webp";
import avenue from "@/assets/home/doors/avenue-wide.webp";
import front from "@/assets/home/doors/sell-tall.webp";
import { BrandLogo, BrandText } from "@/components/Brand";
import Link from "@/components/SmartLink";
import { BrandShop } from "@/features/home/BrandShop";
import { MallFromAbove } from "@/features/home/MallWalk";
import { fmtDay, fmtPrice } from "@/features/rentals/format";
import { shopsFreeText } from "@/features/rentals/free-text";
import { MarketPrice } from "@/features/rentals/MarketPrice";
import { BRAND_NAMES } from "@/lib/brands";
import { getSql, isDbConfigured } from "@/lib/db/client";
import { connectProvider } from "@/lib/payments/connect";
import { LAUNCH_PROMO, promoActive, quotePlan, type RentalPlanId } from "@/lib/rentals/pricing";
import { loadPublicShops } from "@/lib/rentals/public";
import { TRIAL_DAYS } from "@/lib/rentals/trial";
import { percentText, ratesAt, type Rates } from "@/lib/tenants/checkout/fees";
import { checkoutAllowed } from "@/lib/tenants/checkout/setup";
import { loadFees } from "@/lib/tenants/checkout/wallet";

export const metadata: Metadata = {
  title: { absolute: "Open your own shop in a 3D mall, 7 days free · WEGO SHIIIP" },
  description: "Rent one of 40 shops in the WEGO SHIIIP 3D mall. Your name in lights, your products on the shelves, imported from Shopify or a file. 7 days free, then from €20 a month. Cancel online.",
  alternates: { canonical: "/sell" },
};

export const revalidate = 3600;

/** Points on the shop picture (percent of the frame) and what they are. */
const PARTS = [
  { x: 41.5, y: 40, title: "Your logo", body: "On the round sign, seen from far down the avenue." },
  { x: 72, y: 37, title: "Your name in lights", body: "Above the door, once we have checked it." },
  { x: 82, y: 61, title: "Your colours", body: "Front, awning and door lights. Change them whenever you like." },
  { x: 66, y: 84, title: "Your products", body: "Up to 48 on the shelves, each with its photo, price and Buy button." },
];

const STEPS: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: KeyRound, title: "Pick your shop", body: "Choose a free one and a plan. You see what you pay today and later before you start." },
  { icon: CreditCard, title: "Start free", body: "Stripe checks your card without charging it. Your 7 days begin right away." },
  { icon: PackagePlus, title: "Fill your shelves", body: "Import your products from Shopify or a file, or add them by hand." },
  { icon: DoorOpen, title: "Open the doors", body: "Add your logo and colours, then open with one click." },
];

const FEATURES: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: FileDown, title: "Bring your store with you", body: "Photos, prices, sizes and Buy links come over from your Shopify store or a product file. Import again any time to refresh them." },
  { icon: Truck, title: "Made for dropshipping, too", body: "Keep every product's supplier link and cost in your dashboard and see your profit per sale. Shoppers never see it." },
  { icon: Link2, title: "Your store, your payments", body: "Your Buy buttons open your own store or payment page, and shoppers pay you there." },
  { icon: HandHelping, title: "Help if you want it", body: "No time? Send us your logo and products, and our team dresses your shop." },
];

/** Shown only while renters can really use it (live payments and the super admin's switch). */
const checkoutFeature = (r: Rates) => ({ icon: CreditCard, title: "Checkout built in", body: `Connect your Stripe account and shoppers buy without leaving the mall. Orders reach your dashboard with the address and your supplier link. Per sale we keep ${percentText(r.percentBps)} commission, plus ${percentText(r.processingBps)} and ${fmtPrice(r.processingFixed.EUR, "EUR")} for card costs. You withdraw the rest to your bank account.` });

/** What each company is used for in a rented shop. Only what works today. */
const TOOLS = [
  ["shopify", "Import and checkout"], ["stripe", "Payment links"], ["paypal", "Payment links"], ["square", "Payment links"], ["etsy", "Your listings"],
  ["gumroad", "Your checkout"], ["lemonsqueezy", "Your checkout"], ["kofi", "Your Ko-fi shop"], ["aliexpress", "Supplier links"],
] as const;

const PLANS: { id: RentalPlanId; icon: LucideIcon; name: string; per: string; note: string; trial: boolean }[] = [
  { id: "monthly", icon: CalendarDays, name: "Monthly", per: "a month", note: "Renews every month until you cancel.", trial: true },
  { id: "yearly", icon: KeyRound, name: "Yearly", per: "a year", note: "Renews every year until you cancel.", trial: true },
  { id: "quarterly", icon: Package, name: "3 months", per: "once", note: "One payment, no renewal, no trial.", trial: false },
];
const DAYS: Record<RentalPlanId, number> = { monthly: 30, quarterly: 91, yearly: 365 };

const FAQ = [
  { q: "Who can rent a shop?", a: "Businesses and sellers with their own brand. We check every brand before its name goes on a sign." },
  { q: "Do I need a Shopify store?", a: "No. You can also import a product file from another shop, or add products by hand with a payment link from Stripe, PayPal or another provider." },
  { q: "Can I do dropshipping with my shop?", a: "Yes. When a shopper buys on your store, your dropshipping app sends the order to your supplier as usual, or you place it yourself with the saved supplier link. We don't place supplier orders for you." },
  { q: "Is the free trial really free?", a: `Yes. You pay nothing for ${TRIAL_DAYS} days. We ask for a card so your shop can stay open after the trial, and we email you before the first charge. Cancel before the trial ends and you pay nothing.` },
  { q: "Who takes care of delivery and returns?", a: "You do. Your shop sells your products under your name, so orders, delivery, returns and support stay with you." },
  { q: "Can I cancel?", a: "Yes, online on your rental page at any time. No further payment is taken, and your shop stays open until the end of the time you paid for." },
];

const H2 = "font-display text-[clamp(2.7rem,5vw,5.25rem)] font-extrabold leading-[0.9] tracking-[-0.045em]";

/** The brands' landing page: see your own shop, pick its place, know the price. Shoppers have their own page (/shop). */
export default async function SellPage() {
  const shops = await loadPublicShops();
  const free = shops.filter((s) => s.state === "available").length;
  const now = new Date();
  const { provider: renters } = connectProvider();
  const checkout = !!renters && !renters.isTest && isDbConfigured() && (await checkoutAllowed(getSql()).catch(() => false));
  const fees = checkout ? await loadFees(getSql()) : null;
  const features = fees ? [...FEATURES.slice(0, 2), checkoutFeature(ratesAt(fees)), ...FEATURES.slice(2)].filter((f) => !fees.onlyCheckout || f.title !== "Your store, your payments") : FEATURES;
  const price = (plan: RentalPlanId, field: "amount" | "regularAmount") => ({ EUR: quotePlan(plan, "EUR", now)[field], USD: quotePlan(plan, "USD", now)[field] });
  const perDay = (plan: RentalPlanId) => {
    const a = price(plan, "amount");
    return { EUR: Math.round(a.EUR / DAYS[plan]), USD: Math.round(a.USD / DAYS[plan]) };
  };
  const start = free ? "Start my free trial" : "See the shops";

  return (
    <>
      {/* Your own shop, before anything else: type a name and it is on the sign. */}
      <section aria-labelledby="sell-title" className="relative -mt-[6.875rem] overflow-hidden bg-brand-deep pt-[6.875rem] text-white lg:-mt-16 lg:pt-16">
        <div className="mx-auto max-w-[88rem] px-5 pb-14 pt-8 sm:px-8 sm:pb-20 lg:px-12 lg:pt-8">
          <BrandShop
            hero
            cta={start}
            intro={
              <>
                <h1 id="sell-title" className="font-display text-[clamp(2.7rem,5.2vw,5.5rem)] font-extrabold leading-[0.9] tracking-[-0.045em]">
                  <span className="block">Put your name on the door.</span> <span className="block text-amber">{TRIAL_DAYS} days free.</span>
                </h1>
                <p className="mt-5 max-w-md text-pretty text-lg leading-relaxed text-white/85">An ad gets scrolled past. A shop gets walked into. Rent one of the {shops.length} in our 3D mall and give people a door.</p>
              </>
            }
          >
            <p className="mt-5 max-w-lg leading-relaxed text-white/85">
              <b className="text-white"><MarketPrice amounts={{ EUR: 0, USD: 0 }} /> today.</b> After {TRIAL_DAYS} days <MarketPrice amounts={price("monthly", "amount")} /> a month or <MarketPrice amounts={price("yearly", "amount")} /> a year, charged to your card until you cancel. Cancel online before that and you pay nothing.
            </p>
          </BrandShop>
        </div>
      </section>

      {/* What is yours in the shop, shown on the shop itself. */}
      <section aria-labelledby="yours-title" className="overflow-hidden bg-cream">
        <div aria-hidden className="vsw-awning [--a:#ee4e28] [--b:#f6f0e3]" />
        <div className="mx-auto max-w-[88rem] px-5 pb-20 pt-14 sm:px-8 sm:pb-28 sm:pt-20 lg:px-12">
          <h2 id="yours-title" className={H2}>Everything here is yours.</h2>
          <div className="mt-10 grid items-center gap-x-14 gap-y-10 sm:mt-14 lg:grid-cols-[1.6fr_1fr]">
            <div className="relative aspect-[16/10]">
              <div className="absolute inset-0 overflow-hidden rounded-[1.25rem] border-[5px] border-[#d8a850] shadow-lift">
                <Image src={front} alt="A shop in the 3D mall with the sign YOUR BRAND, a striped awning and stocked shelves inside" fill sizes="(min-width: 1024px) 60vw, 100vw" className="object-cover object-[50%_21%]" />
              </div>
              {PARTS.map((p, i) => (
                <span key={p.title} aria-hidden style={{ left: `${p.x}%`, top: `${p.y}%` }} className="absolute grid size-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-[3px] border-[#c58f2f] bg-[#fbf1dc] font-display text-lg font-extrabold text-ink shadow-lift sm:size-12 sm:text-2xl">{i + 1}</span>
              ))}
              <Image src={pointing} alt="" sizes="(min-width: 1024px) 26rem, 40vw" className="pop-out !-bottom-[9%] -left-[4%] h-[84%] sm:-left-[3%]" />
            </div>
            <ol className="grid gap-6 min-[480px]:grid-cols-2 lg:grid-cols-1">
              {PARTS.map((p, i) => (
                <li key={p.title} className="flex gap-4">
                  <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full border-[3px] border-[#c58f2f] bg-[#fbf1dc] font-display text-xl font-extrabold">{i + 1}</span>
                  <span><b className="font-display text-2xl leading-tight">{p.title}</b><span className="mt-0.5 block leading-relaxed text-ink-soft">{p.body}</span></span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section id="shops" aria-label="Pick your place in the mall" className="scroll-mt-0">
        <MallFromAbove
          freeText={shopsFreeText(free, shops.length)}
          shops={shops.map((s) => ({ id: s.id, label: s.label.replace("SHOP", "Shop"), where: s.where, size: `${s.widthM} by ${s.depthM} metres`, brand: s.state === "rented" ? s.brand : null, free: s.state === "available" }))}
        />
      </section>

      <section aria-labelledby="how-title" className="bg-ink text-white">
        <div className="mx-auto max-w-[88rem] px-5 py-16 sm:px-8 sm:py-24 lg:px-12">
          <h2 id="how-title" className={`${H2} max-w-[12ch]`}>Four steps to open doors.</h2>
          <ol className="mt-12 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <span aria-hidden className="grid size-20 place-items-center rounded-[1.5rem] bg-amber text-ink shadow-[inset_0_-5px_0_rgb(0_0_0/0.15)]"><s.icon className="size-9" strokeWidth={2} /></span>
                <h3 className="mt-5 font-display text-[1.7rem] leading-tight">{i + 1}. {s.title}</h3>
                <p className="mt-2 leading-relaxed text-white/80"><BrandText>{s.body}</BrandText></p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="tools-title" className="bg-white">
        <div className="mx-auto grid max-w-[88rem] gap-x-20 gap-y-14 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-[1.15fr_1fr] lg:px-12">
          <div>
            <h2 id="tools-title" className={`${H2} max-w-[11ch]`}>Keep selling the way you do.</h2>
            <dl className="mt-10 grid gap-x-10 gap-y-9 sm:grid-cols-2">
              {features.map((f) => (
                <div key={f.title}>
                  <f.icon aria-hidden className="size-8 text-[#d9431d]" strokeWidth={1.9} />
                  <dt className="mt-3 font-display text-2xl leading-tight">{f.title}</dt>
                  <dd className="mt-1.5 leading-relaxed text-ink-soft"><BrandText>{f.body}</BrandText></dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="self-start rounded-[2rem] bg-sand p-6 sm:p-9">
            <h3 className="font-display text-3xl leading-tight">Works with what you use</h3>
            <ul className="mt-7 grid grid-cols-1 gap-x-6 gap-y-5 min-[420px]:grid-cols-2">
              {TOOLS.map(([id, use]) => (
                <li key={id} className="flex items-center gap-3">
                  <BrandLogo id={id} size={48} />
                  <span className="leading-tight"><b className="block">{BRAND_NAMES[id]}</b><span className="text-sm text-ink-soft">{use}</span></span>
                </li>
              ))}
            </ul>
            <p className="mt-7 text-xs text-ink-soft">Names and logos belong to their owners. WEGO SHIIIP is not affiliated with these companies.</p>
          </div>
        </div>
      </section>

      {/* Prices are the ones the checkout charges (lib/rentals/pricing). */}
      <section id="prices" aria-labelledby="prices-title" className="scroll-mt-10 bg-[#ee4e28] text-ink">
        <div className="mx-auto max-w-[88rem] px-5 py-16 sm:px-8 sm:py-24 lg:px-12">
          <h2 id="prices-title" className={`${H2} max-w-[14ch]`}>A shop for about <MarketPrice amounts={perDay("monthly")} /> a day.</h2>
          <ul className="mt-12 grid gap-5 lg:grid-cols-3">
            {PLANS.map((p) => (
              <li key={p.id} className={`flex flex-col rounded-[2rem] p-7 sm:p-9 ${p.id === "yearly" ? "bg-ink text-white" : "bg-[#fff6dd]"}`}>
                <p className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2.5 font-display text-2xl"><p.icon aria-hidden className={`size-6 ${p.id === "yearly" ? "text-amber" : "text-[#c93a15]"}`} strokeWidth={2.2} />{p.name}</span>
                  {p.trial && <span className="rounded-full bg-amber px-3 py-1.5 text-sm font-bold text-ink">{TRIAL_DAYS} days free</span>}
                </p>
                <p className="mt-6 flex items-baseline gap-2.5"><span className="font-display text-7xl font-extrabold tracking-[-0.045em]"><MarketPrice amounts={price(p.id, "amount")} /></span><span className="text-lg font-semibold">{p.per}</span></p>
                <p className={`mt-3 leading-relaxed ${p.id === "yearly" ? "text-white/80" : "text-ink-soft"}`}>{p.id === "yearly" && <>That is about <MarketPrice amounts={perDay("yearly")} /> a day. </>}{p.note}</p>
                <Link href="/rent-a-shop#book" className={`mt-8 min-h-14 px-6 text-lg ${p.id === "yearly" ? "btn-yellow" : "btn-dark"}`}>
                  {p.trial ? <><DoorOpen aria-hidden className="size-5" />{start}</> : <><KeyRound aria-hidden className="size-5" />Book 3 months</>}
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-7 max-w-3xl font-medium leading-relaxed">
            Before a trial starts, your bank sets aside 50 (monthly) or 250 (yearly) to check the card. We never take it and release it right away.
            {promoActive(now) && <> Introductory prices for bookings made by {fmtDay(LAUNCH_PROMO.endsAt)}; later bookings cost <MarketPrice amounts={price("monthly", "regularAmount")} /> a month or <MarketPrice amounts={price("yearly", "regularAmount")} /> a year.</>}
          </p>
        </div>
      </section>

      <section aria-labelledby="faq-title" className="bg-white">
        <div className="mx-auto grid max-w-[88rem] gap-x-16 gap-y-8 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-[1fr_1.5fr] lg:px-12">
          <div>
            <h2 id="faq-title" className={`${H2} max-w-[9ch]`}>Good to know first</h2>
            <Link href="/contact" className="btn-outline mt-7 min-h-12 px-6"><CircleHelp aria-hidden className="size-5" />Ask something else</Link>
          </div>
          <div className="divide-y divide-line self-start border-y border-line">
            {FAQ.map((f) => (
              <details key={f.q} className="group">
                <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 text-lg font-bold sm:text-xl [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span aria-hidden className="text-3xl font-light leading-none transition group-open:rotate-45">+</span>
                </summary>
                <p className="max-w-xl pb-6 leading-relaxed text-ink-soft"><BrandText>{f.a}</BrandText></p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* The shop owners stand in front of the avenue, on the edge of the page. */}
      <section aria-labelledby="door-title" className="relative isolate flex min-h-[40rem] items-end overflow-hidden bg-brand text-white sm:min-h-[48rem]">
        <Image src={avenue} alt="Golden Avenue in the 3D mall: shops with lit signs, trees and a glass roof" fill sizes="100vw" className="-z-10 object-cover object-[30%_50%]" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-linear-to-t from-[#06140d] via-[#06140d]/75 via-35% to-transparent to-80%" />
        <div aria-hidden className="pointer-events-none absolute -bottom-8 right-[1%] flex h-[13.5rem] items-end sm:h-[26rem] lg:h-[36rem]">
          <Image src={gown} alt="" sizes="(min-width: 1024px) 18rem, 30vw" className="-mr-6 h-[92%] w-auto drop-shadow-[0_1.5rem_1.2rem_rgb(0_0_0/0.5)] max-sm:hidden" />
          <Image src={seller} alt="" sizes="(min-width: 1024px) 20rem, 36vw" className="h-full w-auto drop-shadow-[0_1.5rem_1.2rem_rgb(0_0_0/0.5)]" />
        </div>
        <div className="relative mx-auto w-full max-w-[88rem] px-5 pb-12 sm:px-8 sm:pb-16 lg:px-12">
          <h2 id="door-title" className="max-w-[9ch] font-display text-[clamp(3rem,7.6vw,8rem)] font-extrabold leading-[0.86] tracking-[-0.045em]">{shops.length} doors. One is yours.</h2>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/rent-a-shop#book" className="btn-yellow min-h-14 px-7 text-lg"><DoorOpen aria-hidden className="size-5" />{start}</Link>
            <Link href="/store" className="inline-flex min-h-14 items-center gap-2 rounded-full bg-ink/40 px-7 text-lg font-semibold ring-2 ring-white transition hover:bg-white hover:text-ink"><Footprints aria-hidden className="size-5" />Walk the mall first</Link>
          </div>
        </div>
      </section>
    </>
  );
}
