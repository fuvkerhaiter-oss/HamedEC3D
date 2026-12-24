"use client";

import { useEffect, useRef } from "react";
import type { Look } from "@/lib/club/wardrobe";
import { SHOT, snapshot, type Frame } from "../avatar/snapshots";

/** A small picture of a character, made from the real 3D shape (avatar/snapshots). Fades in when it is ready. */
export function Shot({ look, frame, className = "" }: { look: Look; frame: Frame; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = Object.values(look).join("|");
  const now = useRef(look);
  useEffect(() => {
    now.current = look;
  });
  useEffect(() => (ref.current ? snapshot(now.current, frame, ref.current) : undefined), [key, frame]);
  return <canvas ref={ref} width={SHOT.w} height={SHOT.h} aria-hidden className={`opacity-0 transition-opacity duration-300 data-[ready=true]:opacity-100 ${className}`} />;
}
