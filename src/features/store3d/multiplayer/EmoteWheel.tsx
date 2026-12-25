"use client";

/**
 * All dances in one row. Opened with G or the button (touch): a number key, a tap, or the mouse wheel and E start one.
 * Number keys work without opening it. Dances that aren't open yet show what they need.
 */
import { Lock, Music4 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useClub } from "@/features/club/club-store";
import { isOpen, pointsFor, type DanceId } from "@/lib/club/wardrobe";
import { emoteDef, EMOTES } from "./emotes";
import { triggerEmote, useNet } from "./net";
import { useStoreUi } from "../ui-store";
import { Shot } from "../wardrobe/Shot";
import { startDance, useEarned, useProgram } from "../wardrobe/wearing";

/** Someone who presses "stop" just as the dance ends by itself wants to stop, not to open the dances. */
const AFTER_DANCE_MS = 400;

export function EmoteWheel() {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState(0);
  const dancing = useNet((s) => s.myEmote);
  const look = useNet((s) => s.me.look);
  const stage = useStoreUi((s) => s.stage);
  const walking = useStoreUi((s) => s.locked);
  const touch = useStoreUi((s) => s.touchMode);
  const earned = useEarned();
  const program = useProgram();
  const row = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const now = useRef({ open, pick });
  useEffect(() => {
    now.current = { open, pick };
    if (open) row.current?.children[pick]?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [open, pick]);

  // From when on a press means "open the dances": a moment after the button has been seen to say so.
  const opensFrom = useRef(0);
  useEffect(() => {
    if (dancing) return;
    opensFrom.current = Infinity;
    let id = requestAnimationFrame(() => {
      id = requestAnimationFrame((t) => (opensFrom.current = t + AFTER_DANCE_MS));
    });
    return () => cancelAnimationFrame(id);
  }, [dancing]);
  const press = useCallback((at: number) => {
    if (useNet.getState().myEmote) triggerEmote(null);
    else if (now.current.open) setOpen(false);
    else if (at >= opensFrom.current) setOpen(true);
  }, []);

  // Phones: the row lies over the cart button, so a tap beside it puts it away.
  useEffect(() => {
    if (!open || !touch) return;
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", away, { capture: true });
    return () => window.removeEventListener("pointerdown", away, { capture: true });
  }, [open, touch]);

  const start = (id: DanceId) => {
    if (startDance(id)) setOpen(false);
  };
  useEffect(() => {
    const ready = () => {
      const s = useStoreUi.getState();
      return s.stage === "play" && s.locked && !s.inspect;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !ready() || (e.target as HTMLElement | null)?.closest?.("input, textarea")) return;
      const n = now.current;
      const by = EMOTES.find((x) => x.code && (e.code === x.code || e.code === x.code.replace("Digit", "Numpad")));
      if (by) {
        if (startDance(by.id)) setOpen(false);
      } else if (e.code === "KeyG") {
        press(e.timeStamp);
      } else if (n.open && (e.code === "KeyE" || e.code === "Enter")) {
        e.stopImmediatePropagation(); // E means this dance, not the thing in front of the shopper
        e.preventDefault();
        if (startDance(EMOTES[n.pick]!.id)) setOpen(false);
      }
    };
    const onWheel = (e: WheelEvent) => {
      if (now.current.open && ready()) setPick((p) => (p + (e.deltaY > 0 ? 1 : EMOTES.length - 1)) % EMOTES.length);
    };
    window.addEventListener("keydown", onKey, { capture: true });
    window.addEventListener("wheel", onWheel, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKey, { capture: true });
      window.removeEventListener("wheel", onWheel);
    };
  }, [press]);
  const member = useClub((s) => !!s.data?.status);

  // Only while walking: the entrance and pause menus have their own buttons in this place.
  if (stage !== "play" || !walking) return null;
  return (
    <div ref={root} className="pointer-events-none fixed inset-x-0 z-30 flex flex-col items-center gap-2.5 px-3" style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 1rem)" }}>
      {open && (
        <div className="pointer-events-auto max-w-full rounded-3xl bg-[#0a2419]/90 p-3 text-white shadow-2xl ring-1 ring-[#caa04c]/60 backdrop-blur-md">
          <p className="px-1 pb-2 text-xs text-white/80">
            {touch ? "Tap a dance. Walking ends it." : "Number key, or mouse wheel and E. Walking ends the dance."}
            {!member && " Club points open the pro dances."}
          </p>
          <div ref={row} role="menu" aria-label="Dances" className="flex gap-1.5 overflow-x-auto overscroll-contain [scrollbar-width:none]">
            {EMOTES.map((em, i) => {
              const opened = isOpen(em, earned, program);
              return (
                <button
                  key={em.id}
                  type="button"
                  role="menuitem"
                  onClick={() => start(em.id)}
                  className={`relative flex w-[5.6rem] shrink-0 flex-col items-center rounded-2xl pb-2 pt-1 transition ${!touch && i === pick ? "bg-amber text-ink" : "bg-white/[0.07] hover:bg-white/15"}`}
                >
                  <Shot look={{ ...look, dance: em.id }} frame="dance" className={`h-[6rem] w-full object-contain ${opened ? "" : "brightness-[0.55] saturate-50"}`} />
                  <span className="text-xs font-semibold leading-tight">{em.label}</span>
                  <span className="text-[11px] leading-tight opacity-80">
                    {opened ? (em.key && !touch ? em.key : "\u00a0") : <span className="inline-flex items-center gap-1"><Lock aria-label="Opens at" className="h-2.5 w-2.5" strokeWidth={3} />{pointsFor(em, program).toLocaleString("en")} pts</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={(e) => press(e.timeStamp)}
        aria-expanded={open}
        // On a computer it stands in the corner: the middle belongs to the trolley and what is in it.
        className={`pointer-events-auto flex h-11 items-center gap-2 rounded-full px-4 text-sm font-bold shadow-lg ring-1 backdrop-blur transition ${touch ? "" : "self-end"} ${dancing || open ? "bg-amber text-ink ring-white/70" : "bg-ink/75 text-cream ring-cream/20 hover:bg-ink"}`}
      >
        <Music4 aria-hidden className="h-4 w-4" strokeWidth={2.4} />
        {dancing ? `${emoteDef(dancing).label} · stop` : <>Dance{!touch && <kbd className="rounded bg-white/20 px-1.5 font-mono text-xs">G</kbd>}</>}
      </button>
    </div>
  );
}
