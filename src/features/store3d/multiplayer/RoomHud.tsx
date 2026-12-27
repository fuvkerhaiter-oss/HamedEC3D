"use client";

/**
 * The room on the screen: how many people are here, my microphone, who is talking, and (P or a tap) the list of people
 * with a mute button beside every one. Also comes and goes with the connection.
 */
import { Flag, LogOut, Mic, MicOff, Shirt, Users, Volume2, VolumeX, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAgent } from "@/features/agent/agent-store";
import { TOUCH_PAUSE_LEFT } from "../hud/TouchControls";
import { useStoreUi } from "../ui-store";
import { EmoteWheel } from "./EmoteWheel";
import { acceptVoiceNotice, declineVoiceNotice, setDeaf, setMyName, setPeerMuted, startMultiplayer, stopMultiplayer, toggleMic, useNet, voiceLevel, type Member } from "./net";
import { ROOM_CAPACITY } from "./rooms";

const AWAY_MS = 3 * 60_000;

/** Ids of the people talking right now. */
function useTalking(members: Member[]): string[] {
  const [talking, setTalking] = useState<string[]>([]);
  const anyMic = members.some((m) => m.mic);
  useEffect(() => {
    if (!anyMic) return;
    const last = new Map<string, number>();
    const id = setInterval(() => {
      const now = performance.now();
      for (const m of useNet.getState().members) if (voiceLevel(m.id) > 0.06) last.set(m.id, now);
      const next = [...last].filter(([, at]) => now - at < 600).map(([who]) => who);
      setTalking((was) => (was.join() === next.join() ? was : next));
    }, 150);
    return () => {
      clearInterval(id);
      setTalking([]);
    };
  }, [anyMic]);
  return talking;
}

/** Opens the list of people, or closes it and goes back to walking. */
function togglePanel(): void {
  const { panel, status } = useNet.getState();
  if (status === "off") return;
  useNet.setState({ panel: !panel });
  if (panel) useStoreUi.getState().requestLock();
  else useStoreUi.getState().releaseLock();
}

export function RoomHud() {
  const { status, room, members, micOn, micError, voiceConsentNeeded, panel, deaf } = useNet();
  const walking = useStoreUi((s) => s.locked);
  const inspect = useStoreUi((s) => s.inspect);
  const touch = useStoreUi((s) => s.touchMode);
  const chatting = useAgent((s) => s.open);
  const known = useRef<Set<string> | null>(null);
  const talking = useTalking(members);

  useEffect(() => {
    startMultiplayer();
    const onKey = (e: KeyboardEvent) => {
      const at = e.target as HTMLElement | null;
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || at?.closest("input, textarea, [contenteditable]")) return;
      const ui = useStoreUi.getState();
      const net = useNet.getState();
      if (e.code === "KeyV" && net.status === "online" && (ui.locked || net.panel)) void toggleMic();
      else if (e.code === "KeyP" && (ui.locked || net.panel)) togglePanel();
      else if (e.code === "Escape" && net.panel) useNet.setState({ panel: false });
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pagehide", stopMultiplayer); // leave the room at once when the tab closes
    // A forgotten tab in the background gives its seat back.
    let away: ReturnType<typeof setTimeout> | undefined;
    let left = false;
    const onVisible = () => {
      clearTimeout(away);
      if (document.visibilityState === "hidden") {
        away = setTimeout(() => {
          left = useNet.getState().status !== "off";
          if (left) stopMultiplayer();
        }, AWAY_MS);
      } else if (left) {
        left = false;
        startMultiplayer();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(away);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pagehide", stopMultiplayer);
      stopMultiplayer();
    };
  }, []);

  // "X walked into the store" (not for the people who were here before me).
  useEffect(() => {
    const before = known.current;
    known.current = status === "online" ? new Set(members.map((m) => m.id)) : null;
    const joined = before && status === "online" ? members.find((m) => !before.has(m.id)) : null;
    if (joined) useStoreUi.getState().showToast(`${joined.name} walked into the store`);
  }, [members, status]);

  // The notice needs a click: give the mouse back when V was pressed while walking.
  useEffect(() => {
    if (voiceConsentNeeded && document.pointerLockElement) document.exitPointerLock();
  }, [voiceConsentNeeded]);

  if (inspect) return null;
  if (status === "off") return <EmoteWheel />;
  const online = status === "online";
  const people = members.length + 1;
  const small = touch && walking;

  return (
    <div
      // On a phone the chat with Goldie fills the screen; these would lie on top of its first line.
      className={`fixed z-30 flex-col items-start gap-2 text-white ${touch && chatting ? "hidden" : "flex"}`}
      // Phones: right of the pause button.
      style={{ left: `calc(env(safe-area-inset-left, 0px) + ${small ? `${TOUCH_PAUSE_LEFT} + 54px` : "1rem"})`, top: "calc(env(safe-area-inset-top, 0px) + 14px)" }}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={togglePanel}
          aria-expanded={panel}
          aria-label={online ? `Room ${room} · ${people}/${ROOM_CAPACITY} people. Show them` : "Your room"}
          className="flex h-11 items-center gap-2 rounded-full bg-ink/80 px-3.5 text-sm font-semibold shadow-lg backdrop-blur transition hover:bg-ink"
        >
          <span className="relative"><Users aria-hidden className="h-5 w-5" strokeWidth={2.2} /><span className={`absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full ring-2 ring-ink ${online ? "bg-emerald-400" : status === "connecting" ? "animate-pulse bg-amber" : "bg-white/40"}`} /></span>
          {online ? <span className="whitespace-nowrap tabular-nums">{!small && `Room ${room} · `}{people}/{ROOM_CAPACITY}</span> : !small && <span className="whitespace-nowrap">{status === "connecting" ? "Finding your room…" : "On your own"}</span>}
          {walking && !touch && <kbd aria-hidden className="rounded bg-white/20 px-1.5 font-mono text-xs">P</kbd>}
        </button>
        {online && (
          <button
            type="button"
            onClick={() => void toggleMic()}
            aria-pressed={micOn}
            aria-label={micOn ? "Mic on. Turn your microphone off" : "Mic off. Turn your microphone on and talk"}
            className={`flex h-11 min-w-11 items-center justify-center gap-2 rounded-full px-3 text-sm font-semibold shadow-lg backdrop-blur transition ${micOn ? "bg-emerald-400 text-ink" : "bg-ink/80 hover:bg-ink"}`}
          >
            {micOn ? <Mic aria-hidden className="h-5 w-5" strokeWidth={2.4} /> : <MicOff aria-hidden className="h-5 w-5" strokeWidth={2.2} />}
            {!small && (micOn ? "Mic on" : "Mic off")}
            {walking && !touch && <kbd aria-hidden className={`rounded px-1.5 font-mono text-xs ${micOn ? "bg-ink/15" : "bg-white/20"}`}>V</kbd>}
          </button>
        )}
      </div>

      {walking && !deaf && talking.length > 0 && (
        <p className="pointer-events-none flex max-w-[11rem] items-center gap-1.5 rounded-full bg-ink/70 px-3 py-1 text-xs font-semibold backdrop-blur" role="status">
          <Volume2 aria-hidden className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
          <span className="truncate">{members.filter((m) => talking.includes(m.id)).slice(0, 2).map((m) => m.name).join(", ")}</span>
        </p>
      )}
      {micError && <p role="alert" className="max-w-[min(18rem,60vw)] rounded-2xl bg-white px-4 py-2.5 text-sm font-medium text-red-700 shadow-lg">{micError}</p>}
      {voiceConsentNeeded && <VoiceNotice />}
      {panel && !voiceConsentNeeded && <People talking={talking} />}
      <EmoteWheel />
    </div>
  );
}

const CARD = "fixed z-40 flex max-h-[calc(100dvh-5.5rem)] w-[min(23rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-3xl shadow-2xl";
const place = { left: "calc(env(safe-area-inset-left, 0px) + 0.75rem)", top: "calc(env(safe-area-inset-top, 0px) + 4.25rem)" };

function VoiceNotice() {
  return (
    <div role="dialog" aria-labelledby="voice-notice-title" className={`${CARD} overflow-y-auto bg-white p-5 text-ink`} style={place}>
      <p id="voice-notice-title" className="font-display text-xl font-extrabold">Before you talk</p>
      <ul className="mt-3 space-y-2 text-sm leading-snug">
        <li><b>Everyone in this room hears you.</b> You don&apos;t know them, so keep your name, address and phone number to yourself.</li>
        <li>Nothing is recorded, and nobody can see your internet address.</li>
        <li>Talking is for people from 16 years. Children: please shop with a parent.</li>
        <li>You can mute anyone. When most people mute someone, nobody hears them any more.</li>
      </ul>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={() => void acceptVoiceNotice()} className="min-h-11 rounded-full bg-ink px-5 text-sm font-semibold text-white">I&apos;m 16 or older, turn it on</button>
        <button type="button" onClick={declineVoiceNotice} className="min-h-11 rounded-full bg-sand px-5 text-sm font-semibold">Not now</button>
      </div>
    </div>
  );
}

function Face({ name, color, talking }: { name: string; color: string; talking: boolean }) {
  return <span aria-hidden className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-display text-base font-extrabold text-white transition-shadow ${talking ? "shadow-[0_0_0_3px_#0b1a14,0_0_0_6px_#34d399]" : ""}`} style={{ background: color }}>{name.slice(0, 1).toUpperCase()}</span>;
}

function People({ talking }: { talking: string[] }) {
  const { status, message, room, me, members, micOn, muted, deaf } = useNet();
  const [draft, setDraft] = useState<string | null>(null);
  const pill = "flex min-h-10 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition";
  return (
    <section aria-label="People in this room" className={`${CARD} bg-[#0b1a14]/95 text-white backdrop-blur-md`} style={place}>
      <header className="flex items-center justify-between gap-3 px-5 pb-3 pt-4">
        <div>
          <h2 className="font-display text-xl font-extrabold">{room ? `Room ${room}` : "Your room"}</h2>
          <p className="text-sm text-white/75">{status === "online" ? (members.length ? `${members.length + 1} of ${ROOM_CAPACITY} people are here` : "You're the first one. The next people land here with you.") : (message ?? "Finding your room…")}</p>
        </div>
        <button type="button" onClick={togglePanel} aria-label="Close" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"><X aria-hidden className="h-5 w-5" /></button>
      </header>
      <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-2">
        <li className="flex items-center gap-3 rounded-2xl bg-white/[0.07] p-2">
          <Face name={me.name} color={me.color} talking={false} />
          <span className="min-w-0 flex-1">
            <input
              value={draft ?? me.name}
              maxLength={20}
              aria-label="Your name in the store"
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => { if (draft !== null) setMyName(draft); setDraft(null); }}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              className="w-full rounded-lg bg-transparent px-1 py-0.5 text-base font-semibold outline-none focus:bg-white/10 focus:ring-2 focus:ring-amber"
            />
            <span className="block px-1 text-xs text-white/70">{me.silenced ? "Most people muted you: nobody hears you now" : "You (tap to change your name)"}</span>
          </span>
          <button type="button" onClick={() => void toggleMic()} aria-pressed={micOn} className={`${pill} shrink-0 ${micOn ? "bg-emerald-400 text-ink" : "bg-white/15 hover:bg-white/25"}`}>
            {micOn ? <Mic aria-hidden className="h-4 w-4" /> : <MicOff aria-hidden className="h-4 w-4" />}{micOn ? "On" : "Off"}
          </button>
        </li>
        {members.map((m) => {
          const off = muted.includes(m.id);
          const talks = talking.includes(m.id) && !off && !deaf;
          return (
            <li key={m.id} className="flex items-center gap-3 p-2">
              <Face name={m.name} color={m.color} talking={talks} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base font-semibold">{m.name}</span>
                <span className={`block text-xs ${talks ? "text-emerald-300" : "text-white/70"}`}>{off ? "Muted by you" : m.silenced ? "Muted by the room" : talks ? "Talking" : m.mic ? "Microphone on" : "Listening"}</span>
              </span>
              <button type="button" onClick={() => setPeerMuted(m.id, !off)} aria-pressed={off} aria-label={off ? `Muted: ${m.name}. Press to hear them again` : `Mute ${m.name}`} className={`${pill} shrink-0 ${off ? "bg-red-700 text-white" : "bg-white/15 hover:bg-white/25"}`}>
                {off ? <VolumeX aria-hidden className="h-4 w-4" /> : <Volume2 aria-hidden className="h-4 w-4" />}{off ? "Muted" : "Mute"}
              </button>
            </li>
          );
        })}
      </ul>
      <footer className="flex flex-wrap gap-2 border-t border-white/10 p-3">
        <button type="button" onClick={() => setDeaf(!deaf)} aria-pressed={deaf} className={`${pill} ${deaf ? "bg-red-700" : "bg-white/15 hover:bg-white/25"}`}>{deaf ? <VolumeX aria-hidden className="h-4 w-4" /> : <Volume2 aria-hidden className="h-4 w-4" />}{deaf ? "All voices off" : "Mute everyone"}</button>
        <button type="button" onClick={() => { useNet.setState({ panel: false }); useStoreUi.getState().openAvatarPicker(true); }} className={`${pill} bg-white/15 hover:bg-white/25`}><Shirt aria-hidden className="h-4 w-4" />Clothes</button>
        <a href="/contact" target="_blank" rel="noopener" className={`${pill} bg-white/15 hover:bg-white/25`}><Flag aria-hidden className="h-4 w-4" />Report</a>
        <button type="button" onClick={() => { stopMultiplayer(); useStoreUi.getState().requestLock(); }} className={`${pill} bg-white/15 hover:bg-white/25`}><LogOut aria-hidden className="h-4 w-4" />Leave</button>
      </footer>
    </section>
  );
}
