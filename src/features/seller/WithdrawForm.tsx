"use client";

import { Landmark, CreditCard } from "lucide-react";
import { useActionState, useState } from "react";
import { withdrawAction } from "@/app/seller/checkout-actions";
import type { SellerResult } from "@/lib/tenants/access";
import { Field, inputCls, Result, Submit } from "./forms";

type Action = (prev: SellerResult | null, fd: FormData) => Promise<SellerResult>;
export interface WithdrawTarget { id: string; kind: "bank" | "card"; label: string; instant: boolean }

/** Money from the renter's balance to their bank account or debit card. The server checks every amount again. */
export function WithdrawForm({ currency, symbol, max, min, targets }: { currency: "EUR" | "USD"; symbol: string; max: string; min: string; targets: WithdrawTarget[] }) {
  const [state, action] = useActionState(withdrawAction as Action, null);
  const [amount, setAmount] = useState(max);
  const [to, setTo] = useState(targets[0]?.id ?? "");
  const target = targets.find((t) => t.id === to);
  const fe = (!state?.ok && state?.fieldErrors) || {};
  return (
    <form action={action} className="space-y-5" onSubmit={(e) => { if (!window.confirm(`Withdraw ${symbol}${amount} to ${target?.label ?? "your account"}?`)) e.preventDefault(); }}>
      <input type="hidden" name="currency" value={currency} />
      <Field label={`Amount (${symbol})`} htmlFor="withdraw-amount" error={fe.amount} hint={`Between ${symbol}${min} and ${symbol}${max}.`}>
        <div className="flex gap-2">
          <input id="withdraw-amount" name="amount" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" required className={`${inputCls} flex-1`} />
          <button type="button" onClick={() => setAmount(max)} className="btn-ghost">All of it</button>
        </div>
      </Field>
      <fieldset>
        <legend className="mb-1.5 text-sm font-semibold">Send it to</legend>
        <div className="space-y-2">
          {targets.map((t) => {
            const Icon = t.kind === "card" ? CreditCard : Landmark;
            return (
              <label key={t.id} className={`flex cursor-pointer items-center gap-3 rounded-xl px-4 py-3 text-sm transition has-focus-visible:outline has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink ${t.id === to ? "bg-sand ring-2 ring-ink" : "ring-1 ring-line hover:bg-sand/60"}`}>
                <input type="radio" name="destination" value={t.id} checked={t.id === to} onChange={() => setTo(t.id)} className="h-4 w-4 accent-[var(--color-brand)]" />
                <Icon aria-hidden className="h-5 w-5 text-ink-soft" />
                <span className="font-semibold">{t.label}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {target?.instant && (
        <fieldset className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <legend className="mb-1.5 font-semibold">How fast</legend>
          <label className="flex items-center gap-2"><input type="radio" name="method" value="standard" defaultChecked className="h-4 w-4 accent-[var(--color-brand)]" />In a few days</label>
          <label className="flex items-center gap-2"><input type="radio" name="method" value="instant" className="h-4 w-4 accent-[var(--color-brand)]" />Within minutes</label>
        </fieldset>
      )}
      <Submit className="btn-yellow w-full py-3 text-sm" pendingText="Asking Stripe…">Withdraw</Submit>
      <Result state={state} />
    </form>
  );
}
