"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { create } from "zustand";
import { startStoreMusic } from "@/features/store3d/music";
import { startMatchmakingEarly } from "@/features/store3d/portal";
import { canRunStore } from "@/features/store3d/StoreClient";
import type { StoreCatalog } from "@/features/store3d/StoreScene";
import { useStoreUi } from "@/features/store3d/ui-store";
import { playWhoosh } from "@/lib/fx/whoosh";

const StoreExperience = dynamic(() => import("@/features/store3d/StoreExperience"), { ssr: false });
const ENTER_EVENT = "mm:enter-store";

/** True from the click until the 3D scene is ready (every enter button then says so). */
const useDoors = create<{ opening: boolean }>(() => ({ opening: false }));

/** A link-styled button that enters the store through the hero (falls back to /store without JS). */
export function EnterStoreButton({ className, children }: { className?: string; children: ReactNode }) {
  const opening = useDoors((s) => s.opening);
  return (
    <a
      href="/store"
      className={className}
      aria-busy={opening || undefined}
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

/** If the live store fails to start here, entering opens /store instead. */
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
 * The way from the homepage into the real 3D store, without a page change. Nothing loads until someone enters
 * (tests/e2e/perf.spec.ts); then the scene loads behind the hero, grows to full screen and the camera flies in.
 * Must sit in an element marked `data-portal` (the hero's stage), which is lifted above the page meanwhile.
 */
export function StorePortal({ catalog }: { catalog: StoreCatalog }) {
  const router = useRouter();
  const wrap = useRef<HTMLDivElement>(null);
  const restore = useRef<(() => void) | null>(null);
  const [load, setLoad] = useState(false);
  const [failed, setFailed] = useState(false);
  const flew = useRef(false);
  const ready = useStoreUi((s) => s.ready);
  const opening = useDoors((s) => s.opening);

  /** Lift the hero above the header and stop the page scrolling while the store is open. */
  const lift = useCallback(() => {
    const stage = wrap.current?.closest<HTMLElement>("[data-portal]");
    if (!stage) return;
    const prev = { z: stage.style.zIndex, overflow: document.documentElement.style.overflow };
    stage.style.zIndex = "70";
    document.documentElement.style.overflow = "hidden";
    restore.current = () => {
      stage.style.zIndex = prev.z;
      document.documentElement.style.overflow = prev.overflow;
    };
  }, []);

  const enter = useCallback(() => {
    if (load) return;
    if (failed || !canRunStore()) return router.push("/store");
    playWhoosh();
    startMatchmakingEarly();
    startStoreMusic(); // inside the click: allowed to start audio
    flew.current = false;
    setLoad(true);
    useDoors.setState({ opening: true });
  }, [load, failed, router]);

  // The scene is ready: fly in (on a computer one more click then captures the mouse).
  useEffect(() => {
    if (!load || !ready || flew.current) return;
    flew.current = true;
    useDoors.setState({ opening: false });
    lift();
    useStoreUi.setState({
      onLeave: () => {
        const s = useStoreUi.getState();
        s.releaseLock();
        s.setLocked(false);
        s.setStage("preview");
        restore.current?.();
        restore.current = null;
        setLoad(false); // frees the graphics card; models stay in the browser's cache
      },
    });
    useStoreUi.getState().setStage("entering");
  }, [load, ready, lift]);

  useEffect(() => {
    const onEnter = () => enter();
    window.addEventListener(ENTER_EVENT, onEnter);
    return () => window.removeEventListener(ENTER_EVENT, onEnter);
  }, [enter]);

  useEffect(() => () => {
    restore.current?.();
    useDoors.setState({ opening: false });
  }, []);

  return (
    <div ref={wrap} className="absolute inset-0">
      {load && !failed && (
        <LiveBoundary
          onError={() => {
            setFailed(true);
            useDoors.setState({ opening: false });
            router.push("/store");
          }}
        >
          <StoreExperience catalog={catalog} embedded />
        </LiveBoundary>
      )}
      <p role="status" className={`pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex justify-center px-4 transition duration-300 ${opening ? "opacity-100" : "translate-y-4 opacity-0"}`}>
        {opening && (
          <span className="flex items-center gap-3 rounded-full bg-ink py-3 pl-4 pr-6 font-semibold text-white shadow-2xl">
            <span aria-hidden className="h-5 w-5 animate-spin rounded-full border-2 border-amber/30 border-t-amber" />
            Opening the doors…
          </span>
        )}
      </p>
    </div>
  );
}
