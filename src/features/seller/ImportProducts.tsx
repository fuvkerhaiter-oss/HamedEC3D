"use client";

import { BrandLogo, BrandText } from "@/components/Brand";
import { ArrowRight, Download as DownloadIcon, FileSpreadsheet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { fmtPrice } from "@/features/rentals/format";
import { CSV_EXAMPLE, CSV_MAX_BYTES, CsvError, readProductCsv } from "@/lib/tenants/import/csv";
import { readShopifyOptions, readShopifyStore, StoreError, storeHost } from "@/lib/tenants/import/shopify";
import type { ImportItem } from "@/lib/tenants/import/item";
import { profitOf } from "@/lib/tenants/profit";
import { Field, inputCls } from "./forms";
import { Panel, Pill } from "./ui";

const never = () => () => {};

type Source = "shopify" | "file";
interface Found {
  items: ImportItem[];
  from: string;
  currency: "EUR" | "USD" | null;
  cut: boolean;
  /** Set for a Shopify store: where to read the sizes of the ticked products. */
  shopify?: { host: string; country: string | null };
}

/**
 * Import page: read the renter's Shopify store or product file (all in the browser), let them tick what goes on the
 * shelves, then save. Photos are copied afterwards on the products page (PhotoCopier).
 */
export function ImportProducts({ known, count, max, defaultCurrency, hasDefaultLink, withOptions }: { /** The shop may sell with checkout: sizes and colours are imported too. */ withOptions: boolean; known: string[]; count: number; max: number; defaultCurrency: "EUR" | "USD"; hasDefaultLink: boolean }) {
  const [source, setSource] = useState<Source>("shopify");
  const ready = useSyncExternalStore(never, () => true, () => false);
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [linkStore, setLinkStore] = useState("");
  const [shopify, setShopify] = useState<Found | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  // A Shopify file has no product addresses: they are made from the store's address as it is typed.
  const csv = useMemo(() => {
    if (!file) return null;
    try {
      return { ...readProductCsv(file.text, storeHost(linkStore)), error: null };
    } catch (e) {
      return { items: [], shopify: false, cut: false, error: e instanceof CsvError ? e.message : "We couldn't read this file. Is it a CSV file?" };
    }
  }, [file, linkStore]);

  async function readStore(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const store = String(new FormData(e.currentTarget).get("store") ?? "");
    setError(null);
    setBusy(true);
    try {
      const r = await readShopifyStore(store);
      setShopify({ items: r.items, from: r.host, currency: r.currency, cut: r.cut, shopify: { host: r.host, country: r.country } });
    } catch (err) {
      setShopify(null);
      setError(err instanceof StoreError ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function readFile(f: File) {
    setError(null);
    setFile(null);
    if (f.size > CSV_MAX_BYTES) return setError("This file is larger than 8 MB. Export fewer products at once.");
    if (/\.(xlsx?|numbers|ods|pdf|zip)$/i.test(f.name)) return setError("This isn't a CSV file. In Excel or Google Sheets, save it as CSV first.");
    setFile({ name: f.name, text: await f.text() });
  }

  const found: Found | null = source === "shopify" ? shopify : csv && !csv.error ? { items: csv.items, from: file!.name, currency: null, cut: csv.cut } : null;
  const problem = error ?? (source === "file" ? csv?.error : null);

  return (
    <div className="space-y-6">
      <Panel title="Where are your products now?">
        <div role="tablist" aria-label="Import from" className="grid gap-2 sm:grid-cols-2">
          {([
            ["shopify", "My Shopify store", "Reads your products directly"],
            ["file", "A product file (CSV)", "From Shopify or a spreadsheet"],
          ] as const).map(([id, label, hint]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={source === id}
              aria-controls="import-source"
              onClick={() => {
                setSource(id);
                setError(null);
              }}
              className={`flex items-center gap-3 rounded-2xl px-4 py-3.5 text-left ring-1 transition ${source === id ? "bg-ink text-white ring-ink" : "ring-line hover:bg-sand/60"}`}
            >
              {id === "shopify" ? <BrandLogo id="shopify" size={40} /> : <span aria-hidden className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] ${source === id ? "bg-white/15" : "bg-sand"}`}><FileSpreadsheet className="h-5 w-5" /></span>}
              <span>
                <span className="block font-semibold">{label}</span>
                <span className={`block text-sm ${source === id ? "text-white/75" : "text-ink-soft"}`}>{hint}</span>
              </span>
            </button>
          ))}
        </div>

        <div role="tabpanel" id="import-source" aria-labelledby={`tab-${source}`} className="mt-5">
          {source === "shopify" ? (
            <form onSubmit={readStore} className="space-y-3">
              <Field label="Your store's Shopify address" htmlFor="store" hint="It ends in .myshopify.com. In Shopify, open Settings → Domains to find it. No password or app needed.">
                <div className="flex flex-wrap gap-2">
                  <input id="store" name="store" className={`${inputCls} min-w-56 flex-1`} placeholder="mybrand.myshopify.com" autoComplete="off" autoCapitalize="none" spellCheck={false} inputMode="url" maxLength={300} required />
                  <button type="submit" disabled={busy || !ready} className="btn-primary px-5 py-2.5">{busy ? "Reading your store…" : "Find my products"}</button>
                </div>
              </Field>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <input ref={picker} type="file" accept=".csv,text/csv,text/plain" className="hidden" aria-label="Product file" onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void readFile(f);
                }} />
                <button type="button" onClick={() => picker.current?.click()} className="btn-primary px-5 py-2.5">{file ? "Choose another file" : "Choose a file"}</button>
                {file && <span className="text-sm font-semibold">{file.name}</span>}
                <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(`\uFEFF${CSV_EXAMPLE}`)}`} download="wego-shiiip-products-example.csv" className="inline-flex items-center gap-1.5 text-sm font-semibold underline">
                  <DownloadIcon aria-hidden className="h-4 w-4" />
                  Example file
                </a>
              </div>
              <p className="text-sm text-ink-soft"><BrandText>In Shopify: Products → Export → CSV. For any other shop, fill in our example file in Excel or Google Sheets. It can also hold your supplier links and costs.</BrandText></p>
              {csv?.shopify && (
                <Field label="Your store's Shopify address" htmlFor="linkStore" hint={storeHost(linkStore) ? "Buy buttons open each product's page in your store." : "The file has no product addresses. With your store's address, each Buy button opens the right product."}>
                  <input id="linkStore" value={linkStore} onChange={(e) => setLinkStore(e.target.value)} className={inputCls} placeholder="mybrand.myshopify.com" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={300} />
                </Field>
              )}
            </div>
          )}
          {problem && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200">{problem}</p>}
        </div>
      </Panel>

      {found && <Choose key={`${source}:${found.from}:${found.items.length}`} found={found} known={known} count={count} max={max} defaultCurrency={defaultCurrency} hasDefaultLink={hasDefaultLink} withOptions={withOptions} />}
    </div>
  );
}

function Choose({ found, known, count, max, defaultCurrency, hasDefaultLink, withOptions }: { withOptions: boolean; found: Found; known: string[]; count: number; max: number; defaultCurrency: "EUR" | "USD"; hasDefaultLink: boolean }) {
  const router = useRouter();
  const mine = useMemo(() => new Set(known), [known]);
  const room = Math.max(0, max - count);
  const [ticked, setTicked] = useState<Set<string>>(() => {
    // Ready to go: products already in the shop (to refresh them), then new ones while there is room.
    const s = new Set<string>();
    let left = room;
    for (const i of found.items) {
      if (i.problem || i.note || s.size >= max) continue;
      if (mine.has(i.key)) s.add(i.key);
      else if (left > 0) {
        s.add(i.key);
        left--;
      }
    }
    return s;
  });
  const [currency, setCurrency] = useState<"EUR" | "USD">(found.currency ?? defaultCurrency);
  const [publish, setPublish] = useState(true);
  const [rights, setRights] = useState(false);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const picked = found.items.filter((i) => ticked.has(i.key));
  const fresh = picked.filter((i) => !mine.has(i.key)).length;
  const tooMany = fresh > room;
  const noLink = !hasDefaultLink && picked.some((i) => !i.link);
  const shown = q.trim() ? found.items.filter((i) => i.title.toLowerCase().includes(q.trim().toLowerCase())) : found.items;
  const usable = shown.filter((i) => !i.problem);
  const allOn = usable.length > 0 && usable.every((i) => ticked.has(i.key));

  const toggle = (keys: string[], on: boolean) =>
    setTicked((old) => {
      const s = new Set(old);
      for (const k of keys) if (on) s.add(k); else s.delete(k);
      return s;
    });

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const from = found.shopify;
      const sizes = withOptions && from ? await readShopifyOptions(from.host, from.country, picked.map((i) => i.key.replace(/^handle:/, ""))) : null;
      const optionsOf = (i: ImportItem) => (withOptions ? (sizes?.get(i.key.replace(/^handle:/, "")) ?? i.options) : undefined);
      const res = await fetch("/api/seller/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currency, publish, rights, items: picked.map((i) => ({ key: i.key, title: i.title, description: i.description, price: i.price, link: i.link, image: i.image, supplierUrl: i.supplierUrl, cost: i.cost, options: optionsOf(i) })) }),
      });
      const body = (await res.json().catch(() => ({}))) as { created?: number; updated?: number; noRoom?: number; error?: string };
      if (!res.ok) throw new Error(body.error ?? "Something went wrong. Nothing was changed.");
      router.push(`/seller/products?imported=${body.created ?? 0}&updated=${body.updated ?? 0}${body.noRoom ? `&noroom=${body.noRoom}` : ""}`);
    } catch (e) {
      setError(e instanceof TypeError ? "No connection. Check your internet and try again." : (e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Panel
      pad={false}
      title={`${found.items.length} product${found.items.length === 1 ? "" : "s"} found`}
      description={<>From <b>{found.from}</b>. Tick the ones to put in your shop: {room === 0 ? "your shelves are full, so you can only refresh products you already have" : `you have room for ${room} more`}.{found.cut && " We show the first ones only; import a file to pick from all of them."}</>}
      actions={found.items.length > 8 ? <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search the products found" className={`${inputCls} w-44`} /> : undefined}
    >
      <label className="flex cursor-pointer items-center gap-3 border-b border-line bg-sand/50 px-5 py-2.5 text-sm font-semibold">
        <input type="checkbox" checked={allOn} disabled={!usable.length} onChange={(e) => toggle(usable.map((i) => i.key), e.target.checked)} className="h-4 w-4 accent-[var(--color-brand)]" />
        {allOn ? "Untick all" : "Tick all"}
        <span className="ml-auto font-normal tabular-nums text-ink-soft">{picked.length} ticked</span>
      </label>
      <ul className="max-h-[32rem] divide-y divide-line overflow-y-auto" tabIndex={0} aria-label="Products found">
        {shown.map((i) => {
          const profit = i.price === null ? null : profitOf(i.price, i.cost);
          return (
            <li key={i.key}>
              <label className={`flex items-center gap-4 px-5 py-3 ${i.problem ? "opacity-60" : "cursor-pointer hover:bg-sand/40"}`}>
                <input type="checkbox" disabled={!!i.problem} checked={ticked.has(i.key)} onChange={(e) => toggle([i.key], e.target.checked)} className="h-4 w-4 shrink-0 accent-[var(--color-brand)]" />
                <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-sand text-[10px] text-ink-soft ring-1 ring-line">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {i.image ? <img src={thumb(i.image)} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" /> : "No photo"}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{i.title || "(no name)"}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-ink-soft">
                    {i.price !== null && <b className="text-ink">{fmtPrice(i.price, currency)}</b>}
                    {profit && <span>{fmtPrice(profit.amount, currency)} profit</span>}
                    {i.problem ? <Pill tone="red">{i.problem}</Pill> : i.note ? <Pill tone="amber">{i.note}</Pill> : null}
                    {mine.has(i.key) && <Pill tone="green">In your shop: will be refreshed</Pill>}
                  </span>
                </span>
              </label>
            </li>
          );
        })}
        {!shown.length && <li className="px-5 py-8 text-center text-sm text-ink-soft">Nothing found for “{q}”.</li>}
      </ul>
      <div className="space-y-4 border-t border-line p-5">
        {!found.currency && (
          <Field label="The prices in this file are in" htmlFor="import-currency">
            <select id="import-currency" value={currency} onChange={(e) => setCurrency(e.target.value as "EUR" | "USD")} className={`${inputCls} max-w-44`}>
              <option value="EUR">EUR €</option>
              <option value="USD">USD $</option>
            </select>
          </Field>
        )}
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--color-brand)]" />
          <span><b>Put new products on my shelves right away.</b> <span className="text-ink-soft">Untick to look at them first as drafts.</span></span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--color-brand)]" />
          <span><b>I sell these products, and I may show their photos and texts here.</b></span>
        </label>
        {noLink && <p className="rounded-xl bg-amber/15 px-4 py-3 text-sm">Some of these have no Buy link. They will show on your shelves, but shoppers can&apos;t buy them until you add one.</p>}
        {tooMany && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200">You ticked {fresh} new products, but there is room for {room}. Untick {fresh - room}.</p>}
        {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200">{error}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={save} disabled={busy || !picked.length || tooMany || !rights} className="btn-yellow px-6 py-3 text-sm disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? "Importing…" : `Import ${picked.length} product${picked.length === 1 ? "" : "s"}`}
            {!busy && <ArrowRight aria-hidden className="ml-1.5 inline h-4 w-4 align-[-3px]" />}
          </button>
          {!rights && picked.length > 0 && <span className="text-sm text-ink-soft">Tick the box above to confirm the products are yours.</span>}
        </div>
      </div>
    </Panel>
  );
}

/** Shopify's file servers make small versions themselves; other photos load as they are. */
function thumb(url: string): string {
  const u = new URL(url);
  if (u.hostname === "cdn.shopify.com") u.searchParams.set("width", "120");
  return u.href;
}
