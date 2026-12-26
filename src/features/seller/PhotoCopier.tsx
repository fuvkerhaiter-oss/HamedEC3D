"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

const AT_ONCE = 3;
type Waiting = { id: string; title: string };

/**
 * Copies the photos of imported products, a few at a time, as soon as the products page opens. Closing the page only
 * pauses it: the photos stay on the waiting list and go on at the next visit.
 */
export function PhotoCopier({ waiting }: { waiting: Waiting[] }) {
  const router = useRouter();
  const [total, setTotal] = useState(waiting.length);
  const [done, setDone] = useState(0);
  const [failed, setFailed] = useState<(Waiting & { error: string; retry: boolean })[]>([]);
  const [running, setRunning] = useState(false);
  const started = useRef(false);

  const run = useCallback(
    async (list: Waiting[]) => {
      setTotal(list.length);
      setDone(0);
      setFailed([]);
      setRunning(true);
      const queue = [...list];
      const worker = async () => {
        for (let p = queue.shift(); p; p = queue.shift()) {
          let error: string | null = null;
          let retry = true;
          try {
            const res = await fetch("/api/seller/import/photo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productId: p.id }) });
            if (!res.ok) {
              const b = (await res.json().catch(() => ({}))) as { error?: string; retry?: boolean };
              error = b.error ?? "The photo couldn't be copied.";
              retry = b.retry ?? true;
            }
          } catch {
            error = "No connection.";
          }
          const { id, title } = p;
          if (error) setFailed((f) => [...f, { id, title, error: error!, retry }]);
          setDone((n) => n + 1);
        }
      };
      await Promise.all(Array.from({ length: AT_ONCE }, worker));
      setRunning(false);
      router.refresh();
    },
    [router],
  );

  useEffect(() => {
    if (started.current || !waiting.length) return;
    started.current = true;
    void run(waiting);
  }, [run, waiting]);

  if (!running && !failed.length) return null;
  const again = failed.filter((f) => f.retry);
  return (
    <div className="mb-4 rounded-2xl bg-white px-5 py-4 text-sm ring-1 ring-line shadow-card">
      {running ? (
        <>
          <p role="status" className="font-semibold">Copying your photos: {done} of {total}</p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-sand">
            <div className="h-full rounded-full bg-brand-light transition-all" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
          </div>
          <p className="mt-2 text-ink-soft">Keep this page open. If you leave, the rest is copied the next time you come back.</p>
        </>
      ) : (
        <>
          <p role="alert" className="font-semibold">{failed.length} photo{failed.length === 1 ? "" : "s"} couldn&apos;t be copied</p>
          <ul className="mt-1 max-h-40 space-y-0.5 overflow-y-auto text-ink-soft">
            {failed.map((f) => (
              <li key={f.id}><b className="text-ink">{f.title}</b>: {f.error}{!f.retry && " Open the product to add a photo yourself."}</li>
            ))}
          </ul>
          {again.length > 0 && <button type="button" onClick={() => void run(again)} className="btn-ghost mt-3">Try again</button>}
        </>
      )}
    </div>
  );
}
