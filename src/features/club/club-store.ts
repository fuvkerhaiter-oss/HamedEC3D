"use client";

/** One copy of the club for the whole page: the club page, the account, the checkout and the 3D store all read it. */
import { create } from "zustand";
import type { ClubData } from "@/lib/club/types";
import type { QuestId } from "@/lib/club/program";
import type { Champion } from "@/lib/club/wardrobe";

type Doing =
  | { do: "join"; accept: true }
  | { do: "leave" }
  | { do: "redeem"; reward: string; currency: "EUR" | "USD" }
  | { do: "stage"; name: string; agree: true }
  | { do: "unstage" }
  | { do: "enter"; eventId: string; country: string; adult: true };

interface ClubState {
  data: ClubData | null;
  loading: boolean;
  /** Which button is working ("join", "redeem:small", "enter:<id>"). */
  busy: string | null;
  error: string | null;
  message: string | null;
  set: (data: ClubData) => void;
  load: () => Promise<void>;
  act: (what: Doing, busy: string) => Promise<{ ok: boolean; code?: string; champions?: Champion[] }>;
  /** A place found in the mall; returns the points it gave (0 = already counted, not a member, signed out). */
  quest: (id: QuestId) => Promise<number>;
  /** The lucky wheel's points for today; 0 = none (already spun, not a member, signed out). */
  spin: () => Promise<number>;
}

/** Small moves sent while walking: only the points come back. */
async function earn(body: object): Promise<number> {
  try {
    const r = await fetch("/api/club", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return r.ok ? (((await r.json()) as { points?: number }).points ?? 0) : 0;
  } catch {
    return 0;
  }
}

let loadSeq = 0;

export const useClub = create<ClubState>()((set, get) => ({
  data: null,
  loading: false,
  busy: null,
  error: null,
  message: null,
  set: (data) => set({ data }),
  async load() {
    const seq = ++loadSeq;
    set({ loading: true });
    try {
      const r = await fetch("/api/club", { cache: "no-store" });
      const json = (await r.json()) as ClubData & { error?: string };
      if (seq !== loadSeq) return;
      set(r.ok ? { data: json, error: null, loading: false } : { error: json.error ?? "The club isn't available right now.", loading: false });
    } catch {
      if (seq === loadSeq) set({ error: "Network problem. Check your connection and try again.", loading: false });
    }
  },
  async act(what, busy) {
    if (get().busy) return { ok: false };
    set({ busy, error: null, message: null });
    try {
      const r = await fetch("/api/club", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(what) });
      const json = (await r.json()) as { error?: string; message?: string; code?: string; club?: ClubData; champions?: Champion[] };
      if (!r.ok || !json.club) {
        set({ busy: null, error: json.error ?? "Something went wrong. Please try again." });
        return { ok: false };
      }
      loadSeq++; // an older answer still on its way must not overwrite this one
      set({ busy: null, data: json.club, message: json.message ?? null, loading: false });
      return { ok: true, code: json.code, champions: json.champions };
    } catch {
      set({ busy: null, error: "Network problem. Check your connection and try again." });
      return { ok: false };
    }
  },
  async quest(id) {
    const s = get().data?.status;
    if (!s || s.quests.includes(id) || !get().data?.program.enabled) return 0;
    // Counted here first, so walking in and out of a place never asks twice.
    set((st) => (st.data?.status ? { data: { ...st.data, status: { ...st.data.status, quests: [...st.data.status.quests, id] } } } : {}));
    const points = await earn({ do: "quest", quest: id });
    if (points) void get().load();
    return points;
  },
  async spin() {
    const d = get().data;
    if (!d?.status || d.status.spunToday || !d.program.enabled || !d.program.spinMax) return 0;
    set({ data: { ...d, status: { ...d.status, spunToday: true } } });
    const points = await earn({ do: "spin" });
    if (points) void get().load();
    return points;
  },
}));
