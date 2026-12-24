"use client";
import dynamic from "next/dynamic";
import { Rotate3d } from "lucide-react";

/** three.js is only downloaded when someone opens the 3D view. */
export const ModelViewer = dynamic(() => import("./ModelViewer"), { ssr: false, loading: () => <p role="status" className="absolute inset-0 grid place-items-center bg-sand text-sm text-ink-soft">Loading the 3D view…</p> });

export function ModelButton({ on, onClick, className = "" }: { on: boolean; onClick: () => void; className?: string }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold text-white shadow-lg transition hover:bg-brand ${className}`}>
      <Rotate3d aria-hidden className="h-5 w-5 text-amber" strokeWidth={2} />
      <span>{on ? <>Back to the photos</> : <>Turn it around<span className="short:sr-only"> in 3D</span></>}</span>
    </button>
  );
}
