"use client";

import { useEffect, useState } from "react";

/** One request per page load, shared by every notice on the page. null = not known yet. */
let pending: Promise<boolean> | null = null;
function fetchOpen(): Promise<boolean> {
  pending ??= fetch("/api/checkout/status")
    .then((r) => (r.ok ? r.json() : { open: true }))
    .then((j: { open?: boolean }) => j.open !== false)
    .catch(() => true); // network hiccup: don't scare shoppers with a closed notice
  return pending;
}

/**
 * Shown while online ordering is closed (no shipping set up yet, legal pages incomplete, payments off): shoppers can
 * still browse and fill their cart, but learn it before they reach the checkout instead of at the last step.
 */
export function OrderingNotice({ className = "" }: { className?: string }) {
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
    <p role="status" className={`rounded-2xl bg-amber/20 px-4 py-3 text-sm leading-snug text-ink ring-1 ring-amber/50 ${className}`}>
      <b>Online ordering opens soon.</b> You can already browse and save items in your cart: they&apos;ll be waiting for you when we open.
    </p>
  );
}
