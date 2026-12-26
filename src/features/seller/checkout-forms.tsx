"use client";

import { Plus, Trash2 } from "lucide-react";
import { useActionState, useState } from "react";
import { BrandLogo } from "@/components/Brand";
import { checkoutSwitchAction, connectStripeAction, saveCheckoutAction, saveOptionsAction } from "@/app/seller/checkout-actions";
import type { SellerResult } from "@/lib/tenants/access";
import { Field, inputCls, Result, Submit } from "./forms";

type Action = (prev: SellerResult | null, fd: FormData) => Promise<SellerResult>;
type Country = { code: string; name: string };

export function ConnectStripe({ countries, country, started }: { countries: Country[]; country: string; started: boolean }) {
  const [state, action] = useActionState(connectStripeAction as Action, null);
  return (
    <form action={action} className="space-y-3">
      {started ? <input type="hidden" name="country" value={country} /> : (
        <Field label="Country of your business" htmlFor="stripe-country" hint="Stripe can't change this later.">
          <select id="stripe-country" name="country" defaultValue={country} required className={`${inputCls} max-w-xs`}>{countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select>
        </Field>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Submit className="btn-primary px-5 py-3" pendingText="Opening Stripe…"><BrandLogo id="stripe" className="mr-2" />{started ? "Continue at Stripe" : "Connect with Stripe"}</Submit>
        <Result state={state} />
      </div>
    </form>
  );
}

export interface CheckoutValues {
  currency: "EUR" | "USD"; legalName: string; address: string; country: string; registration: string; vatId: string; supportEmail: string;
  shipCountries: string[]; shipPrice: string; shipFreeFrom: string; shipDaysMin: string; shipDaysMax: string; returnsPolicy: string; terms: boolean;
}

export function CheckoutForm({ v, allCountries, shipTo }: { v: CheckoutValues; allCountries: Country[]; shipTo: Country[] }) {
  const [state, action] = useActionState(saveCheckoutAction as Action, null);
  const fe = (!state?.ok && state?.fieldErrors) || {};
  const [to, setTo] = useState(() => new Set(v.shipCountries));
  const eu = shipTo.filter((c) => c.code !== "US").map((c) => c.code);
  const input = (name: keyof CheckoutValues & string, label: string, o: { hint?: string; type?: string; mode?: "decimal" | "numeric"; required?: boolean; max?: number; placeholder?: string } = {}) => (
    <Field label={label} htmlFor={name} error={fe[name]} hint={o.hint}>
      <input id={name} name={name} type={o.type ?? "text"} inputMode={o.mode} defaultValue={String(v[name])} required={o.required ?? true} maxLength={o.max} placeholder={o.placeholder} className={inputCls} />
    </Field>
  );
  return (
    <form action={action} className="space-y-8">
      <fieldset className="space-y-4">
        <legend className="font-display text-lg font-bold">Who is selling</legend>
        <p className="text-sm text-ink-soft">Shoppers see this before they pay. The law requires it.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {input("legalName", "Legal name of your business", { max: 120 })}
          <Field label="Country" htmlFor="country" error={fe.country}>
            <select id="country" name="country" defaultValue={v.country} required className={inputCls}>{allCountries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select>
          </Field>
          {input("registration", "Registration number", { hint: "SIRET, company or tax number", max: 60 })}
          {input("vatId", "VAT number (if you have one)", { required: false, max: 30 })}
        </div>
        <Field label="Address" htmlFor="address" error={fe.address}><textarea id="address" name="address" defaultValue={v.address} rows={2} maxLength={300} required className={inputCls} /></Field>
        {input("supportEmail", "Email for customers", { type: "email", max: 254, hint: "New orders are sent here too." })}
      </fieldset>
      <fieldset className="space-y-4 border-t border-line pt-6">
        <legend className="sr-only">Delivery</legend>
        <h3 className="font-display text-lg font-bold">Delivery</h3>
        <div>
          <p className="mb-2 flex flex-wrap items-center gap-3 text-sm font-semibold">Countries you deliver to
            <button type="button" className="font-normal underline" onClick={() => setTo((s) => new Set([...s, ...eu]))}>All EU</button>
            <button type="button" className="font-normal underline" onClick={() => setTo(new Set())}>None</button>
          </p>
          <div className="grid max-h-56 grid-cols-2 gap-x-4 gap-y-1.5 overflow-y-auto rounded-xl bg-sand/60 p-4 text-sm ring-1 ring-line sm:grid-cols-3" tabIndex={0} role="group" aria-label="Countries you deliver to">
            {shipTo.map((c) => (
              <label key={c.code} className="flex items-center gap-2"><input type="checkbox" name="shipCountries" value={c.code} checked={to.has(c.code)} onChange={(e) => setTo((s) => { const n = new Set(s); if (e.target.checked) n.add(c.code); else n.delete(c.code); return n; })} className="h-4 w-4 accent-[var(--color-brand)]" />{c.name}</label>
            ))}
          </div>
          {fe.shipCountries && <p className="mt-1 text-xs font-medium text-red-700">{fe.shipCountries}</p>}
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Currency of your prices" htmlFor="currency" hint="Products in the other currency keep their own link."><select id="currency" name="currency" defaultValue={v.currency} className={inputCls}><option value="EUR">EUR €</option><option value="USD">USD $</option></select></Field>
          {input("shipPrice", "Delivery price", { mode: "decimal", hint: "Per order. 0 = always free." })}
          {input("shipFreeFrom", "Free delivery from", { mode: "decimal", required: false, hint: "Leave empty for never." })}
        </div>
        <div className="grid max-w-md gap-4 sm:grid-cols-2">
          {input("shipDaysMin", "Fastest (business days)", { mode: "numeric" })}
          {input("shipDaysMax", "Slowest (business days)", { mode: "numeric", hint: "Be honest: count your supplier's time." })}
        </div>
      </fieldset>
      <fieldset className="space-y-4 border-t border-line pt-6">
        <legend className="sr-only">Returns</legend>
        <h3 className="font-display text-lg font-bold">Returns</h3>
        <Field label="Your returns terms" htmlFor="returnsPolicy" error={fe.returnsPolicy} hint="Where to send it back, who pays, and when the money is returned. EU shoppers always have 14 days."><textarea id="returnsPolicy" name="returnsPolicy" defaultValue={v.returnsPolicy} rows={4} maxLength={2000} required className={inputCls} /></Field>
        <label className="flex items-start gap-3 rounded-xl bg-sand/60 p-4 text-sm ring-1 ring-line">
          <input type="checkbox" name="terms" defaultChecked={v.terms} className="mt-0.5 h-4 w-4 accent-[var(--color-brand)]" />
          <span><b>I am the seller.</b> I deliver, handle returns, refunds and taxes, and follow consumer law. My prices include every tax and import duty: my customers never pay extra on delivery.</span>
        </label>
        {fe.terms && <p className="text-xs font-medium text-red-700">{fe.terms}</p>}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3"><Submit>Save</Submit><Result state={state} /></div>
    </form>
  );
}

export function CheckoutSwitch({ on, ready }: { on: boolean; ready: boolean }) {
  const [state, action] = useActionState(checkoutSwitchAction as Action, null);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="on" value={on ? "false" : "true"} />
      {on ? <Submit className="btn-ghost w-full py-2.5">Turn checkout off</Submit> : (
        <button type="submit" disabled={!ready} className="btn-yellow w-full py-3 text-sm disabled:cursor-not-allowed disabled:opacity-50">Turn checkout on</button>
      )}
      {!ready && !on && <p className="text-xs text-ink-soft">Finish the open steps first.</p>}
      <Result state={state} />
    </form>
  );
}

interface OptionValue { label: string; price: string; cost: string; available: boolean }

/** Sizes, colours…: each with its own price and private cost. */
export function OptionsForm({ id, options, currency, price }: { id: string; options: OptionValue[]; currency: string; price: string }) {
  const [state, action] = useActionState(saveOptionsAction as Action, null);
  const [rows, setRows] = useState(() => options.map((o, n) => ({ ...o, key: n })));
  const [next, setNext] = useState(options.length);
  const set = (key: number, v: Partial<OptionValue>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...v } : x)));
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="options" value={JSON.stringify(rows.map(({ label, price, cost, available }) => ({ label, price, cost, available })))} />
      {rows.length === 0 ? <p className="text-sm text-ink-soft">No options: shoppers buy it as it is.</p> : (
        <ul className="space-y-3">
          {rows.map((r, n) => (
            <li key={r.key} className="grid grid-cols-[1fr_1fr_auto] items-end gap-3 rounded-xl bg-sand/50 p-3 ring-1 ring-line sm:grid-cols-[2fr_1fr_1fr_auto_auto]">
              <label className="col-span-3 text-xs font-semibold sm:col-span-1">Option {n + 1}<input value={r.label} onChange={(e) => set(r.key, { label: e.target.value })} maxLength={80} required placeholder="e.g. M / Red" className={`${inputCls} mt-1 font-normal`} /></label>
              <label className="text-xs font-semibold">Price ({currency})<input value={r.price} onChange={(e) => set(r.key, { price: e.target.value })} inputMode="decimal" required className={`${inputCls} mt-1 font-normal`} /></label>
              <label className="text-xs font-semibold">Your cost<input value={r.cost} onChange={(e) => set(r.key, { cost: e.target.value })} inputMode="decimal" className={`${inputCls} mt-1 font-normal`} /></label>
              <label className="flex h-11 items-center gap-2 text-sm"><input type="checkbox" checked={r.available} onChange={(e) => set(r.key, { available: e.target.checked })} className="h-4 w-4 accent-[var(--color-brand)]" />For sale</label>
              <button type="button" onClick={() => setRows((x) => x.filter((y) => y.key !== r.key))} className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-sand" aria-label={`Remove option ${r.label || n + 1}`}><Trash2 aria-hidden className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={rows.length >= 60} onClick={() => { setRows((r) => [...r, { label: "", price, cost: "", available: true, key: next }]); setNext(next + 1); }} className="btn-ghost"><Plus aria-hidden className="mr-1 inline h-4 w-4" />Add an option</button>
        <Submit>Save options</Submit>
        <Result state={state} />
      </div>
    </form>
  );
}
