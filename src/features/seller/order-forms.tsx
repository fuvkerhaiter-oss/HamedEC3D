"use client";

import { Check, Copy } from "lucide-react";
import { useActionState, useState } from "react";
import { orderedAction, refundAction, trackingAction } from "@/app/seller/checkout-actions";
import type { SellerResult } from "@/lib/tenants/access";
import { Field, inputCls, Result, Submit } from "./forms";

type Action = (prev: SellerResult | null, fd: FormData) => Promise<SellerResult>;

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn-ghost" onClick={() => void navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 2000); }, () => {})}>
      {done ? <Check aria-hidden className="mr-1.5 inline h-4 w-4" /> : <Copy aria-hidden className="mr-1.5 inline h-4 w-4" />}
      <span aria-live="polite">{done ? "Copied" : label}</span>
    </button>
  );
}

export function OrderedForm({ id, supplierRef, again }: { id: string; supplierRef: string | null; again: boolean }) {
  const [state, action] = useActionState(orderedAction as Action, null);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <Field label="Supplier's order number (optional)" htmlFor="supplierRef" error={(!state?.ok && state?.fieldErrors?.supplierRef) || undefined}>
        <input id="supplierRef" name="supplierRef" defaultValue={supplierRef ?? ""} maxLength={120} className={inputCls} autoComplete="off" />
      </Field>
      <div className="flex flex-wrap items-center gap-3"><Submit className={again ? "btn-ghost px-5 py-2.5" : "btn-primary px-5 py-2.5"}>{again ? "Save number" : "I ordered it"}</Submit><Result state={state} /></div>
    </form>
  );
}

export function TrackingForm({ id, carrier, number, url, again }: { id: string; carrier: string | null; number: string | null; url: string | null; again: boolean }) {
  const [state, action] = useActionState(trackingAction as Action, null);
  const fe = (!state?.ok && state?.fieldErrors) || {};
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Delivery company" htmlFor="carrier" error={fe.carrier}><input id="carrier" name="carrier" defaultValue={carrier ?? ""} maxLength={60} required className={inputCls} placeholder="e.g. Colissimo, DHL" /></Field>
        <Field label="Tracking number" htmlFor="number" error={fe.number}><input id="number" name="number" defaultValue={number ?? ""} maxLength={80} required className={`${inputCls} font-mono`} autoComplete="off" /></Field>
      </div>
      <Field label="Tracking link (optional)" htmlFor="url" error={fe.url}><input id="url" name="url" defaultValue={url ?? ""} className={inputCls} inputMode="url" placeholder="https://…" /></Field>
      <div className="flex flex-wrap items-center gap-3"><Submit className={again ? "btn-ghost px-5 py-2.5" : "btn-primary px-5 py-2.5"}>{again ? "Change tracking" : "Mark as sent and email the customer"}</Submit><Result state={state} /></div>
    </form>
  );
}

export function RefundForm({ id, left, symbol }: { id: string; left: string; symbol: string }) {
  const [state, action] = useActionState(refundAction as Action, null);
  const [amount, setAmount] = useState(left);
  return (
    <form action={action} className="space-y-3" onSubmit={(e) => { if (!window.confirm(`Send ${symbol}${amount} back to the customer? This can't be undone.`)) e.preventDefault(); }}>
      <input type="hidden" name="id" value={id} />
      <Field label={`Amount (${symbol})`} htmlFor="amount" error={(!state?.ok && state?.fieldErrors?.amount) || undefined} hint={`Up to ${symbol}${left}. It comes out of your balance; you get the matching part of our commission back.`}>
        <input id="amount" name="amount" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" required className={inputCls} />
      </Field>
      <div className="flex flex-wrap items-center gap-3"><Submit className="btn-danger" pendingText="Refunding…">Refund</Submit><Result state={state} /></div>
    </form>
  );
}
