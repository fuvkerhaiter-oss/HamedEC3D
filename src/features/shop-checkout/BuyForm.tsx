"use client";

import { Lock, Minus, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { BrandName } from "@/components/Brand";
import { fmtPrice } from "@/features/rentals/format";
import { resizedImageUrl } from "@/lib/catalog/image";
import { MAX_LINES, MAX_QUANTITY, totalsOf } from "@/lib/tenants/checkout/rules";

export interface BuyProduct {
  id: string;
  title: string;
  description: string | null;
  price: number;
  imageUrl: string | null;
  options: { id: string; label: string; price: number; available: boolean }[];
}

/** What to buy, where to, and what it costs. The server works out every price again before the payment page opens. */
export function BuyForm({ products, firstId, currency, countries, ship, brand, days }: {
  products: BuyProduct[];
  firstId: string;
  currency: "EUR" | "USD";
  countries: { code: string; name: string }[];
  ship: { price: number; freeFrom: number | null };
  brand: string;
  days: string;
}) {
  const firstOption = (p: BuyProduct) => (p.options.filter((o) => o.available).length === 1 ? p.options.find((o) => o.available)!.id : "");
  // One entry per product: its chosen option and how many (0 = not in the order).
  const [chosen, setChosen] = useState<Record<string, { option: string; quantity: number }>>(() => Object.fromEntries(products.map((p) => [p.id, { option: firstOption(p), quantity: p.id === firstId ? 1 : 0 }])));
  const [country, setCountry] = useState(countries.length === 1 ? countries[0]!.code : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const back = () => setBusy(false); // coming back from the payment page with the browser's Back button
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);

  const set = (id: string, v: Partial<{ option: string; quantity: number }>) => setChosen((c) => ({ ...c, [id]: { ...c[id]!, ...v } }));
  const lines = products.flatMap((p) => {
    const c = chosen[p.id]!;
    const option = p.options.find((o) => o.id === c.option) ?? null;
    return c.quantity > 0 ? [{ p, option, quantity: c.quantity, unitPrice: option?.price ?? p.price }] : [];
  });
  const totals = lines.length ? totalsOf(lines, ship) : null;
  const undecided = lines.find((l) => l.p.options.length && !l.option);
  const ordered = [...products].sort((a, b) => Number(b.id === firstId) - Number(a.id === firstId));

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (undecided) return setError(`Choose an option for “${undecided.p.title}”.`);
    if (!country) return setError("Choose the country to deliver to.");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/shop-checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ country, lines: lines.map((l) => ({ productId: l.p.id, optionId: l.option?.id ?? null, quantity: l.quantity })) }) });
      const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !body.url) throw new Error(body.error ?? "Something went wrong. Nothing was charged.");
      window.location.assign(body.url);
    } catch (err) {
      setError(err instanceof TypeError ? "No connection. Check your internet and try again." : (err as Error).message);
      setBusy(false);
    }
  }

  const row = (p: BuyProduct, big: boolean) => {
    const c = chosen[p.id]!;
    const option = p.options.find((o) => o.id === c.option);
    const soldOut = p.options.length > 0 && !p.options.some((o) => o.available);
    return (
      <li key={p.id} className={big ? "grid gap-6 pb-8 sm:grid-cols-[minmax(0,17rem)_1fr]" : "flex gap-4 py-5"}>
        <div className={`shrink-0 overflow-hidden bg-sand ${big ? "aspect-square rounded-3xl" : "h-20 w-20 rounded-2xl"}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {p.imageUrl ? <img src={resizedImageUrl(p.imageUrl, big ? 640 : 256)} alt={big ? p.title : ""} loading={big ? "eager" : "lazy"} className="h-full w-full object-cover" /> : <span className="flex h-full items-center justify-center p-2 text-center text-xs text-ink-soft">{p.title}</span>}
        </div>
        <div className="min-w-0 flex-1">
          {big ? <h1 className="font-display text-4xl font-extrabold leading-[0.95] tracking-[-0.03em] sm:text-5xl">{p.title}</h1> : <h3 className="font-semibold leading-snug">{p.title}</h3>}
          <p className={big ? "mt-3 font-display text-3xl font-extrabold" : "mt-0.5 text-sm"}>{!option && new Set(p.options.filter((o) => o.available).map((o) => o.price)).size > 1 && "from "}{fmtPrice(option?.price ?? p.price, currency)}</p>
          {big && p.description && <p className="mt-4 max-h-52 overflow-y-auto whitespace-pre-line text-sm leading-relaxed text-ink-soft" tabIndex={0}>{p.description}</p>}
          <div className={`flex flex-wrap items-end gap-3 ${big ? "mt-6" : "mt-2"}`}>
            {p.options.length > 0 && (big || c.quantity > 0) && (
              <label className="text-sm font-semibold">
                Option
                <select value={c.option} onChange={(e) => { set(p.id, { option: e.target.value }); setError(null); }} className="admin-input mt-1 block min-w-44 font-normal">
                  <option value="">Choose…</option>
                  {p.options.map((o) => <option key={o.id} value={o.id} disabled={!o.available}>{o.label}{o.price !== p.price ? ` · ${fmtPrice(o.price, currency)}` : ""}{o.available ? "" : " (sold out)"}</option>)}
                </select>
              </label>
            )}
            {soldOut ? <span className="text-sm text-ink-soft">Sold out</span> : c.quantity === 0 ? (
              <button type="button" disabled={lines.length >= MAX_LINES} onClick={() => set(p.id, { quantity: 1 })} className="btn-ghost">Add</button>
            ) : (
              <span className="inline-flex items-center rounded-full ring-1 ring-line">
                <button type="button" onClick={() => set(p.id, { quantity: c.quantity - 1 })} aria-label={`One less: ${p.title}`} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-sand"><Minus aria-hidden className="h-4 w-4" /></button>
                <span className="w-7 text-center font-semibold tabular-nums" aria-live="polite" aria-label={`Quantity ${c.quantity}`}>{c.quantity}</span>
                <button type="button" disabled={c.quantity >= MAX_QUANTITY} onClick={() => set(p.id, { quantity: c.quantity + 1 })} aria-label={`One more: ${p.title}`} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-sand disabled:opacity-40"><Plus aria-hidden className="h-4 w-4" /></button>
              </span>
            )}
          </div>
        </div>
      </li>
    );
  };

  return (
    <form onSubmit={pay} className="grid gap-x-14 gap-y-10 lg:grid-cols-[1fr_22rem]">
      <div>
        <ul>{row(ordered[0]!, true)}</ul>
        {ordered.length > 1 && (
          <section aria-labelledby="more-title" className="border-t border-line pt-6">
            <h2 id="more-title" className="font-display text-2xl font-bold">More from {brand}</h2>
            <p className="mt-1 text-sm text-ink-soft">Add them to the same order and pay for delivery once.</p>
            <ul className="mt-2 divide-y divide-line">{ordered.slice(1).map((p) => row(p, false))}</ul>
          </section>
        )}
      </div>
      <aside className="h-fit rounded-3xl bg-brand-deep p-6 text-white lg:sticky lg:top-28">
        <h2 className="font-display text-2xl font-bold">Your order</h2>
        <label className="mt-5 block text-sm font-semibold" htmlFor="country">Deliver to</label>
        <select id="country" value={country} onChange={(e) => { setCountry(e.target.value); setError(null); }} className="admin-input mt-1 w-full text-ink">
          <option value="">Choose a country</option>
          {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
        {totals ? (
          <dl className="mt-6 space-y-2 text-sm">
            {lines.map((l) => (
              <div key={l.p.id} className="flex justify-between gap-4"><dt className="text-white/80">{l.quantity} × {l.p.title}{l.option ? `, ${l.option.label}` : ""}</dt><dd className="shrink-0 tabular-nums">{fmtPrice(l.unitPrice * l.quantity, currency)}</dd></div>
            ))}
            <div className="flex justify-between gap-4"><dt className="text-white/80">Delivery, {days}</dt><dd className="tabular-nums">{totals.shipping ? fmtPrice(totals.shipping, currency) : "Free"}</dd></div>
            <div className="flex items-baseline justify-between gap-4 border-t border-white/20 pt-3"><dt className="font-semibold">Total<span className="block text-xs font-normal text-white/65">Taxes included</span></dt><dd className="font-display text-3xl font-extrabold tabular-nums text-amber">{fmtPrice(totals.total, currency)}</dd></div>
          </dl>
        ) : <p className="mt-6 text-sm text-white/80">Nothing chosen yet.</p>}
        {totals && ship.freeFrom !== null && totals.shipping > 0 && <p className="mt-3 text-sm text-amber">Free delivery from {fmtPrice(ship.freeFrom, currency)}.</p>}
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
        <button type="submit" disabled={busy || !totals} className="btn-yellow mt-5 w-full py-4 disabled:opacity-50">
          <Lock aria-hidden className="mr-2 inline h-4 w-4" />{busy ? "Opening secure payment…" : "Continue to payment"}
        </button>
        <p className="mt-3 text-center text-xs text-white/75">Secure payment by <BrandName id="stripe" />. You enter your address and card there.</p>
      </aside>
    </form>
  );
}
