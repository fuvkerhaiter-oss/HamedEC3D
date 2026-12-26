"use client";

import { brandOf } from "@/lib/brands";
import { BrandLogo, BrandText } from "@/components/Brand";
import { ArrowUpRight } from "lucide-react";
import { useActionState, useState } from "react";
import { saveSupplierAction } from "@/app/seller/actions";
import { fmtPrice } from "@/features/rentals/format";
import type { SellerResult } from "@/lib/tenants/access";
import { parsePrice } from "@/lib/tenants/import/item";
import { profitOf } from "@/lib/tenants/profit";
import { Field, inputCls, Result, Submit } from "./forms";

type Action = (prev: SellerResult | null, fd: FormData) => Promise<SellerResult>;

/** Private supplier details of one product, with the profit as you type. */
export function SupplierForm({ id, price, currency, url, cost, note }: { id: string; price: number; currency: "EUR" | "USD"; url: string | null; cost: string; note: string | null }) {
  const [state, action] = useActionState(saveSupplierAction as Action, null);
  const [typed, setTyped] = useState(cost);
  const fe = (!state?.ok && state?.fieldErrors) || {};
  const shop = brandOf(url);
  const profit = profitOf(price, typed.trim() ? parsePrice(typed) : null);
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="id" value={id} />
      <Field label="Supplier link" htmlFor="supplierUrl" error={fe.supplierUrl} hint={<BrandText>Where you order this product, e.g. its AliExpress or Alibaba page.</BrandText>}>
        <input id="supplierUrl" name="supplierUrl" className={inputCls} defaultValue={url ?? ""} inputMode="url" autoComplete="off" spellCheck={false} maxLength={600} placeholder="https://www.aliexpress.com/item/…" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={`Your cost (${currency})`} htmlFor="supplierCost" error={fe.supplierCost} hint="What you pay your supplier, with shipping.">
          <input id="supplierCost" name="supplierCost" className={inputCls} inputMode="decimal" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="3.80" />
        </Field>
        <div className="rounded-xl bg-sand/60 px-4 py-3 ring-1 ring-line" aria-live="polite">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-soft">Profit per sale</p>
          {profit ? (
            <p className={`mt-0.5 font-display text-2xl font-extrabold ${profit.amount > 0 ? "text-brand-light" : "text-red-700"}`}>
              {fmtPrice(profit.amount, currency)} {profit.percent !== null && <span className="text-base">({profit.percent}%)</span>}
            </p>
          ) : (
            <p className="mt-0.5 text-sm text-ink-soft">Enter your cost to see it.</p>
          )}
          <p className="mt-1 text-xs text-ink-soft">Before payment fees, taxes and ads.</p>
        </div>
      </div>
      <Field label="Note to yourself" htmlFor="supplierNote" error={fe.supplierNote}>
        <input id="supplierNote" name="supplierNote" className={inputCls} defaultValue={note ?? ""} maxLength={300} placeholder="e.g. order the blue one, 8–12 days" />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Submit>Save supplier</Submit>
        {url && (
          <a href={url} target="_blank" rel="noopener noreferrer" className="btn-ghost px-5 py-2.5">
            {shop && <BrandLogo id={shop} className="mr-1.5" />}Open supplier page<ArrowUpRight aria-hidden className="ml-1 inline h-4 w-4 align-[-3px]" />
          </a>
        )}
        <Result state={state} />
      </div>
    </form>
  );
}
