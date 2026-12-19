"use client";

import dynamic from "next/dynamic";
import Image, { type StaticImageData } from "next/image";
import { Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { startStoreMusic } from "@/features/store3d/music";
import { startMatchmakingEarly } from "@/features/store3d/portal";
import { multiplayerEnabled } from "@/features/store3d/multiplayer/rooms";
import { canRunStore } from "@/features/store3d/StoreClient";
import type { StoreCatalog } from "@/features/store3d/StoreScene";
import { useStoreUi } from "@/features/store3d/ui-store";
import { playWhoosh } from "@/lib/fx/whoosh";

const StoreExperience = dynamic(() => import("@/features/store3d/StoreExperience"), { ssr: false });
const ENTER_EVENT = "mm:enter-store";

/** A link-styled button that enters the store through the hero (falls back to /store without JS). */
export function EnterStoreButton({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <a
      href="/store"
      className={className}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // new tab etc.
        e.preventDefault();
        window.dispatchEvent(new Event(ENTER_EVENT));
      }}
    >
      {children}
    </a>
  );
}

/** If the live store fails in the hero, keep the still picture (entering then opens /store). */
class LiveBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    this.props.onError();
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * Homepage hero = the door to the real 3D store. Shows a picture at once; the live scene loads on click. Click → woosh, the frame grows to full screen while
 * the 3D camera flies down the aisle into the shopper's eyes, and play starts in place: no page change, no
 * loading screen. The visitor's shared room is picked during the flight.
 */
export function StorePortal({ image, catalog }: { image: StaticImageData; catalog: StoreCatalog }) {
  const router = useRouter();
  const wrap = useRef<HTMLDivElement>(null);
  const restore = useRef<(() => void) | null>(null);
  const [load, setLoad] = useState(false);
  const [failed, setFailed] = useState(false);
  const [clickedEarly, setClickedEarly] = useState(false); // clicked before the live scene was ready
  const flewEarly = useRef(false);
  const ready = useStoreUi((s) => s.ready);
  const stage = useStoreUi((s) => s.stage);
  const preview = !load || stage === "preview";
  const pending = clickedEarly && !ready;

  // No background preload: the 3D store (models + three.js) downloads only after "Enter the 3D store" (perf budget:
  // desktop home ≤ 3 MB, tests/e2e/perf.spec.ts). The hero shows the still image until then.

  /** Lift the hero frame out of the page's stacking/masking so the store can cover the whole screen. */
  const detach = useCallback(() => {
    const slot = wrap.current?.parentElement;
    const section = slot?.closest("section");
    if (!slot || !section) return;
    const prev = { mask: slot.style.maskImage, wmask: slot.style.webkitMaskImage, z: slot.style.zIndex, iso: section.style.isolation, overflow: document.documentElement.style.overflow };
    slot.style.maskImage = slot.style.webkitMaskImage = "none";
    slot.style.zIndex = "auto";
    section.style.isolation = "auto";
    document.documentElement.style.overflow = "hidden";
    restore.current = () => {
      slot.style.maskImage = prev.mask;
      slot.style.webkitMaskImage = prev.wmask;
      slot.style.zIndex = prev.z;
      section.style.isolation = prev.iso;
      document.documentElement.style.overflow = prev.overflow;
    };
  }, []);

  const fly = useCallback(
    (inGesture: boolean) => {
      detach();
      const ui = useStoreUi.getState();
      // Desktop: mouse capture is only allowed inside the click, so request it now; it holds through the flight.
      if (inGesture && !ui.touchMode) ui.requestLock();
      useStoreUi.setState({
        onLeave: () => {
          const s = useStoreUi.getState();
          s.releaseLock();
          s.setLocked(false);
          s.setStage("preview");
          restore.current?.();
          restore.current = null;
        },
      });
      ui.setStage("entering");
    },
    [detach],
  );

  const enter = useCallback(() => {
    if (load && stage !== "preview") return;
    if (failed || !canRunStore()) return router.push("/store");
    playWhoosh();
    startMatchmakingEarly();
    startStoreMusic(); // inside the click: allowed to start audio
    if (load && ready) return fly(true);
    setLoad(true);
    setClickedEarly(true);
  }, [load, stage, failed, ready, fly, router]);

  // Clicked early: fly in as soon as the scene is ready (desktop then needs one click to capture the mouse).
  useEffect(() => {
    if (!clickedEarly || !ready || flewEarly.current) return;
    flewEarly.current = true;
    fly(false);
  }, [clickedEarly, ready, fly]);

  useEffect(() => {
    const onEnter = () => enter();
    window.addEventListener(ENTER_EVENT, onEnter);
    return () => window.removeEventListener(ENTER_EVENT, onEnter);
  }, [enter]);

  useEffect(() => () => restore.current?.(), []);

  return (
    <div ref={wrap} className="relative h-full w-full">
      <span className="vsw-hero-bg absolute inset-0">
        <Image src={image} alt="" fill priority sizes="(min-width: 1024px) 56vw, 100vw" className="object-cover object-[28%_60%]" />
      </span>

      {load && !failed && (
        <LiveBoundary onError={() => setFailed(true)}>
          <StoreExperience catalog={catalog} embedded />
        </LiveBoundary>
      )}

      {preview && (
        <button
          type="button"
          onClick={enter}
          className="vsw-portal group absolute inset-0 z-10 block cursor-pointer text-left outline-none"
        >
          {/* Accessible name = this + the visible caption below (no aria-label, which would hide the caption). */}
          <span className="sr-only">Enter the 3D store: </span>
          <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 bg-linear-to-t from-ink/60 to-transparent" />
          <span className="absolute bottom-4 left-4 right-4 flex sm:bottom-7 sm:left-7 sm:right-7">
            <span className="flex items-center gap-3 rounded-full bg-white p-2 pr-5 text-ink shadow-[0_12px_32px_-8px_rgb(0_0_0/0.55)] transition duration-300 group-hover:bg-amber group-focus-visible:bg-amber sm:gap-4 sm:p-2.5 sm:pr-7">
              <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink text-amber transition duration-300 group-hover:scale-105 sm:h-14 sm:w-14">
                {pending
                  ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-amber/30 border-t-amber" />
                  : <Play className="ml-0.5 h-5 w-5 sm:h-6 sm:w-6" fill="currentColor" />}
              </span>
              <span className="min-w-0">
                <span className="block font-display text-lg leading-tight sm:text-xl">{pending ? "Opening the doors…" : "Step inside"}</span>
                <span className="block text-[13px] leading-snug text-ink-soft group-hover:text-ink group-focus-visible:text-ink">{multiplayerEnabled() ? "Join a room with up to 10 shoppers" : "Walk the aisles in your browser"}</span>
              </span>
            </span>
          </span>
        </button>
      )}
    </div>
  );
}
