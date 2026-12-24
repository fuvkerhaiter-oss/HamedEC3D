/**
 * Rules of the rewards club: how points are earned, the levels, and what points buy. Pure (no database, no validation
 * library: see program-schema.ts), so the browser can use it too. The owner's values are stored in store_settings 'club.program'.
 */
import type { ClubProgram } from "./program-schema";

export type { ClubProgram };

/** Version of the club rules people accept when they join (/club#rules). Raise it when they change for members. */
export const CLUB_TERMS_VERSION = "2026-12";
export const CLUB_SETTING = "club.program";
const BPS = 10_000;

export type ClubReward = ClubProgram["rewards"][number];

export const DEFAULT_PROGRAM: ClubProgram = {
  enabled: true,
  pointsPerUnit: 1,
  holdDays: 14,
  welcomePoints: 20,
  questPoints: 2,
  spinMax: 3,
  voucherDays: 90,
  levels: [
    { name: "Puppy", from: 0, bonusBps: 10_000 },
    { name: "Explorer", from: 100, bonusBps: 11_000 },
    { name: "Adventurer", from: 300, bonusBps: 12_500 },
    { name: "Pack Leader", from: 800, bonusBps: 15_000 },
    { name: "Legend", from: 2000, bonusBps: 20_000 },
  ],
  rewards: [
    { id: "small", points: 100, amount: 300, minOrder: 2000 },
    { id: "medium", points: 250, amount: 800, minOrder: 3500 },
    { id: "large", points: 500, amount: 1800, minOrder: 6000 },
  ],
  notice: "",
};

/** Small things to discover in the mall; each one counts once per member. */
export const QUESTS = {
  golden: { title: "Walk down Golden Avenue", done: "You found Golden Avenue" },
  garden: { title: "Walk down Garden Avenue", done: "You found Garden Avenue" },
  welcome: { title: "Find the giant gifts in Welcome Court", done: "You found Welcome Court" },
  fountain: { title: "Find the fountain", done: "You found Fountain Court" },
  park: { title: "Visit the pet park", done: "You found the pet park" },
  wheel: { title: "Spin the lucky wheel", done: "You spun the lucky wheel" },
} as const;
export type QuestId = keyof typeof QUESTS;
export const QUEST_IDS = Object.keys(QUESTS) as QuestId[];

/** 1-based level for the points earned so far. */
export function levelOf(p: Pick<ClubProgram, "levels">, earned: number): number {
  let n = 1;
  p.levels.forEach((l, i) => {
    if (earned >= l.from) n = i + 1;
  });
  return n;
}

export interface LevelProgress {
  level: number;
  name: string;
  bonusBps: number;
  next: { name: string; from: number; missing: number } | null;
  /** 0–100 on the way to the next level. */
  percent: number;
}
export function levelProgress(p: Pick<ClubProgram, "levels">, earned: number): LevelProgress {
  const level = levelOf(p, earned);
  const cur = p.levels[level - 1]!;
  const next = p.levels[level] ?? null;
  return {
    level,
    name: cur.name,
    bonusBps: cur.bonusBps,
    next: next && { name: next.name, from: next.from, missing: next.from - earned },
    percent: next ? Math.min(100, Math.max(0, Math.floor(((earned - cur.from) * 100) / (next.from - cur.from)))) : 100,
  };
}

/** Points for an order: whole units of money spent on products × level bonus × event bonus, rounded down. */
export function pointsForOrder(p: Pick<ClubProgram, "pointsPerUnit">, productsPaid: number, bonusBps = BPS, eventBps = BPS): number {
  if (!Number.isSafeInteger(productsPaid)) throw new Error("amount must be integer minor units");
  if (productsPaid <= 0) return 0;
  const base = Math.floor(productsPaid / 100) * p.pointsPerUnit;
  return Math.floor((Math.floor((base * bonusBps) / BPS) * eventBps) / BPS);
}

/** "×1.25" */
export const bonusText = (bps: number) => `×${(bps / BPS).toLocaleString("en", { maximumFractionDigits: 2 })}`;
