/** Pure part of the usage watch: traffic estimate, levels, and when the saving mode switches. No database here. */
import { PLANS, SAVE_AT, WARN_AT, type UsageSettings } from "./limits";

/** Visits of the last 30 days, from our own visitor log. */
export interface Traffic {
  /** Visits by browsers not seen before (they download everything) and by returning ones (they have most of it). */
  newVisits: number;
  returningVisits: number;
  /** Visits (new / returning) that opened the 3D store, and those that saw the homepage. */
  newStoreVisits: number;
  returningStoreVisits: number;
  newHomeVisits: number;
  returningHomeVisits: number;
  views: number;
}

export interface Measured {
  /** ISO time. */
  at: string;
  databaseBytes: number;
  /** null = could not be read (e.g. the storage tables are not in this database). */
  storageBytes: number | null;
  storageFiles: number | null;
  traffic: Traffic;
}

/**
 * Measured on a production build on 24 Dec 2026 with an empty browser and compressed files; the homepage includes the
 * whole film, the store the Christmas decoration and the music. Real visitors often leave earlier, so the estimate is on
 * the high side on purpose. (Measuring in a browser on a computer whose virus scanner reads web traffic gives too much:
 * it unpacks the files.)
 */
const COST = {
  firstPage: { bytes: 600_000, requests: 28 },
  home: { bytes: 10_500_000, requests: 10, again: 150_000 },
  store: { bytes: 9_400_000, requests: 35, again: 400_000 },
  view: { bytes: 90_000, requests: 6, calls: 2 },
};

export function estimateTraffic(t: Traffic): { transfer: number; requests: number; calls: number } {
  const visits = t.newVisits + t.returningVisits;
  return {
    transfer:
      t.newVisits * COST.firstPage.bytes + t.newHomeVisits * COST.home.bytes + t.newStoreVisits * COST.store.bytes +
      t.returningHomeVisits * COST.home.again + t.returningStoreVisits * COST.store.again + t.views * COST.view.bytes,
    requests: t.newVisits * COST.firstPage.requests + t.newHomeVisits * COST.home.requests + t.newStoreVisits * COST.store.requests + t.views * COST.view.requests,
    calls: visits * 2 + t.views * COST.view.calls,
  };
}

export type Level = "ok" | "warn" | "high";
export const levelOf = (share: number): Level => (share >= SAVE_AT ? "high" : share >= WARN_AT ? "warn" : "ok");

export interface UsageItem {
  id: "database" | "storage" | "transfer" | "requests" | "calls";
  label: string;
  used: number;
  limit: number;
  share: number;
  level: Level;
  unit: "bytes" | "count";
  exact: boolean;
}

/** Everything that has a limit on the chosen plans, fullest first. */
export function usageItems(m: Measured, s: UsageSettings): UsageItem[] {
  const sb = PLANS.supabase[s.supabase];
  const vc = PLANS.vercel[s.vercel];
  const est = estimateTraffic(m.traffic);
  const rows: [UsageItem["id"], string, number | null, number | null, UsageItem["unit"], boolean][] = [
    ["database", "Supabase database", m.databaseBytes, sb.database, "bytes", true],
    ["storage", "Supabase file storage", m.storageBytes, sb.storage, "bytes", true],
    ["transfer", "Vercel downloads by visitors (30 days)", est.transfer, vc.transfer, "bytes", false],
    ["requests", "Vercel requests (30 days)", est.requests, vc.requests, "count", false],
    ["calls", "Vercel server calls (30 days)", est.calls, vc.calls, "count", false],
  ];
  return rows
    .flatMap(([id, label, used, limit, unit, exact]) => (used === null || limit === null ? [] : [{ id, label, used, limit, unit, exact, share: used / limit, level: levelOf(used / limit) }]))
    .sort((a, b) => b.share - a.share);
}

/** Saving helps against visitor traffic only; a full database or file storage needs cleaning, not lighter pages. */
const TRAFFIC: readonly UsageItem["id"][] = ["transfer", "requests", "calls"];

/** Automatic: on from 80 %, off again only below 70 %, so it doesn't flip back and forth. */
export function saverActive(items: readonly UsageItem[], s: UsageSettings, before: boolean): boolean {
  if (s.saver !== "auto") return s.saver === "on";
  const top = Math.max(0, ...items.filter((i) => TRAFFIC.includes(i.id)).map((i) => i.share));
  return top >= SAVE_AT || (before && top >= WARN_AT);
}

export function fmtBytes(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toLocaleString("en", { maximumFractionDigits: 2 })} GB`;
  if (n >= 1e6) return `${(n / 1e6).toLocaleString("en", { maximumFractionDigits: n >= 1e8 ? 0 : 1 })} MB`;
  return `${Math.round(n / 1e3).toLocaleString("en")} KB`;
}
