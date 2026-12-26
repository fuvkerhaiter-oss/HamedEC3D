"use client";

import { useState } from "react";
import { BrandText } from "@/components/Brand";
import { ActionForm } from "@/features/admin/ActionForm";
import { Field, inputCls } from "@/features/admin/ui";
import { fmtPrice } from "@/features/rentals/format";
import { feesOf } from "@/lib/tenants/checkout/fees";
import { parsePrice } from "@/lib/tenants/import/item";
import { saveFeesAction } from "./actions";

export interface FeeFormValues {
  percent: string; processing: string; fixedEur: string; fixedUsd: string; holdDays: string; minEur: string; minUsd: string; instant: boolean; onlyCheckout: boolean;
}

/** Commission and withdrawal rules, with what they mean for one real sale while you type. */
export function CommissionForm({ v }: { v: FeeFormValues }) {
  const [percent, setPercent] = useState(v.percent);
  const [processing, setProcessing] = useState(v.processing);
  const [fixed, setFixed] = useState(v.fixedEur);
  const [sale, setSale] = useState("50");
  const [p, c, f, total] = [percent, processing, fixed, sale].map((x) => parsePrice(x)); // "12.5" → 1250 = 12.5% in basis points
  const fees = p !== null && c !== null && f !== null && total && p! <= 5000 && c! <= 2000 ? feesOf(total, "EUR", { percentBps: p!, processingBps: c!, processingFixed: { EUR: f!, USD: f! } }) : null;
  // Stripe's list price for a standard European card (France, December 2026): 1.5% + €0.25.
  const stripe = total ? Math.round((total * 150) / 10_000) + 25 : 0;
  const kept = fees ? fees.commission + fees.processing - stripe : 0;
  const text = (name: string, label: string, value: string, hint: string, set?: (s: string) => void) => (
    <Field label={label} hint={hint}><input name={name} inputMode="decimal" required className={inputCls} {...(set ? { value, onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(e.target.value) } : { defaultValue: value })} /></Field>
  );
  return (
    <ActionForm action={saveFeesAction} submitLabel="Save rates and rules">
      <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            {text("percent", "Your commission (%)", percent, "Of everything the shopper pays, delivery included.", setPercent)}
            {text("processing", "Card costs (%)", processing, "Stripe bills you, not the renter, for each payment.", setProcessing)}
            {text("fixedEur", "Card costs per order (€)", fixed, "Added to the percentage.", setFixed)}
            {text("fixedUsd", "Card costs per order ($)", v.fixedUsd, "For shops that sell in dollars.")}
          </div>
          <div className="grid gap-4 border-t border-line pt-5 sm:grid-cols-3">
            {text("holdDays", "Waiting time (days)", v.holdDays, "From payment until the money can be withdrawn. 0–60.")}
            {text("minEur", "Smallest withdrawal (€)", v.minEur, "Each one costs you a little.")}
            {text("minUsd", "Smallest withdrawal ($)", v.minUsd, "")}
          </div>
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="instant" defaultChecked={v.instant} className="mt-0.5 h-4 w-4" /><span><b>Allow instant withdrawals to debit cards.</b> <span className="text-ink-soft">Money arrives within minutes. Stripe bills you 1% each time (at least €0.50).</span></span></label>
          <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="onlyCheckout" defaultChecked={v.onlyCheckout} className="mt-0.5 h-4 w-4" /><span><b>Every sale must go through the checkout here.</b> <span className="text-ink-soft">Buy buttons that lead to a renter&apos;s own store or payment page disappear. Without this, you earn nothing on sales made there. Works with real payments only.</span></span></label>
        </div>
        <div className="h-fit rounded-2xl bg-brand-deep p-5 text-sm text-white">
          <label className="block font-semibold">Example: a sale of (€)<input value={sale} onChange={(e) => setSale(e.target.value)} inputMode="decimal" className={`${inputCls} mt-1 text-ink`} /></label>
          {fees && total ? (
            <dl className="mt-4 space-y-2" aria-live="polite">
              <div className="flex justify-between"><dt>Your commission</dt><dd className="tabular-nums">{fmtPrice(fees.commission, "EUR")}</dd></div>
              <div className="flex justify-between"><dt>Card costs you charge</dt><dd className="tabular-nums">{fmtPrice(fees.processing, "EUR")}</dd></div>
              <div className="flex justify-between text-white/75"><dt>Stripe&apos;s card fee, about</dt><dd className="tabular-nums">−{fmtPrice(stripe, "EUR")}</dd></div>
              <div className="flex items-baseline justify-between border-t border-white/20 pt-2"><dt className="font-semibold">You keep</dt><dd className={`font-display text-2xl font-extrabold tabular-nums ${kept > 0 ? "text-amber" : "text-red-300"}`}>{fmtPrice(kept, "EUR")}</dd></div>
              <div className="flex justify-between"><dt>The renter gets</dt><dd className="font-semibold tabular-nums">{fmtPrice(total - fees.commission - fees.processing, "EUR")}</dd></div>
              {kept <= 0 && <p className="rounded-lg bg-red-50 px-3 py-2 text-red-800">You would lose money on this sale.</p>}
            </dl>
          ) : <p className="mt-4 text-white/75">Fill in the rates to see it.</p>}
          <p className="mt-4 text-xs leading-relaxed text-white/75"><BrandText>Stripe’s prices in France, December 2026: 1.5% + €0.25 for standard European cards, 2.5% + €0.25 for UK cards, more for others. You also pay €2 per renter in each month they withdraw, and 0.25% + €0.10 per withdrawal.</BrandText></p>
        </div>
      </div>
    </ActionForm>
  );
}
