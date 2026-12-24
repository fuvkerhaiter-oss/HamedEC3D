"use client";

/** What the shopper's own character wears and dances: which pieces are open for them, putting clothes on, starting a dance. */
import { useClub } from "@/features/club/club-store";
import { DEFAULT_PROGRAM, type ClubProgram } from "@/lib/club/program";
import { cleanLook, findPiece, fitLook, isOpen, openedBetween, pointsFor, type DanceId, type Look, type Piece } from "@/lib/club/wardrobe";
import { setMyLook, triggerEmote, useNet } from "../multiplayer/net";
import { useStoreUi } from "../ui-store";

/** Points earned so far; visitors without a club card have 0 and wear the free pieces. */
export const earnedNow = (): number => useClub.getState().data?.status?.earned ?? 0;
export const programNow = (): ClubProgram => useClub.getState().data?.program ?? DEFAULT_PROGRAM;
export const useEarned = (): number => useClub((s) => s.data?.status?.earned ?? 0);
export const useProgram = (): ClubProgram => useClub((s) => s.data?.program ?? DEFAULT_PROGRAM);

const same = (a: Look, b: Look) => (Object.keys(a) as (keyof Look)[]).every((k) => a[k] === b[k]);

/** The club has answered: wear what is saved there; pieces that aren't open (any more) come off. */
function adopt(): void {
  const d = useClub.getState().data;
  if (!d) return;
  const mine = useNet.getState().me.look;
  const next = fitLook(d.status?.look ?? mine, d.status?.earned ?? 0, d.program);
  if (!same(next, mine)) setMyLook(next);
}

const list = (pieces: Piece[]) => {
  const names = pieces.map((p) => p.name);
  return names.length > 2 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : names.join(" and ");
};

/** Keeps the character in step with the club, and says so when points open something new. */
export function followClub(): () => void {
  adopt();
  return useClub.subscribe((s, prev) => {
    if (s.data === prev.data) return;
    adopt();
    const [before, after] = [prev.data?.status?.earned, s.data?.status?.earned];
    if (before === undefined || after === undefined || !s.data) return;
    const opened = openedBetween(before, after, s.data.program);
    if (opened.length) useStoreUi.getState().showToast(`New in your wardrobe: ${list(opened)}`);
  });
}

const DRESSED = "mm-dressed";
/** They have been in the fitting room on this device: next time they walk straight in. */
export const wasDressed = (): boolean => {
  try {
    return localStorage.getItem(DRESSED) === "1";
  } catch {
    return false;
  }
};

/** Puts a look on. Members have it saved in the club, where it is checked again. Returns what went wrong. */
export async function wear(raw: Look): Promise<string | null> {
  const look = fitLook(cleanLook(raw), earnedNow(), programNow());
  const before = useNet.getState().me.look;
  setMyLook(look);
  try {
    localStorage.setItem(DRESSED, "1");
  } catch {
    /* private mode */
  }
  if (!useClub.getState().data?.status) return null;
  try {
    const r = await fetch("/api/club", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ do: "look", look }) });
    const json = (await r.json().catch(() => ({}))) as { error?: string };
    if (!r.ok) {
      setMyLook(before);
      return json.error ?? "Your clothes couldn't be saved. Please try again.";
    }
    useClub.setState((s) => (s.data?.status ? { data: { ...s.data, status: { ...s.data.status, look } } } : {}));
    return null;
  } catch {
    return "Network problem: you wear it now, but it isn't saved yet.";
  }
}

export const pointsMissing = (p: Piece): number => Math.max(0, pointsFor(p, programNow()) - earnedNow());

/** Starts a dance (again = stop), or says how many points are missing. */
export function startDance(id: DanceId): boolean {
  const p = findPiece("dance", id);
  if (!p) return false;
  if (!isOpen(p, earnedNow(), programNow())) {
    useStoreUi.getState().showToast(`${p.name} opens in ${pointsMissing(p).toLocaleString("en")} more club points`);
    return false;
  }
  triggerEmote(id);
  return true;
}
