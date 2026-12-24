"use client";

/** The mall's lucky wheel as a picture that really spins. Practice only: points are drawn on the server (/api/club). */
import Image from "next/image";
import { useRef, useState } from "react";
import wheel from "@/assets/home/mall/wheel.webp";

// Where the turning disc is in the picture (pixels of wheel.webp).
const W = 1100;
const H = 1383;
const DISC = { x: 549.5, y: 610, r: 432 };
const pc = (n: number, of: number) => `${(n / of) * 100}%`;

export function PracticeWheel({ max }: { max: number }) {
  const [turn, setTurn] = useState(0);
  const [busy, setBusy] = useState(false);
  const [won, setWon] = useState<number | null>(null);
  const timer = useRef(0);
  const spin = () => {
    if (busy) return;
    const n = 1 + Math.floor(Math.random() * max);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setBusy(true);
    setWon(null);
    setTurn((t) => t + 1440 + Math.floor(Math.random() * 360));
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setBusy(false);
      setWon(n);
    }, calm ? 150 : 4300);
  };
  const size = { sizes: "(min-width: 1024px) 620px, 92vw" };
  return (
    <div className="relative">
      <button type="button" onClick={spin} aria-label="Spin the practice wheel" className="group relative block w-full cursor-pointer rounded-[45%_45%_10%_10%] outline-none focus-visible:ring-4 focus-visible:ring-ink">
        <Image src={wheel} alt="" {...size} className="h-auto w-full" />
        <span aria-hidden className="absolute aspect-square overflow-hidden rounded-full motion-reduce:!transition-none" style={{ left: pc(DISC.x - DISC.r, W), top: pc(DISC.y - DISC.r, H), width: pc(DISC.r * 2, W), transform: `rotate(${turn}deg)`, transition: "transform 4.2s cubic-bezier(0.12, 0.7, 0.08, 1)" }}>
          <Image src={wheel} alt="" {...size} className="absolute h-auto max-w-none" style={{ width: pc(W, DISC.r * 2), left: pc(DISC.r - DISC.x, DISC.r * 2), top: pc(DISC.r - DISC.y, DISC.r * 2) }} />
        </span>
      </button>
      <p role="status" className="absolute inset-x-0 bottom-[3%] flex justify-center px-3">
        <span className="rounded-full bg-ink px-5 py-3 text-center font-semibold text-white">
          {busy ? "Round and round…" : won ? `${won} point${won === 1 ? "" : "s"}. That one was practice.` : "Tap the wheel. This one is practice."}
        </span>
      </p>
    </div>
  );
}
