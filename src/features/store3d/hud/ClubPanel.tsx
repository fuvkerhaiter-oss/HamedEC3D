"use client";

import { useEffect, useRef } from "react";
import { ClubBoard } from "@/features/club/ClubBoard";
import { useStoreUi } from "../ui-store";

/** The rewards club inside the store (R, the rewards board, or the pause menu). */
export function ClubPanel({ onClose }: { onClose: (resume: boolean) => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      // The sign-in window sits on top of this panel: Escape closes that one first.
      if (e.key === "Escape" && !document.querySelector("[data-auth-modal]")) onClose(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-30 flex overflow-y-auto overscroll-contain bg-ink/50 p-3 backdrop-blur-sm sm:p-4" role="dialog" aria-modal="true" aria-labelledby="club-title">
      <div className="m-auto w-full max-w-3xl rounded-3xl bg-cream p-4 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 id="club-title" className="font-display text-2xl sm:text-3xl">Rewards club</h2>
          <button ref={close} type="button" onClick={() => onClose(true)} className="min-h-11 rounded-full px-5 text-sm font-semibold ring-1 ring-line hover:bg-sand">Back to the store</button>
        </div>
        <ClubBoard
          compact
          onWardrobe={(tab) => {
            onClose(false);
            useStoreUi.getState().openAvatarPicker(true, tab);
          }}
        />
      </div>
    </div>
  );
}
