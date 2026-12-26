"use client";

import { useState } from "react";
import { rentalPlan, type RentalCurrency, type RentalPlanId, type RentalQuote } from "@/lib/rentals/pricing";
import { fmtDay, fmtPrice } from "./format";
import { PlanCards } from "./RentShop";

/** The plans as three rows, for narrow places (the shop dashboard). PlanCards needs a whole page's width. */
function PlanRows({ quotes, selected, onSelect }: { quotes: RentalQuote[]; selected: RentalPlanId; onSelect: (p: RentalPlanId) => void }) {
  const promo = quotes.find((q) => q.promo && q.promoEndsAt);
  return (
    <fieldset>
      <legend className="sr-only">How long to extend</legend>
      <div className="space-y-2.5">
        {quotes.map((q) => {
          const active = q.plan === selected;
          return (
            <label key={q.plan} className={`flex cursor-pointer items-center gap-3 rounded-2xl px-4 py-3.5 transition has-focus-visible:outline has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink ${active ? "bg-brand-deep text-white ring-2 ring-amber" : "ring-1 ring-line hover:bg-sand/60"}`}>
              <input type="radio" name="renew-plan" value={q.plan} checked={active} onChange={() => onSelect(q.plan)} className="h-4 w-4 shrink-0 accent-amber" />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
                  {rentalPlan(q.plan).name}
                  {q.plan === "yearly" && <span className="rounded-full bg-amber px-2 py-0.5 text-[11px] font-bold text-ink">Best value</span>}
                </span>
                <span className={`block text-sm ${active ? "text-white/75" : "text-ink-soft"}`}>
                  {q.months === 1 ? "1 month" : <>{fmtPrice(q.perMonth, q.currency)} a month{q.savingVsMonthly > 0 && `, save ${q.savingVsMonthly}%`}</>}
                </span>
              </span>
              <span className={`shrink-0 font-display text-2xl font-extrabold tabular-nums ${active ? "text-amber" : ""}`}>{fmtPrice(q.amount, q.currency)}</span>
            </label>
          );
        })}
      </div>
      <p className="mt-3 text-xs leading-relaxed text-ink-soft">
        You pay once for the whole time; nothing renews by itself.
        {promo && <> Introductory prices for bookings made by {fmtDay(promo.promoEndsAt)}. After that: {quotes.map((q) => `${fmtPrice(q.regularAmount, q.currency)} ${rentalPlan(q.plan).name.toLowerCase()}`).join(", ")}.</>}
      </p>
    </fieldset>
  );
}

/** Extend a running rental (current tenant, signed lease link). The new term starts after the current one. `compact`: for a narrow column. */
export function RenewForm({ leaseId, token, currency, quotes, compact = false }: { leaseId: string; token: string; currency: RentalCurrency; quotes: RentalQuote[]; compact?: boolean }) {
  const [plan, setPlan] = useState<RentalPlanId>("yearly");
  const [accept, setAccept] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const q = quotes.find((x) => x.plan === plan)!;

  async function renew() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/rentals/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ renewLeaseId: leaseId, token, plan, currency, acceptTerms: accept }),
      });
      const json = (await res.json().catch(() => ({}))) as { redirectUrl?: string; error?: string };
      if (!res.ok || !json.redirectUrl) throw new Error(json.error ?? "Something went wrong. Please try again.");
      window.location.assign(json.redirectUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setBusy(false);
    }
  }

  return (
    <div>
      {compact ? <PlanRows quotes={quotes} selected={plan} onSelect={setPlan} /> : <PlanCards quotes={quotes} selected={plan} onSelect={setPlan} actionLabel="Extend" />}
      <div className={compact ? "mt-5 border-t border-line pt-5" : "mx-auto mt-8 max-w-md rounded-3xl bg-white p-6 ring-1 ring-line"}>
        <label className="flex gap-3 text-sm">
          <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} className="mt-0.5 h-4 w-4 accent-amber" />
          <span>I accept the <a href="/rent-a-shop#terms" className="font-semibold underline" target="_blank" rel="noreferrer">shop rental terms</a>.</span>
        </label>
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
        <button type="button" onClick={renew} disabled={!accept || busy} className="btn-dark mt-5 w-full justify-center py-3.5 disabled:opacity-50">
          {busy ? "Opening secure payment…" : `Extend by ${q.months} month${q.months > 1 ? "s" : ""} · ${fmtPrice(q.amount, currency)}`}
        </button>
      </div>
    </div>
  );
}
