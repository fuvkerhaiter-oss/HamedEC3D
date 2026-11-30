"use client";
/**
 * Full-screen product photo. Tap/click zooms 2.5× at that point, drag pans while zoomed, tap again to zoom out.
 * Esc or the close button closes it; focus returns to the page. Works with touch and mouse (pointer events).
 */
import Image from "next/image";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { canOptimize } from "@/lib/catalog/image";

const SCALE = 2.5;

export function ImageZoom({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const [zoomed, setZoomed] = useState(false);
  const [origin, setOrigin] = useState({ x: 50, y: 50 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number; moved: boolean } | null>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      prev?.focus();
    };
  }, [onClose]);

  const pct = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 };
  };

  return (
    <div role="dialog" aria-modal="true" aria-label={`Photo: ${alt}`} className="fixed inset-0 z-50 bg-ink/95">
      <div
        className={`relative h-full w-full touch-none select-none overflow-hidden ${zoomed ? "cursor-zoom-out" : "cursor-zoom-in"}`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, ox: origin.x, oy: origin.y, moved: false };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || !zoomed) return;
          const r = e.currentTarget.getBoundingClientRect();
          const dx = ((e.clientX - d.x) / r.width) * 100;
          const dy = ((e.clientY - d.y) / r.height) * 100;
          if (Math.abs(dx) + Math.abs(dy) > 1) d.moved = true;
          // Dragging right shows more of the left side: move the zoom origin the other way.
          setOrigin({ x: Math.min(100, Math.max(0, d.ox - dx / (SCALE - 1))), y: Math.min(100, Math.max(0, d.oy - dy / (SCALE - 1))) });
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (d?.moved) return;
          if (zoomed) setZoomed(false);
          else {
            setOrigin(pct(e));
            setZoomed(true);
          }
        }}
      >
        <div className="absolute inset-0 transition-transform duration-200" style={{ transform: zoomed ? `scale(${SCALE})` : "none", transformOrigin: `${origin.x}% ${origin.y}%` }}>
          <Image src={src} alt={alt} fill sizes="100vw" quality={90} unoptimized={!canOptimize(src)} className="object-contain" draggable={false} />
        </div>
      </div>
      <p className="pointer-events-none absolute inset-x-0 bottom-4 text-center text-xs text-cream/70">{zoomed ? "Drag to look around · tap to zoom out" : "Tap the photo to zoom in"}</p>
      <button ref={closeRef} type="button" onClick={onClose} aria-label="Close photo" className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full bg-cream text-ink">
        <X aria-hidden className="h-5 w-5" />
      </button>
    </div>
  );
}
