"use client";

import Link from "@/components/SmartLink";
import { useEffect, useId, useState } from "react";
import { useCart } from "@/features/cart/cart-store";

/** One request per page load, shared by every notice on the page. null = not known yet. */
let pending: Promise<boolean> | null = null;
function fetchOpen(): Promise<boolean> {
  pending ??= fetch("/api/checkout/status")
    .then((r) => (r.ok ? r.json() : { open: true }))
    .then((j: { open?: boolean }) => j.open !== false)
    .catch(() => true); // network hiccup: don't scare shoppers with a closed notice
  return pending;
}

/** Same sentence as lib/launch/signups.ts CONSENT_TEXT (stored with the address). */
const CONSENT = "Email me once when online ordering opens at WEGO SHIIIP. I can unsubscribe at any time.";

/**
 * Shown while online ordering is closed (no shipping set up yet, legal pages incomplete, payments off): shoppers can
 * still browse and fill their cart, but learn it before they reach the checkout instead of at the last step, and can
 * ask for one email when ordering opens (explicit consent, double opt-in, see lib/launch/signups.ts).
 */
export function OrderingNotice({ className = "", source = "other", productSlug }: { className?: string; source?: "product" | "cart" | "other"; productSlug?: string }) {
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    fetchOpen().then((v) => alive && setOpen(v));
    return () => {
      alive = false;
    };
  }, []);
  if (open !== false) return null;
  return (
    <div role="status" className={`rounded-2xl bg-amber/20 px-4 py-3 text-sm leading-snug text-ink ring-1 ring-amber/50 ${className}`}>
      <p><b>Online ordering opens soon.</b> You can already browse and save items in your cart: they&apos;ll be waiting for you when we open.</p>
      <NotifyMeForm source={source} productSlug={productSlug} />
    </div>
  );
}

function NotifyMeForm({ source, productSlug }: { source: "product" | "cart" | "other"; productSlug?: string }) {
  const market = useCart((s) => s.market);
  const id = useId();
  const [state, setState] = useState<"idle" | "open" | "sending" | "done">("idle");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  if (state === "idle") {
    return (
      <button type="button" onClick={() => setState("open")} className="mt-2 font-semibold underline underline-offset-2">
        Notify me when ordering opens
      </button>
    );
  }
  if (state === "done") return <p className="mt-2 font-medium">{message}</p>;
  return (
    <form
      className="mt-3 space-y-2"
      aria-label="Notify me when ordering opens"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setError("");
        setState("sending");
        try {
          const res = await fetch("/api/notify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: f.get("email"), consent: f.get("consent") === "on", market: market === "US" ? "US" : "EU", productSlug, source, website: f.get("website") ?? "" }),
          });
          const json = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
          if (res.ok) {
            setMessage(json.message ?? "Thanks!");
            setState("done");
          } else {
            setError(json.error ?? "Something went wrong.");
            setState("open");
          }
        } catch {
          setError("Network problem. Please try again.");
          setState("open");
        }
      }}
    >
      <label htmlFor={`${id}-email`} className="block font-medium">Your email</label>
      <div className="flex gap-2">
        <input id={`${id}-email`} name="email" type="email" required autoComplete="email" maxLength={254} className="min-w-0 flex-1 rounded-lg border border-line bg-white px-3 py-2 text-sm" />
        <button disabled={state === "sending"} className="btn-dark shrink-0 px-4 py-2 text-sm">{state === "sending" ? "Sending…" : "Notify me"}</button>
      </div>
      <label className="flex items-start gap-2">
        <input type="checkbox" name="consent" required className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{CONSENT} <Link href="/pages/privacy" className="underline">Privacy</Link></span>
      </label>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      {error && <p role="alert" className="font-medium text-red-700">{error}</p>}
    </form>
  );
}
