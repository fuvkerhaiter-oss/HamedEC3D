"use client";

import { Lock } from "lucide-react";
import Link from "@/components/SmartLink";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { PricedCart } from "@/lib/cart/pricing";
import { EU_COUNTRIES, HOME_COUNTRY, MARKETS, type MarketId } from "@/lib/markets";
import { formatMoney, type Money } from "@/lib/money";
import { US_STATES } from "@/lib/shipping/address";
import type { ShippingOption } from "@/lib/shipping/quote";
import { useCart } from "@/features/cart/cart-store";
import { useAuthStore } from "@/features/auth/auth-store";
import { offText } from "@/features/club/format";
import { useClub } from "@/features/club/club-store";
import type { CustomerAddress } from "@/lib/account/addresses";
import { pointsForOrder } from "@/lib/club/program";
import { track } from "@/features/analytics/track";

const FIELD = "mt-1 w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-ink outline-none transition focus:border-ink focus:ring-2 focus:ring-amber/40";
const LABEL = "block text-sm font-medium";

const noopSubscribe = () => () => {};

interface Quote { cart: PricedCart; options: ShippingOption[]; selectedMethodId: string }

function countryNames(only: readonly string[] | null): { code: string; name: string }[] {
  const dn = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
  const all = [...EU_COUNTRIES, "US"];
  return (only ? all.filter((c) => only.includes(c)) : all).map((code) => ({ code, name: dn?.of(code) ?? code })).sort((a, b) => a.name.localeCompare(b.name));
}

/** One idempotency key per cart content: resubmitting (double click, back from the payment page) reuses the same order. */
function checkoutKey(cartKey: string): string {
  try {
    const saved = JSON.parse(sessionStorage.getItem("mm.checkoutKey") ?? "null") as { cartKey: string; key: string } | null;
    if (saved?.cartKey === cartKey) return saved.key;
    const key = crypto.randomUUID();
    sessionStorage.setItem("mm.checkoutKey", JSON.stringify({ cartKey, key }));
    return key;
  } catch {
    return crypto.randomUUID();
  }
}

/** `shippable`: destinations the server can quote (null = unknown, offer every market country). */
export function CheckoutForm({ unavailable, cancelled, shippable = null }: { unavailable: string | null; cancelled: boolean; shippable?: string[] | null }) {
  const user = useAuthStore((s) => s.user);
  const lines = useCart((s) => s.lines);
  const cartMarket = useCart((s) => s.market);
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false); // cart lives in localStorage
  const countries = useMemo(() => countryNames(shippable), [shippable]);
  const billingCountries = useMemo(() => countryNames(null), []);
  const preferred = cartMarket === "US" ? "US" : HOME_COUNTRY;
  const [country, setCountry] = useState(() => (!shippable || shippable.includes(preferred) ? preferred : (countries[0]?.code ?? preferred)));
  const [region, setRegion] = useState("");
  const [coupon, setCoupon] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<string | undefined>();
  const [methodId, setMethodId] = useState<string | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [doneKey, setDoneKey] = useState<string | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [billingSame, setBillingSame] = useState(true);
  const [billCountry, setBillCountry] = useState(cartMarket === "US" ? "US" : HOME_COUNTRY);
  const [billRegion, setBillRegion] = useState("");
  // Signed-in customers: their saved addresses, their club vouchers and the points this order brings.
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [saved, setSaved] = useState<CustomerAddress | null>(null);
  const club = useClub((s) => s.data);
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    void useClub.getState().load();
    const ctrl = new AbortController();
    fetch("/api/account/addresses", { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : { addresses: [] }))
      .then((j: { addresses: CustomerAddress[] }) => setAddresses(j.addresses.filter((a) => countries.some((c) => c.code === a.country))))
      .catch(() => {}); // the form still works by hand
    return () => ctrl.abort();
  }, [userId, countries]);
  const mine = userId ? addresses : [];
  const fillAddress = (a: CustomerAddress | null) => {
    setSaved(a);
    if (!a) return;
    setCountry(a.country);
    setRegion(a.region ?? "");
  };


  const market: MarketId = country === "US" ? "US" : "EU";
  const locale = MARKETS[market].locale;
  const fmt = (m: Money) => formatMoney(m, locale);
  const currency = MARKETS[market].currency;
  const vouchers = userId ? (club?.status?.vouchers ?? []).filter((v) => !v.currency || v.currency === currency) : [];
  const applyCode = (code: string) => {
    setCouponError(null);
    setCoupon(code);
    setAppliedCoupon(code.trim() || undefined);
  };

  const hasLines = hydrated && lines.length > 0;
  useEffect(() => {
    if (hasLines) track("checkout_start");
  }, [hasLines]);

  // Keep the header currency switch in line with the destination.
  useEffect(() => {
    if (hydrated && cartMarket !== market) useCart.getState().setMarket(market);
  }, [hydrated, market, cartMarket]);

  const quoteKey = JSON.stringify({ lines, country, region: region || undefined, couponCode: appliedCoupon, shippingMethodId: methodId });
  const loadingQuote = hydrated && lines.length > 0 && !unavailable && doneKey !== quoteKey;

  useEffect(() => {
    if (!hydrated || lines.length === 0 || unavailable) return;
    const ctrl = new AbortController();
    fetch("/api/checkout/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: quoteKey, signal: ctrl.signal })
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) {
          // A rejected discount code shouldn't block checkout: drop it and re-quote without it.
          if (appliedCoupon && r.status === 422) {
            setCouponError(json.error ?? "This code can't be used.");
            setAppliedCoupon(undefined);
            return;
          }
          setQuote(null);
          setQuoteError(json.error ?? "Could not calculate your total.");
        } else {
          setQuote(json as Quote);
          setQuoteError(null);
          if (json.selectedMethodId !== methodId) setMethodId(json.selectedMethodId);
        }
        setDoneKey(quoteKey);
      })
      .catch((e: unknown) => {
        if ((e as Error).name === "AbortError") return;
        setQuoteError("Network problem. Check your connection and try again.");
        setDoneKey(quoteKey);
      });
    return () => ctrl.abort();
  }, [hydrated, lines.length, quoteKey, appliedCoupon, methodId, unavailable]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting || !quote) return;
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? "");
    setSubmitting(true);
    setSubmitError(null);
    try {
      const r = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lines,
          email: get("email"),
          shipTo: {
            fullName: get("fullName"), line1: get("line1"), line2: get("line2"), city: get("city"),
            region: region || undefined, postalCode: get("postalCode"), country, phone: get("phone"),
          },
          billTo: billingSame ? undefined : {
            fullName: get("b_fullName"), line1: get("b_line1"), line2: get("b_line2"), city: get("b_city"),
            region: billRegion || undefined, postalCode: get("b_postalCode"), country: billCountry,
          },
          shippingMethodId: methodId,
          couponCode: appliedCoupon,
          customerNote: get("note"),
          idempotencyKey: checkoutKey(JSON.stringify({ lines, country, appliedCoupon, methodId })),
          acceptTerms: f.get("terms") === "on",
        }),
      });
      const json = await r.json();
      if (!r.ok || !json.redirectUrl) throw new Error(json.error ?? "Something went wrong. You have not been charged.");
      track("payment_start");
      window.location.assign(json.redirectUrl);
    } catch (err) {
      setSubmitError((err as Error).message);
      setSubmitting(false);
    }
  }

  // Same sum as the server: products after the discount, delivery not counted.
  const earns = quote && userId && club?.program.enabled ? pointsForOrder(club.program, quote.cart.subtotal.amount - quote.cart.discount.amount, club.status?.bonusBps, Math.max(0, ...club.events.filter((e) => e.kind === "event" && e.phase === "open").map((e) => e.pointsBps ?? 0)) || undefined) : 0;

  if (!hydrated) return <div className="h-96" aria-busy />;

  if (lines.length === 0) {
    return (
      <div className="rounded-3xl bg-white/70 p-10 text-center">
        <h2 className="font-display text-2xl">Your cart is empty</h2>
        <p className="mt-2 text-ink-soft">Add a few products first.</p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/catalog" className="rounded-full bg-ink px-6 py-3 font-medium text-cream">Browse the catalog</Link>
          <Link href="/store" className="rounded-full border border-ink px-6 py-3 font-medium">Enter the 3D store</Link>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-8 lg:grid-cols-[1fr_400px]">
      <div className="space-y-6 sm:space-y-8">
        {/* Phones: the summary sits below the long form, so show the running total up front with a jump link. */}
        <a href="#order-summary" className="flex items-center justify-between rounded-2xl bg-ink px-4 py-3 text-cream shadow-card lg:hidden">
          <span className="text-sm">{lines.length} item{lines.length === 1 ? "" : "s"} · <span className="underline underline-offset-2">View summary</span></span>
          <span className="font-display text-lg tabular-nums">{quote ? fmt(quote.cart.total) : loadingQuote ? "…" : ""}</span>
        </a>
        {cancelled && (
          <p role="status" className="rounded-2xl bg-amber/20 px-4 py-3 text-sm">Payment was cancelled. You have not been charged; your cart is still here.</p>
        )}
        {unavailable && (
          unavailable === "Checkout is coming soon." ? (
            <p role="status" className="rounded-2xl bg-amber/20 px-4 py-3 text-sm font-medium text-ink">
              Checkout is coming soon.
            </p>
          ) : (
            <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800">
              Checkout is temporarily unavailable. {unavailable}
            </p>
          )
        )}

        <section className="rounded-3xl bg-white/70 p-5 shadow-card sm:p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl">Contact</h2>
            {!user && (
              <button
                type="button"
                onClick={() => useAuthStore.getState().openAuth("welcome")}
                className="-my-2 py-2 text-xs font-semibold text-ink underline decoration-amber decoration-2 underline-offset-2 hover:text-amber"
              >
                Sign in to use saved details
              </button>
            )}
          </div>
          <label className="mt-4 block">
            <span className={LABEL}>Email</span>
            <input key={user?.email || "guest"} name="email" type="email" required autoComplete="email" defaultValue={user?.email || ""} className={FIELD} />
            <span className="mt-1 block text-xs text-ink-soft">For your order confirmation and tracking.</span>
          </label>
        </section>

        <section className="rounded-3xl bg-white/70 p-5 shadow-card sm:p-6">
          <h2 className="font-display text-xl">Delivery address</h2>
          {mine.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Your saved addresses">
              {mine.map((a) => (
                <button key={a.id} type="button" aria-pressed={saved?.id === a.id} onClick={() => fillAddress(a)} className={`rounded-2xl border px-4 py-2.5 text-left text-sm transition ${saved?.id === a.id ? "border-ink bg-sand/40" : "border-line bg-white hover:border-ink"}`}>
                  <span className="block font-semibold">{a.fullName}{a.isDefault && <span className="ml-2 text-xs font-normal text-ink-soft">default</span>}</span>
                  <span className="block text-ink-soft">{a.line1}, {a.postalCode} {a.city}</span>
                </button>
              ))}
              {saved && <button type="button" onClick={() => fillAddress(null)} className="px-2 py-2.5 text-sm font-medium underline underline-offset-4">Another address</button>}
            </div>
          )}
          <div key={saved?.id ?? "new"} className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="sm:col-span-2">
              <span className={LABEL}>Country</span>
              <select value={country} onChange={(e) => { setCountry(e.target.value); setRegion(""); }} autoComplete="country" className={FIELD}>
                {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
              {shippable && <span className="mt-1 block text-xs text-ink-soft">Only countries we currently deliver to are listed.</span>}
            </label>
            <label className="sm:col-span-2"><span className={LABEL}>Full name</span><input name="fullName" required minLength={2} autoComplete="name" defaultValue={saved?.fullName} className={FIELD} /></label>
            <label className="sm:col-span-2"><span className={LABEL}>Address</span><input name="line1" required minLength={3} autoComplete="address-line1" defaultValue={saved?.line1} className={FIELD} /></label>
            <label className="sm:col-span-2"><span className={LABEL}>Apartment, suite, etc. <span className="font-normal text-ink-soft">(optional)</span></span><input name="line2" autoComplete="address-line2" defaultValue={saved?.line2 ?? ""} className={FIELD} /></label>
            <label><span className={LABEL}>Postal code</span><input name="postalCode" required autoComplete="postal-code" defaultValue={saved?.postalCode} className={FIELD} /></label>
            <label><span className={LABEL}>City</span><input name="city" required autoComplete="address-level2" defaultValue={saved?.city} className={FIELD} /></label>
            {country === "US" && (
              <label>
                <span className={LABEL}>State</span>
                <select value={region} onChange={(e) => setRegion(e.target.value)} required autoComplete="address-level1" className={FIELD}>
                  <option value="">Select…</option>
                  {US_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
            )}
            <label className={country === "US" ? "" : "sm:col-span-2"}><span className={LABEL}>Phone <span className="font-normal text-ink-soft">(for the courier, optional)</span></span><input name="phone" type="tel" autoComplete="tel" defaultValue={saved?.phone ?? ""} className={FIELD} /></label>
          </div>
        </section>

        <section className="rounded-3xl bg-white/70 p-5 shadow-card sm:p-6">
          <h2 className="font-display text-xl">Billing address</h2>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={billingSame} onChange={(e) => setBillingSame(e.target.checked)} className="h-4 w-4" />
            Same as delivery address
          </label>
          {!billingSame && (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="sm:col-span-2">
                <span className={LABEL}>Country</span>
                <select value={billCountry} onChange={(e) => { setBillCountry(e.target.value); setBillRegion(""); }} autoComplete="billing country" className={FIELD}>
                  {billingCountries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                </select>
              </label>
              <label className="sm:col-span-2"><span className={LABEL}>Full name</span><input name="b_fullName" required minLength={2} autoComplete="billing name" className={FIELD} /></label>
              <label className="sm:col-span-2"><span className={LABEL}>Address</span><input name="b_line1" required minLength={3} autoComplete="billing address-line1" className={FIELD} /></label>
              <label className="sm:col-span-2"><span className={LABEL}>Apartment, suite, etc. <span className="font-normal text-ink-soft">(optional)</span></span><input name="b_line2" autoComplete="billing address-line2" className={FIELD} /></label>
              <label><span className={LABEL}>Postal code</span><input name="b_postalCode" required autoComplete="billing postal-code" className={FIELD} /></label>
              <label><span className={LABEL}>City</span><input name="b_city" required autoComplete="billing address-level2" className={FIELD} /></label>
              {billCountry === "US" && (
                <label>
                  <span className={LABEL}>State</span>
                  <select value={billRegion} onChange={(e) => setBillRegion(e.target.value)} required autoComplete="billing address-level1" className={FIELD}>
                    <option value="">Select…</option>
                    {US_STATES.map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                </label>
              )}
            </div>
          )}
        </section>

        <section className="rounded-3xl bg-white/70 p-5 shadow-card sm:p-6">
          <h2 className="font-display text-xl">Shipping method</h2>
          {quote?.options.length ? (
            <div className="mt-4 space-y-2" role="radiogroup">
              {quote.options.map((o) => (
                <label key={o.methodId} className={`flex cursor-pointer items-center justify-between gap-4 rounded-xl border px-4 py-3 transition ${methodId === o.methodId ? "border-ink bg-sand/40" : "border-line"}`}>
                  <span className="flex items-center gap-3">
                    <input type="radio" name="shipping" checked={methodId === o.methodId} onChange={() => { setMethodId(o.methodId); track("shipping_select"); }} />
                    <span>
                      <span className="font-medium">{o.name}</span>
                      {o.minDays != null && o.maxDays != null && <span className="block text-xs text-ink-soft">Estimated {o.minDays}–{o.maxDays} business days after dispatch (estimate, not guaranteed)</span>}
                    </span>
                  </span>
                  <span className="font-medium tabular-nums">{o.isFree ? "Free" : fmt(o.amount)}</span>
                </label>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-sm text-ink-soft">{loadingQuote ? "Calculating…" : "Choose your country to see delivery options."}</p>
          )}
        </section>

        <section className="rounded-3xl bg-white/70 p-5 shadow-card sm:p-6">
          <label className="block">
            <span className={LABEL}>Note for your order <span className="font-normal text-ink-soft">(optional)</span></span>
            <textarea name="note" maxLength={1000} rows={2} className={FIELD} />
          </label>
        </section>
      </div>

      <aside id="order-summary" className="h-fit scroll-mt-28 space-y-4 rounded-3xl bg-white/80 p-5 shadow-card sm:p-6 lg:sticky lg:top-24">
        <h2 className="font-display text-xl">Order summary</h2>
        {quote ? (
          <ul className="divide-y divide-line text-sm">
            {quote.cart.lines.map((l) => (
              <li key={l.variantId} className="flex justify-between gap-3 py-2">
                <span>{l.quantity} × {l.productName}{l.variantName && l.variantName !== "Default" ? ` · ${l.variantName}` : ""}</span>
                <span className="tabular-nums">{fmt(l.lineTotal)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-soft">{loadingQuote ? "Calculating your total…" : `${lines.length} item(s)`}</p>
        )}

        <div className="flex gap-2">
          <input value={coupon} onChange={(e) => setCoupon(e.target.value)} placeholder="Discount code" maxLength={40} aria-label="Discount code" className={`${FIELD} mt-0`} />
          <button type="button" onClick={() => applyCode(coupon)} className="shrink-0 rounded-xl border border-ink px-4 text-sm font-medium">Apply</button>
        </div>
        {vouchers.length > 0 && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Your vouchers">
            {vouchers.map((v) => (
              <button key={v.code} type="button" aria-pressed={appliedCoupon === v.code} onClick={() => applyCode(appliedCoupon === v.code ? "" : v.code)} className={`rounded-full border px-3.5 py-2 text-xs font-semibold transition ${appliedCoupon === v.code ? "border-ink bg-ink text-cream" : "border-line bg-white hover:border-ink"}`}>
                {offText(v)}{v.minSubtotal && v.currency ? ` from ${formatMoney({ amount: v.minSubtotal, currency: v.currency }, locale)}` : ""}
              </button>
            ))}
          </div>
        )}
        {couponError && <p role="alert" className="text-xs text-red-700">{couponError}</p>}
        {appliedCoupon && quote && quote.cart.discount.amount > 0 && <p className="text-xs text-emerald-700">Code {appliedCoupon} applied.</p>}

        {quote && (
          <dl className="space-y-1.5 text-sm">
            <div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular-nums">{fmt(quote.cart.subtotal)}</dd></div>
            {quote.cart.discount.amount > 0 && <div className="flex justify-between text-emerald-700"><dt>Discount</dt><dd className="tabular-nums">−{fmt(quote.cart.discount)}</dd></div>}
            <div className="flex justify-between"><dt>Shipping</dt><dd className="tabular-nums">{quote.cart.shipping.amount === 0 ? "Free" : fmt(quote.cart.shipping)}</dd></div>
            <div className="flex justify-between text-ink-soft"><dt>{quote.cart.taxMode === "inclusive" ? "Incl. VAT" : "Sales tax"}</dt><dd className="tabular-nums">{fmt(quote.cart.tax)}</dd></div>
            <div className="flex items-end justify-between border-t border-line pt-3"><dt className="font-medium">Total</dt><dd className="font-display text-2xl tabular-nums">{fmt(quote.cart.total)}</dd></div>
          </dl>
        )}

        {quote && earns > 0 && (
          <p className="rounded-xl bg-amber/20 px-3 py-2 text-sm">
            {club?.status ? <>This order brings you <strong>{earns} points</strong>, free to spend {club.program.holdDays ? `${club.program.holdDays} days after you pay` : "right away"}.</> : <>Club members get <strong>{earns} points</strong> for this order. <Link href="/club" target="_blank" className="underline">Join for free</Link> before you pay.</>}
          </p>
        )}

        {quoteError && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{quoteError}</p>}

        <label className="flex items-start gap-3 text-sm leading-relaxed">
          <input type="checkbox" name="terms" required className="mt-0.5 h-5 w-5 shrink-0 accent-ink" />
          <span>
            I accept the <Link href="/pages/terms" target="_blank" className="underline">Terms of Sale</Link> and have read the{" "}
            <Link href="/pages/privacy" target="_blank" className="underline">Privacy Policy</Link> and{" "}
            <Link href="/pages/returns" target="_blank" className="underline">Returns policy</Link>.
          </span>
        </label>

        {submitError && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{submitError}</p>}

        <button
          type="submit"
          disabled={!quote || !!quoteError || loadingQuote || submitting || !!unavailable}
          className="min-h-14 w-full rounded-full bg-ink py-4 text-base font-semibold text-cream transition hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-40"
        >
          {submitting ? "Opening secure payment…" : quote ? `Pay ${fmt(quote.cart.total)}` : "Pay"}
        </button>
        <p className="flex items-center justify-center gap-1.5 text-center text-xs text-ink-soft"><Lock aria-hidden className="h-3.5 w-3.5 shrink-0" strokeWidth={2} /> You&apos;ll pay on a secure payment page. Card details never touch our servers.</p>
      </aside>
    </form>
  );
}
