"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Tenant controls for a rental with automatic payments: cancel, restart, change card. Dates and amounts come as text. */
export function ManageTrial({ leaseId, token, cancelling, trial, date, price }: { leaseId: string; token: string; cancelling: boolean; trial: boolean; date: string; price: string }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(action: "cancel" | "resume" | "card") {
    setBusy(action);
    setError(null);
    try {
      const res = await fetch("/api/rentals/manage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ leaseId, token, action }) });
      const json = (await res.json().catch(() => ({}))) as { redirectUrl?: string; error?: string };
      if (!res.ok) throw new Error(json.error ?? "Something went wrong. Please try again.");
      if (json.redirectUrl) return window.location.assign(json.redirectUrl);
      setAsking(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    }
    setBusy(null);
  }

  return (
    <div>
      <p className="leading-relaxed text-ink-soft">
        {cancelling
          ? `Cancelled. Your card won't be charged again, and your shop stays open until ${date}.`
          : trial
            ? `You pay nothing until ${date}. Then we charge ${price}, and it renews automatically until you cancel.`
            : `Your next payment is ${price} on ${date}. It renews automatically until you cancel.`}
      </p>
      {asking && !cancelling ? (
        <div className="mt-5 rounded-2xl bg-sand p-5">
          <p className="font-semibold">Cancel this rental?</p>
          <p className="mt-1 text-sm text-ink-soft">{trial ? "You pay nothing." : "No further payments are taken."} Your shop stays open until {date}, then it closes.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" disabled={!!busy} onClick={() => run("cancel")} className="btn-dark px-5 py-2.5 text-sm disabled:opacity-60">{busy === "cancel" ? "Cancelling…" : "Yes, cancel"}</button>
            <button type="button" disabled={!!busy} onClick={() => setAsking(false)} className="btn-outline px-5 py-2.5 text-sm">Keep my shop</button>
          </div>
        </div>
      ) : (
        <div className="mt-5 flex flex-wrap gap-2">
          {cancelling ? (
            <button type="button" disabled={!!busy} onClick={() => run("resume")} className="btn-yellow px-5 py-2.5 text-sm disabled:opacity-60">{busy === "resume" ? "Restarting…" : "Keep my shop after all"}</button>
          ) : (
            <>
              <button type="button" disabled={!!busy} onClick={() => run("card")} className="btn-dark px-5 py-2.5 text-sm disabled:opacity-60">{busy === "card" ? "Opening…" : "Change card or see receipts"}</button>
              <button type="button" disabled={!!busy} onClick={() => setAsking(true)} className="btn-outline px-5 py-2.5 text-sm">{trial ? "Cancel free trial" : "Cancel rental"}</button>
            </>
          )}
        </div>
      )}
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
    </div>
  );
}
