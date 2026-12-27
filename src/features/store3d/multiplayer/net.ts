"use client";

/**
 * Rooms of the 3D store: up to 20 people see each other walk, dance and fill their trolleys, and can talk. Everything
 * goes through our relay (tools/cloudflare/wego-rooms.js), never from person to person, so nobody learns another
 * person's internet address. What travels: wire.ts. The sound: voice.ts.
 */
import { create } from "zustand";
import { cleanLook, type Look } from "@/lib/club/wardrobe";
import { cleanEmote, emoteMs, type EmoteId } from "./emotes";
import { BASKET_MAX, cleanBasket, cleanName, packBasket, packPose, randomColor, randomName, roomsUrl, VOICE_CONSENT_KEY, type AvatarKind, type Pose } from "./rooms";
import { dropVoice, hearVoice, micErrorMessage, openMic, stopVoices, unlockVoiceAudio, type Mic } from "./voice";
import { encodeVoice, Gate, packStep, unpack } from "./wire";

export { setListener, setVoicePosition, unlockVoiceAudio, voiceLevel } from "./voice";

/** off: shopping alone, by choice or because there are no rooms here · unavailable: the relay can't be reached just now. */
export type NetStatus = "off" | "connecting" | "online" | "unavailable";

export interface Member {
  id: string;
  name: string;
  /** The character they walk around as; `color` and `avatar` are taken from it. */
  look: Look;
  color: string;
  avatar: AvatarKind;
  mic: boolean;
  /** Most people in the room have muted them: the relay doesn't pass their voice on. */
  silenced: boolean;
  /** Product ids in their trolley (display only). */
  basket: string[];
}

interface NetState {
  status: NetStatus;
  message: string | null;
  room: number | null;
  me: Member;
  /** The others in my room, in the order they came. */
  members: Member[];
  micOn: boolean;
  micError: string | null;
  /** Ids of people I muted. */
  muted: string[];
  /** I turned all voices off. */
  deaf: boolean;
  /** I want to talk but have not accepted the voice notice yet (RoomHud shows it). */
  voiceConsentNeeded: boolean;
  /** The list of people is open (RoomHud). */
  panel: boolean;
  /** My dance (null = none). */
  myEmote: EmoteId | null;
}

const stored = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const store = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

/** My character as this browser remembers it. Someone new gets a colour of their own. */
function storedLook(): Look {
  let raw: unknown = null;
  try {
    raw = JSON.parse(stored("mm-look") ?? "null");
  } catch {
    /* damaged: start again */
  }
  return cleanLook(raw ?? { avatar: stored("mm-avatar"), color: stored("mm-color") ?? randomColor() });
}
const dressed = (look: Look) => ({ look, color: look.color, avatar: look.avatar });

export const useNet = create<NetState>()(() => ({
  status: "off",
  message: null,
  room: null,
  me: { id: "me", name: "Shopper", ...dressed(typeof window !== "undefined" ? storedLook() : cleanLook(null)), mic: false, silenced: false, basket: [] },
  members: [],
  micOn: false,
  micError: null,
  muted: [],
  deaf: false,
  voiceConsentNeeded: false,
  panel: false,
  myEmote: null,
}));

/** Latest step per person (mutable, read every frame by the avatars; never triggers renders). */
export const remotePoses = new Map<string, { pose: Pose; at: number }>();
/** Current dance per person (same). */
export const remoteEmotes = new Map<string, { emote: EmoteId; startedAt: number }>();

let ws: WebSocket | null = null;
let running = false;
let tries = 0;
let retry: ReturnType<typeof setTimeout> | undefined;
let beat: ReturnType<typeof setInterval> | undefined;
const seats = new Map<number, string>();
let mic: Mic | null = null;
let myBasket: string[] = [];
let basketTimer: ReturnType<typeof setTimeout> | undefined;
let emoteTimer: ReturnType<typeof setTimeout> | undefined;

// ── in and out

export function startMultiplayer(): void {
  if (running || typeof WebSocket === "undefined" || !roomsUrl(location.hostname)) return;
  running = true;
  const name = cleanName(stored("mm-name") ?? randomName());
  store("mm-name", name);
  const { me } = useNet.getState();
  store("mm-look", JSON.stringify(me.look));
  useNet.setState({ me: { ...me, name }, status: "connecting" });
  tries = 0;
  connect();
}

export function stopMultiplayer(): void {
  running = false;
  clearTimeout(retry);
  closeMic();
  forget();
  useNet.setState({ status: "off", room: null, members: [], message: null, panel: false });
}

function forget() {
  clearInterval(beat);
  const old = ws;
  ws = null;
  old?.close();
  seats.clear();
  remotePoses.clear();
  remoteEmotes.clear();
  stopVoices();
}

function connect() {
  const url = roomsUrl(location.hostname);
  if (!running || !url) return;
  const s = new WebSocket(url);
  ws = s;
  s.binaryType = "arraybuffer";
  s.onopen = () => {
    const { me, micOn, deaf } = useNet.getState();
    say({ t: "hi", name: me.name, look: me.look, basket: packBasket(myBasket), mic: micOn, deaf });
    beat = setInterval(() => s.readyState === WebSocket.OPEN && s.send("ping"), 25_000);
  };
  s.onmessage = ({ data }) => {
    if (s !== ws) return;
    if (typeof data !== "string") return heard(data as ArrayBuffer);
    if (data === "pong") return;
    try {
      told(JSON.parse(data) as Told);
    } catch {
      /* not from our relay */
    }
  };
  s.onclose = () => {
    if (s !== ws) return;
    forget();
    useNet.setState({ members: [], muted: [], room: null });
    if (!running) return;
    tries++;
    useNet.setState(tries < 3 ? { status: "connecting" } : { status: "unavailable", message: "The rooms are resting just now. You can shop on your own; we keep trying." });
    retry = setTimeout(connect, [1000, 2500, 8000, 20_000][tries - 1] ?? 60_000);
  };
}

const say = (m: Record<string, unknown>) => void (ws?.readyState === WebSocket.OPEN && ws.send(JSON.stringify(m)));

interface Card { id: string; slot: number; name: unknown; look: unknown; basket: unknown; mic: unknown; silenced: unknown }
type Told = { t: "in"; you: string; room: number; people: Card[] } | { t: "join" | "person"; p: Card } | { t: "left"; id: string } | { t: "dance"; id: string; dance: unknown };

/** What others send is never trusted: names, clothes and trolleys are cleaned here. */
function member(c: Card): Member {
  seats.set(c.slot, c.id);
  return { id: c.id, name: cleanName(c.name), ...dressed(cleanLook(c.look)), mic: c.mic === true, silenced: c.silenced === true, basket: cleanBasket(c.basket) };
}

function told(m: Told) {
  const { members, me } = useNet.getState();
  if (m.t === "in") {
    tries = 0;
    lastSent = null;
    useNet.setState({ status: "online", message: null, room: m.room, members: m.people.map(member), me: { ...me, id: m.you, silenced: false } });
  } else if (m.t === "join") {
    lastSent = null; // the newcomer should see where I stand
    useNet.setState({ members: [...members.filter((x) => x.id !== m.p.id), member(m.p)] });
  } else if (m.t === "person") {
    if (m.p.id === me.id) useNet.setState({ me: { ...me, silenced: m.p.silenced === true } });
    else {
      const now = member(m.p);
      useNet.setState({ members: members.map((x) => (x.id === now.id ? now : x)) });
    }
  } else if (m.t === "left") {
    remotePoses.delete(m.id);
    remoteEmotes.delete(m.id);
    dropVoice(m.id);
    for (const [seat, id] of seats) if (id === m.id) seats.delete(seat);
    useNet.setState((s) => ({ members: s.members.filter((x) => x.id !== m.id), muted: s.muted.filter((x) => x !== m.id) }));
  } else if (m.t === "dance") {
    const emote = cleanEmote(m.dance);
    if (emote) remoteEmotes.set(m.id, { emote, startedAt: performance.now() });
    else remoteEmotes.delete(m.id);
  }
}

function heard(data: ArrayBuffer) {
  const m = unpack(data);
  const id = m && seats.get(m.seat);
  if (!id) return;
  if (m.kind === "step") remotePoses.set(id, { pose: m.pose, at: performance.now() });
  else hearVoice(id, m.frame);
}

// ── me

/** Rename myself (kept in this browser). */
export function setMyName(raw: string): void {
  const name = cleanName(raw);
  store("mm-name", name);
  useNet.setState((s) => ({ me: { ...s.me, name } }));
  say({ t: "me", name });
}

/** What my character looks like (kept in this browser, shown to the others in my room). What may be worn: ../wardrobe/wearing. */
export function setMyLook(raw: Look): void {
  const look = cleanLook(raw);
  store("mm-look", JSON.stringify(look));
  useNet.setState((s) => ({ me: { ...s.me, ...dressed(look) } }));
  say({ t: "me", look });
}

/** What is in my trolley, for the others; a burst of adds is one message. */
export function setMyBasket(productIds: readonly string[]): void {
  const next = productIds.slice(0, BASKET_MAX);
  if (next.length === myBasket.length && next.every((id, i) => id === myBasket[i])) return;
  myBasket = next;
  clearTimeout(basketTimer);
  basketTimer = setTimeout(() => say({ t: "me", basket: packBasket(myBasket) }), 350);
}

/** How often others get my steps (ms). They walk smoothly in between (RemotePlayers). */
export const STEP_MS = 200;
let lastAt = 0;
let lastSent: Pose | null = null;

/** Called every frame with where I am; sends only while I move, at most five times a second. */
export function sendPose(x: number, y: number, z: number, yaw: number, now: number): void {
  if (now - lastAt < STEP_MS || ws?.readyState !== WebSocket.OPEN || !useNet.getState().members.length) return;
  const pose = packPose(x, y, z, yaw);
  if (lastSent && pose.every((v, i) => Math.abs(v - lastSent![i]!) < 0.03)) return;
  lastAt = now;
  lastSent = pose;
  ws.send(packStep(pose));
}

/** Starts a dance (or ends it: null, or the same one again); everyone in the room sees it. */
export function triggerEmote(emote: EmoteId | null): void {
  const next = emote && emote === useNet.getState().myEmote ? null : emote;
  clearTimeout(emoteTimer);
  useNet.setState({ myEmote: next });
  if (next) emoteTimer = setTimeout(() => useNet.setState({ myEmote: null }), emoteMs(next));
  say({ t: "dance", dance: next });
}

// ── voice

/** Mutes someone for me. When most people in the room do, the relay stops passing their voice on. */
export function setPeerMuted(id: string, on: boolean): void {
  useNet.setState((s) => ({ muted: on ? [...new Set([...s.muted, id])] : s.muted.filter((x) => x !== id) }));
  if (on) dropVoice(id);
  say({ t: "mute", id, on });
}

/** Turns all voices off for me (or on again); it says nothing about anyone. */
export function setDeaf(deaf: boolean): void {
  useNet.setState({ deaf });
  if (deaf) stopVoices();
  say({ t: "me", deaf });
}

function closeMic() {
  mic?.stop();
  mic = null;
  useNet.setState({ micOn: false });
}

let opening = false;
export async function toggleMic(): Promise<void> {
  unlockVoiceAudio();
  if (opening) return;
  if (mic) {
    closeMic();
    useNet.setState({ micError: null });
    return say({ t: "me", mic: false });
  }
  if (stored(VOICE_CONSENT_KEY) !== "yes" && !accepted) return useNet.setState({ voiceConsentNeeded: true });
  opening = true;
  useNet.setState({ micError: null });
  try {
    const gate = new Gate();
    const state = { index: 0 };
    const opened = await openMic(
      (frame) => {
        for (const f of gate.hear(frame)) {
          const packed = encodeVoice(f, state);
          // A slow connection drops words rather than piling them up.
          if (ws?.readyState === WebSocket.OPEN && ws.bufferedAmount < 12_000) ws.send(packed);
        }
      },
      () => {
        closeMic();
        say({ t: "me", mic: false });
      },
    );
    if (!running) return opened.stop();
    mic = opened;
    useNet.setState({ micOn: true });
    say({ t: "me", mic: true });
  } catch (err) {
    useNet.setState({ micError: micErrorMessage(err) });
  } finally {
    opening = false;
  }
}

let accepted = false;
/** The shopper accepted the voice notice: remember it and open the microphone. */
export async function acceptVoiceNotice(): Promise<void> {
  accepted = true;
  store(VOICE_CONSENT_KEY, "yes");
  useNet.setState({ voiceConsentNeeded: false });
  await toggleMic();
}

export const declineVoiceNotice = (): void => useNet.setState({ voiceConsentNeeded: false });
