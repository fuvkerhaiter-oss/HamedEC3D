import type { Metadata } from "next";
import Image from "next/image";
import Link from "@/components/SmartLink";
import wardrobe from "@/assets/club/wardrobe.webp";
import { ClubBoard } from "@/features/club/ClubBoard";
import { cash } from "@/features/club/format";
import { bonusText, DEFAULT_PROGRAM, type ClubProgram } from "@/lib/club/program";
import { loadProgram } from "@/lib/club/service";
import { findPiece, PIECES, pointsFor } from "@/lib/club/wardrobe";
import { getSql, isDbConfigured } from "@/lib/db/client";
import { logError } from "@/lib/log";

export const revalidate = 900;
export const metadata: Metadata = {
  title: "Rewards club",
  description: "Join the WEGO SHIIIP club for free: points on every order, levels, vouchers, member deals and giveaways.",
  alternates: { canonical: "/club" },
};

async function program(): Promise<ClubProgram> {
  if (!isDbConfigured()) return DEFAULT_PROGRAM;
  try {
    return await loadProgram(getSql());
  } catch (e) {
    logError("club page: programme not loaded", e);
    return DEFAULT_PROGRAM;
  }
}

export default async function ClubPage() {
  const p = await program();
  return (
    <div className="mx-auto w-full max-w-5xl px-5 py-12">
      <h1 className="max-w-2xl font-display text-4xl sm:text-5xl">Every order gives you something back</h1>
      <p className="mt-4 max-w-xl text-lg leading-relaxed text-ink-soft">
        The WEGO SHIIIP club is free. Collect points, move up the levels and trade points for money off your next order.
      </p>

      <div className="mt-10 grid gap-8 lg:grid-cols-[1.4fr_1fr] lg:items-start">
        <ClubBoard compact />

        <section className="rounded-2xl bg-white p-5 ring-1 ring-line sm:p-6">
          <h2 className="font-display text-xl">Levels</h2>
          <table className="mt-3 w-full text-left text-sm">
            <thead className="text-xs text-ink-soft"><tr><th className="py-2 font-medium">Level</th><th className="py-2 font-medium">From</th><th className="py-2 text-right font-medium">Order points</th></tr></thead>
            <tbody className="divide-y divide-line">
              {p.levels.map((l, i) => (
                <tr key={l.name}>
                  <td className="py-2.5 font-semibold">{i + 1}. {l.name}</td>
                  <td className="py-2.5 tabular-nums">{l.from.toLocaleString("en")} points</td>
                  <td className="py-2.5 text-right tabular-nums">{bonusText(l.bonusBps)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h2 className="mt-8 font-display text-xl">What points buy</h2>
          <ul className="mt-3 divide-y divide-line text-sm">
            {p.rewards.map((r) => (
              <li key={r.id} className="flex justify-between gap-4 py-2.5">
                <span><b>{cash(r.amount, "EUR")} off</b> an order from {cash(r.minOrder, "EUR")}</span>
                <span className="tabular-nums">{r.points.toLocaleString("en")} points</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-ink-soft">In the US the same amounts are in dollars.</p>
        </section>
      </div>

      <section aria-labelledby="wardrobe-title" className="mt-16 overflow-hidden rounded-[2rem] bg-brand-deep text-white">
        <div className="px-6 pt-10 sm:px-10 sm:pt-12">
          <h2 id="wardrobe-title" className="max-w-xl font-display text-3xl sm:text-4xl">Hoodie on day one, crown at {pointsFor(findPiece("hat", "crown")!, p).toLocaleString("en")} points</h2>
          <p className="mt-3 max-w-xl leading-relaxed text-white/85">Your points also dress your character in the 3D store: {PIECES.filter((x) => x.slot !== "dance" && x.id !== "none").length} outfits, hats and capes, and {PIECES.filter((x) => x.slot === "dance").length} dances. The best three members stand on the stage in the entrance hall, if they like.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/store?wardrobe=1" className="btn-yellow min-h-12 px-6">Try things on</Link>
            <Link href="/store?wardrobe=champions" className="inline-flex min-h-12 items-center rounded-full px-6 font-semibold ring-1 ring-white/60 transition hover:bg-white hover:text-ink">See the champions</Link>
          </div>
        </div>
        <Image src={wardrobe} alt="Five characters from the 3D store: in a hoodie, as an explorer, as a rock star, in a royal gown with a crown, and in gold with wings" sizes="(min-width: 1024px) 960px, 100vw" className="mt-8 h-auto w-full px-3 sm:px-8" />
      </section>

      <section id="rules" className="mt-16 max-w-3xl scroll-mt-28">
        <h2 className="font-display text-3xl">Club rules</h2>
        <ol className="mt-6 list-decimal space-y-3 pl-5 text-sm leading-relaxed text-ink-soft marker:font-semibold marker:text-ink">
          <li>The club is free and open to anyone with an account. You can leave at any time from your rewards page.</li>
          <li>You earn {p.pointsPerUnit === 1 ? "1 point" : `${p.pointsPerUnit} points`} for each full euro or dollar you pay for products, after discounts. Delivery and US sales tax don&apos;t count. You must be signed in when you order. Your level and special events can raise the number; we round down.</li>
          <li>Points from an order show up as soon as the payment is confirmed and can be spent {p.holdDays} days later. If you return the order or part of it, its points are taken back in the same share.</li>
          <li>{p.welcomePoints > 0 ? `You get ${p.welcomePoints} points when you join. ` : ""}{p.questPoints > 0 ? `Members also get ${p.questPoints} points for each place on the discovery list, once per place${p.spinMax > 0 ? `, and up to ${p.spinMax} points from the lucky wheel once a day` : ""}.` : ""} Your level depends on all the points you have earned. Spending points never lowers it.</li>
          <li>Points don&apos;t expire while you are a member. They have no cash value and can&apos;t be sold or given to someone else.</li>
          <li>A voucher works on one order, in the currency you chose, from the smallest order shown on it, for {p.voucherDays} days. It works only with your account, and only one code can be used per order. If that order is cancelled or fully refunded, the voucher works again until its end date.</li>
          <li>Member deals and giveaways have their own dates and rules, shown next to them. Entering a giveaway is always free and never needs a purchase.</li>
          <li>We can change these rules or close the club. We announce it on this page at least 30 days before. You can still spend your points during those 30 days, and vouchers you already have stay valid until their end date.</li>
          <li>If points were given by mistake or through fraud, we can correct them. Tell us if you think we got it wrong: <Link href="/contact" className="underline underline-offset-2">contact us</Link>.</li>
          <li>Clothes, hats and dances for your character in the 3D store open with your level or the points you have earned. They are decoration: they have no money value and can&apos;t be sold or passed on. We may add to them or change them.</li>
          <li>The champions&apos; stage shows the members with the most points who asked to be on it: the name they chose, their character, level and points. You can step off at any time in the fitting room. We take down names that are offensive or pretend to be someone else.</li>
          <li>These rules don&apos;t change your legal rights as a customer, such as returns and the legal guarantee.</li>
        </ol>
        <p className="mt-6 text-sm text-ink-soft">How we use your data is in the <Link href="/pages/privacy" className="underline underline-offset-2">privacy policy</Link>.</p>
      </section>
    </div>
  );
}
