"use client";

/**
 * The fitting room: choose who you are, what you wear and how you dance. Pieces that aren't open yet can be tried on;
 * they stay here when the shopper walks out. Shown on the first visit and again with F, from the pause menu, the club
 * and the mirror in the entrance hall.
 */
import { Crown, Lock, X } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useAuthStore } from "@/features/auth/auth-store";
import { useClub } from "@/features/club/club-store";
import { COLORS, CUTS, fitLook, HAIRS, isOpen, piecesOf, pointsFor, SKINS, SLOTS, findPiece, tooEarly, type Look, type Piece, type Slot } from "@/lib/club/wardrobe";
import type { Frame } from "../avatar/snapshots";
import { useNet } from "../multiplayer/net";
import { useStoreUi, type WardrobeTab as Tab } from "../ui-store";
import { ChampionsTab } from "./ChampionsTab";
import type { View } from "./FittingStage";
import { Shot } from "./Shot";
import css from "./wardrobe.module.css";
import { useEarned, useProgram, wasDressed, wear } from "./wearing";

const FittingStage = dynamic(() => import("./FittingStage").then((m) => m.FittingStage), { ssr: false });

const TABS: { id: Tab; label: string }[] = [
  { id: "outfit", label: "Clothes" },
  { id: "hat", label: "Hats" },
  { id: "back", label: "Back" },
  { id: "dance", label: "Dances" },
  { id: "you", label: "Face & colour" },
  { id: "champions", label: "Champions" },
];
const VIEW: Record<Tab, View> = { outfit: "full", hat: "head", back: "back", dance: "dance", you: "head", champions: "full" };
const FRAME: Record<Slot, Frame> = { outfit: "full", hat: "head", back: "back", dance: "dance" };
const SKIN_NAMES = ["Porcelain", "Peach", "Honey", "Bronze", "Chestnut", "Ebony"];
const HAIR_NAMES = ["Black", "Dark brown", "Brown", "Copper", "Blond", "Red", "Silver", "Violet"];
const CUT_NAMES: Record<(typeof CUTS)[number], string> = { quiff: "Short", bun: "Bun", long: "Long", curls: "Curls" };
const COLOR_NAMES = ["Coral", "Sea blue", "Apricot", "Grass", "Lavender", "Pink", "Lagoon", "Caramel", "Steel blue", "Lime", "Burgundy", "Navy", "Black", "Cream"];

function Hook() {
  return (
    <svg viewBox="0 0 22 20" className={css.hook} aria-hidden fill="none" stroke="#e8c477" strokeWidth="2.2" strokeLinecap="round">
      <path d="M11 19v-6c0-2 4.500-2 4.500-6A4.600 4.600 0 0 0 6.400 7" />
    </svg>
  );
}

function PieceCard({ piece, look, chosen, worn, earned, delay, onPick }: { piece: Piece; look: Look; chosen: boolean; worn: boolean; earned: number; delay: number; onPick: () => void }) {
  const program = useProgram();
  const opened = isOpen(piece, earned, program);
  const from = pointsFor(piece, program);
  return (
    <button
      type="button"
      aria-pressed={chosen}
      onClick={onPick}
      className={`${css.piece} ${css.enter} ${piece.pro ? css.pro : ""} ${opened ? "" : css.later} focus-visible:outline-2 focus-visible:outline-amber`}
      style={{ animationDelay: `${delay}ms` } as CSSProperties}
    >
      <span className={css.rail} aria-hidden />
      <Hook />
      <span className={css.cloth}><Shot look={look} frame={FRAME[piece.slot]} /></span>
      {worn && <span className={css.worn}>ON</span>}
      <span className={css.tag}>
        <span className={`${css.name} flex items-center justify-center gap-1`}>{piece.pro && <Crown aria-label="Pro" className="h-3 w-3 shrink-0" strokeWidth={2.4} />}{piece.name}</span>
        <span className={`${css.need} flex flex-wrap items-center justify-center gap-x-1.5`}>
          {opened ? (piece.need ? "Yours" : "Free") : (
            <>
              <span className="inline-flex items-center gap-1"><Lock aria-label="Locked" className="h-2.5 w-2.5 shrink-0" strokeWidth={3} />{piece.need && "level" in piece.need ? `Level ${piece.need.level}` : `${from.toLocaleString("en")} pts`}</span>
              {piece.need && "level" in piece.need && <span>{from.toLocaleString("en")} pts</span>}
            </>
          )}
        </span>
        {!opened && (
          <span className="mt-1 block h-1 overflow-hidden rounded-full bg-black/20" aria-hidden>
            <span className="block h-full rounded-full bg-[#12392b]" style={{ width: `${Math.max(3, Math.min(100, (earned / from) * 100))}%` }} />
          </span>
        )}
      </span>
    </button>
  );
}

function Swatches({ label, list, names, value, onPick }: { label: string; list: readonly string[]; names: readonly string[]; value: string; onPick: (i: number) => void }) {
  return (
    <fieldset>
      <legend className="mb-2.5 text-sm font-semibold text-[#f3e6c8]">{label}</legend>
      <div className="flex flex-wrap gap-2.5">
        {list.map((c, i) => (
          <button
            key={c}
            type="button"
            aria-pressed={value.toLowerCase() === c}
            aria-label={names[i]}
            title={names[i]}
            onClick={() => onPick(i)}
            className="h-11 w-11 rounded-full shadow-[inset_0_-4px_8px_rgb(0_0_0/0.28),0_3px_8px_rgb(0_0_0/0.4)] ring-2 ring-white/15 transition hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber aria-pressed:scale-110 aria-pressed:ring-4 aria-pressed:ring-amber"
            style={{ background: c }}
          />
        ))}
      </div>
    </fieldset>
  );
}

export function FittingRoom() {
  const mine = useNet((s) => s.me.look);
  const first = useStoreUi((s) => !s.avatarChosen) && !wasDressed();
  const [tab, setTab] = useState<Tab>(() => useStoreUi.getState().wardrobeTab ?? "outfit");
  const [draft, setDraft] = useState<Look>(mine);
  const status = useClub((s) => s.data?.status ?? null);
  const signedIn = useClub((s) => s.data?.signedIn ?? false);
  const earned = useEarned();
  const program = useProgram();
  const user = useAuthStore((s) => s.user);
  const go = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);

  // The store behind rests while this is open; the club card may change (signing in from here).
  useEffect(() => {
    useStoreUi.getState().setModelOpen(true);
    go.current?.focus({ preventScroll: true });
    return () => useStoreUi.setState({ modelOpen: false, wardrobeTab: null });
  }, []);
  useEffect(() => {
    void useClub.getState().load();
  }, [user?.id]);

  // What the club has saved arrives a moment later: show it unless something was changed here already.
  const touched = useRef(false);
  const [seen, setSeen] = useState(mine);
  if (mine !== seen) {
    setSeen(mine);
    // eslint-disable-next-line react-hooks/refs -- only decides whether to take over the saved look
    if (!touched.current) setDraft(mine);
  }
  const change = (part: Partial<Look>) => {
    touched.current = true;
    setDraft((d) => ({ ...d, ...part }));
  };

  const close = () => useStoreUi.getState().openAvatarPicker(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("[data-auth-modal]")) close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => void body.current?.scrollTo({ top: 0 }), [tab]);

  const early = SLOTS.map((slot) => findPiece(slot, draft[slot])).filter((p): p is Piece => !!p && !isOpen(p, earned, program));
  const next = tooEarly(draft, earned, program);
  const leave = () => {
    const ui = useStoreUi.getState();
    void wear(draft).then((problem) => problem && useStoreUi.getState().showToast(problem));
    ui.confirmAvatarChoice();
    ui.requestLock();
  };

  const slot = tab === "you" || tab === "champions" ? null : tab;
  // Each piece is shown on the shopper's own character; hats and bags on what they wear now.
  const looks = useMemo(() => (slot ? piecesOf(slot).map((p) => ({ p, look: { ...draft, ...(slot === "outfit" ? { hat: "none", back: "none" } : slot === "hat" ? { back: "none" } : {}), [slot]: p.id } as Look })) : []), [slot, draft]);
  const shown = slot ? findPiece(slot, draft[slot]) : null;

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="wardrobe-title" className="fixed inset-0 z-40 grid grid-rows-[minmax(13rem,40dvh)_1fr] bg-[#071a12] text-[#f6eedb] lg:grid-cols-[minmax(20rem,41%)_1fr] lg:grid-rows-1 short:grid-cols-[38%_1fr] short:grid-rows-1">
      <div className="relative min-w-0 overflow-hidden">
        <FittingStage look={draft} view={VIEW[tab]} />
        <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/60 to-transparent p-4 pb-12 sm:p-6 sm:pb-16 short:p-3">
          {shown && (
            <>
              <p className={`${css.title} text-2xl text-[#ffe6ae] sm:text-4xl short:text-xl`}>{shown.name}</p>
              <p className="mt-0.5 text-sm text-white/80 short:hidden">{shown.note}</p>
            </>
          )}
        </div>
      </div>

      <div className={`${css.wall} relative flex min-h-0 min-w-0 flex-col shadow-[inset_22px_0_40px_-22px_rgb(0_0_0/0.8)]`}>
        <header className="flex items-start justify-between gap-4 px-4 pt-3 sm:px-7 sm:pt-6 short:absolute short:right-0 short:z-10 short:px-3 short:pt-2">
          <div className="short:sr-only">
            <h2 id="wardrobe-title" className={`${css.title} whitespace-nowrap pt-2 text-2xl leading-none sm:pt-0 sm:text-4xl short:text-xl`}>Fitting room</h2>
            <p className={`mt-1.5 text-sm text-[#cfe0d2] short:hidden ${status ? "" : "max-sm:hidden"}`}>
              {status ? <>Level {status.level}, {status.name} · <b className="font-semibold text-amber">{earned.toLocaleString("en")} points</b> earned</> : "Try everything on. Club points open the rest."}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {!status && (
              <button
                type="button"
                onClick={() => {
                  if (!signedIn) return useAuthStore.getState().openAuth("welcome");
                  close();
                  useStoreUi.getState().openClub(true);
                }}
                className="min-h-11 rounded-full bg-amber px-4 text-sm font-semibold text-ink transition hover:bg-white short:hidden"
              >
                {signedIn ? "Join the club" : "Sign in for points"}
              </button>
            )}
            <button type="button" onClick={close} aria-label="Close without changing anything" className="grid h-11 w-11 place-items-center rounded-full ring-1 ring-white/30 transition hover:bg-white/15 short:bg-[#0a2419]">
              <X aria-hidden className="h-5 w-5" />
            </button>
          </div>
        </header>

        <div role="tablist" aria-label="What to change" className="mt-3 flex gap-1 overflow-x-auto px-3 pb-2 [scrollbar-width:none] sm:mt-5 sm:px-6 short:mt-2 short:mr-16 short:pb-1.5 short:pl-3 short:pr-0">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`wardrobe-tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls="wardrobe-panel"
              onClick={() => setTab(t.id)}
              className="min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold text-[#e6dcc3] transition hover:bg-white/10 aria-selected:bg-[#f6eedb] aria-selected:text-[#12392b]"
            >
              {t.label}
            </button>
          ))}
        </div>

        <div ref={body} id="wardrobe-panel" role="tabpanel" aria-labelledby={`wardrobe-tab-${tab}`} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 sm:px-7">
          {slot && (
            <>
              {slot === "dance" && <p className="mb-4 text-sm text-[#cfe0d2] short:hidden">Pick your dance for the champions&apos; stage. In the store, press G (or the Dance button) for all of them.</p>}
              <div className="grid grid-cols-[repeat(auto-fill,minmax(6.6rem,1fr))] gap-x-3 gap-y-6 sm:grid-cols-[repeat(auto-fill,minmax(8.6rem,1fr))] sm:gap-x-5 short:grid-cols-[repeat(auto-fill,minmax(6.4rem,1fr))] short:gap-x-2.5">
                {looks.map(({ p, look }, i) => (
                  <PieceCard key={`${slot}:${p.id}`} piece={p} look={look} chosen={draft[slot] === p.id} worn={mine[slot] === p.id} earned={earned} delay={i * 35} onPick={() => change({ [slot]: p.id })} />
                ))}
              </div>
            </>
          )}

          {tab === "you" && (
            <div className="space-y-7 pt-1">
              <fieldset>
                <legend className="mb-2.5 text-sm font-semibold text-[#f3e6c8]">Character</legend>
                <div className="flex gap-2">
                  {(["woman", "man"] as const).map((k) => (
                    <button key={k} type="button" aria-pressed={draft.avatar === k} onClick={() => change({ avatar: k })} className="min-h-11 rounded-full px-6 text-sm font-semibold capitalize ring-1 ring-white/30 transition hover:bg-white/10 aria-pressed:bg-amber aria-pressed:text-ink aria-pressed:ring-amber">
                      {k}
                    </button>
                  ))}
                </div>
              </fieldset>
              <Swatches label="Colour of your clothes" list={COLORS} names={COLOR_NAMES} value={draft.color} onPick={(i) => change({ color: COLORS[i]! })} />
              <fieldset>
                <legend className="mb-2.5 text-sm font-semibold text-[#f3e6c8]">Haircut</legend>
                <div className="flex flex-wrap gap-3">
                  {CUTS.map((c, i) => (
                    <button key={c} type="button" aria-pressed={draft.cut === i} onClick={() => change({ cut: i })} className="w-24 rounded-2xl bg-white/5 pb-2 text-sm font-semibold ring-1 ring-white/15 transition hover:bg-white/10 aria-pressed:bg-white/15 aria-pressed:ring-2 aria-pressed:ring-amber">
                      <Shot look={{ ...draft, cut: i, hat: "none", back: "none" }} frame="head" className="h-28 w-full object-contain" />
                      {CUT_NAMES[c]}
                    </button>
                  ))}
                </div>
              </fieldset>
              <Swatches label="Hair colour" list={HAIRS} names={HAIR_NAMES} value={HAIRS[draft.hair]!} onPick={(hair) => change({ hair })} />
              <Swatches label="Skin" list={SKINS} names={SKIN_NAMES} value={SKINS[draft.skin]!} onPick={(skin) => change({ skin })} />
            </div>
          )}

          {tab === "champions" && <ChampionsTab look={fitLook(draft, earned, program)} />}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-t border-[#caa04c]/50 bg-black/25 px-4 py-3 sm:px-7 sm:py-4 short:flex-nowrap short:py-2" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom, 0px))" }}>
          <p className="min-w-0 flex-1 basis-52 text-sm text-[#dfe9de] short:basis-0 short:text-xs" aria-live="polite">
            {next ? (
              <>
                You&apos;re trying on <b className="font-semibold text-white">{early.map((p) => p.name).join(" + ")}</b>. {early.length > 1 ? "They open" : "It opens"} in{" "}
                <b className="font-semibold text-amber">{(Math.max(...early.map((p) => pointsFor(p, program))) - earned).toLocaleString("en")} more points</b> and stay{early.length > 1 ? "" : "s"} here until then.
              </>
            ) : (
              <span className="short:hidden">Drag your character to see it from all sides.</span>
            )}
          </p>
          <button
            ref={go}
            type="button"
            onClick={leave}
            className="min-h-12 w-full rounded-full bg-amber px-8 text-base font-bold text-ink shadow-[0_8px_24px_-6px_rgb(247_196_22/0.6)] transition hover:bg-white active:scale-[0.98] sm:w-auto short:min-h-11 short:w-auto short:shrink-0 short:px-6 short:text-sm"
          >
            {first ? "Walk into the store" : next ? "Go on in my own clothes" : "Wear it"}
          </button>
        </footer>
      </div>
    </div>
  );
}
