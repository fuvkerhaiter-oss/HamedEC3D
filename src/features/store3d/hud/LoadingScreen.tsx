"use client";

import Image, { getImageProps } from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { useProgress } from "@react-three/drei";
import { PawIcon } from "@/components/PawIcon";
import { prefersTouchControls } from "../input/device";
import { useStoreUi } from "../ui-store";
import { doorProgress } from "./loading-progress";
import entrance from "@/assets/hero/store-first-view.webp";
import entranceTall from "@/assets/home/mall/gate-tall.webp";
import brandLogo from "@/assets/hero/wego-shiiip-logo.webp";

const KEYS: readonly (readonly [string, string])[] = [["W A S D", "walk"], ["Shift", "run"], ["E", "pick up"], ["C", "cart"], ["N", "mall map"]];
const TOUCH_TIPS = [
  "Turn your phone sideways for the widest view.",
  "Left thumb walks. Push to the edge to run.",
  "Drag with your right thumb to look around.",
  "Tap the hand to pick up what is in front of you.",
  "Your cart is one tap away, bottom right.",
];
const noopSubscribe = () => () => {};
const touchSnapshot = () => prefersTouchControls();

/** Longest wait for files that still arrive once the first room is ready. */
const PATIENCE_MS = 4000;
/** The doors swing open and the visitor walks through (globals.css, .vsw-load-leaving). */
const LEAVE_MS = 1900;

// The static screen (while the 3D bundle downloads) and the live one are separate mounts.
// Remember when the shell first appeared so the second mount continues the motion seamlessly.
let shellStartedAt: number | null = null;

/** The entrance hall as it looks from the doors; upright screens get the tall picture. */
function Hall() {
  const common = { alt: "", sizes: "100vw", loading: "eager", fetchPriority: "high" } as const;
  const { props: tall } = getImageProps({ ...common, src: entranceTall });
  const { props: { srcSet, ...rest } } = getImageProps({ ...common, src: entrance });
  return (
    <picture>
      <source media="(max-aspect-ratio: 4/5)" srcSet={tall.srcSet} sizes="100vw" />
      <source srcSet={srcSet} sizes="100vw" />
      {/* eslint-disable-next-line jsx-a11y/alt-text -- alt comes from getImageProps */}
      <img {...rest} className="h-full w-full object-cover" />
    </picture>
  );
}

/** One pane of the front: a door leaf, hinged on its outer side and carrying half of the paw, or a fixed window. */
function Pane({ side }: { side: "start" | "left" | "right" | "end" }) {
  return (
    <div className={`vsw-leaf vsw-leaf-${side}`}>
      <div className="vsw-glass" />
      <div className="vsw-frame" />
      {(side === "left" || side === "right") && <div className="vsw-emblem"><span><PawIcon className="size-[56%]" /></span></div>}
    </div>
  );
}

/**
 * The mall's front doors, with the entrance hall behind them: they open as the store loads, then the visitor walks
 * through into the live 3D view, which starts at the spot the picture was taken from. `progress` null = the 3D
 * program itself is still downloading, doors shut.
 */
function LoadingShell({ progress, leaving = false }: { progress: number | null; leaving?: boolean }) {
  // Read during render: false on the server and on hydration, true only for client-side remounts.
  const [resumeMs] = useState(() => (shellStartedAt === null ? null : performance.now() - shellStartedAt));
  const [tip, setTip] = useState(0);
  // Server/hydration render shows the keyboard; the client switches to touch tips on phones/tablets.
  const touch = useSyncExternalStore(noopSubscribe, touchSnapshot, () => false);

  useEffect(() => {
    shellStartedAt ??= performance.now();
    const id = window.setInterval(() => setTip((t) => (t + 1) % TOUCH_TIPS.length), 3200);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div
      className={`vsw-load fixed inset-0 z-40 overflow-hidden bg-brand-deep text-cream ${leaving ? "vsw-load-leaving pointer-events-none" : ""} ${resumeMs !== null ? "vsw-load-resumed" : ""}`}
      style={{ "--open": (progress ?? 0) / 100 } as CSSProperties}
      aria-hidden={leaving}
    >
      <div className="vsw-load-bg absolute inset-0" style={resumeMs !== null ? { animationDelay: `-${resumeMs}ms` } : undefined}>
        <Hall />
      </div>

      <div className="vsw-doorway" aria-hidden>
        <Pane side="start" />
        <Pane side="end" />
        <div className="vsw-doorlight" />
        <Pane side="left" />
        <Pane side="right" />
      </div>

      <div className="vsw-lintel font-display text-[clamp(1rem,1.7vw,1.7rem)] font-bold tracking-[-0.01em] text-[#e9c27a]">
        <span className="hidden pr-10 text-right sm:block">Happy Family</span>
        <Image src={brandLogo} alt="WEGO SHIIIP" priority sizes="280px" className="vsw-lintel-logo col-start-2" />
        <span className="hidden pl-10 sm:block">Happy Animals</span>
      </div>

      <div className="vsw-step">
        <div
          className="vsw-goldline"
          role="progressbar"
          aria-label="Loading the 3D store"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress ?? undefined}
        >
          <div className={progress === null ? "vsw-goldline-wait" : "vsw-goldline-fill"} />
        </div>
        <div className="mx-auto flex h-full w-full max-w-[100rem] items-center justify-between gap-6 px-5 pb-[env(safe-area-inset-bottom)] sm:px-10">
          <div className="min-w-0">
            <p className="font-display text-[clamp(1.6rem,4.2vw,3.1rem)] font-extrabold leading-none tracking-[-0.035em]">{leaving ? "Come on in." : "Opening the doors"}</p>
            {touch && <p key={tip} className="vsw-tip mt-2 text-sm leading-snug text-cream/80 short:mt-1">{TOUCH_TIPS[tip]}</p>}
          </div>
          {!touch && (
            <ul className="hidden items-center gap-5 text-sm text-cream/80 lg:flex xl:gap-7">
              {KEYS.map(([key, what]) => (
                <li key={key} className="flex items-center gap-2 whitespace-nowrap">
                  <kbd className="rounded-md border border-[#d8a850]/70 border-b-[3px] bg-black/25 px-2 py-1 font-sans text-xs font-bold text-cream">{key}</kbd>
                  {what}
                </li>
              ))}
            </ul>
          )}
          <p className="shrink-0 font-display text-[clamp(2.4rem,6.4vw,4.6rem)] font-extrabold leading-none tracking-[-0.05em] tabular-nums text-amber" aria-hidden>
            {progress === null ? <PawIcon className="vsw-wait-paw size-[0.8em]" /> : <>{progress}<span className="ml-0.5 text-[0.45em] tracking-normal">%</span></>}
          </p>
        </div>
      </div>
    </div>
  );
}

export function LoadingScreen() {
  const { loaded, active } = useProgress();
  const ready = useStoreUi((s) => s.ready);
  const built = useStoreUi((s) => s.built);
  const [open, setOpen] = useState(false);
  const [gone, setGone] = useState(false);
  const best = useRef(0);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    best.current = doorProgress(best.current, loaded, built, open);
    setProgress(best.current);
  }, [loaded, built, open]);

  // Opens once and stays open: products and decorations keep loading while the visitor walks around.
  const waiting = active && !open;
  useEffect(() => {
    if (!ready || open) return;
    const id = window.setTimeout(() => setOpen(true), waiting ? PATIENCE_MS : 250);
    return () => window.clearTimeout(id);
  }, [ready, waiting, open]);
  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => setGone(true), LEAVE_MS);
    return () => window.clearTimeout(id);
  }, [open]);

  if (gone) return <div className="vsw-load hidden" aria-hidden />;
  return <LoadingShell progress={progress} leaving={open} />;
}

/** Version used while the 3D bundle itself downloads (no R3F loader yet). */
export function LoadingScreenStatic() {
  return <LoadingShell progress={null} />;
}
