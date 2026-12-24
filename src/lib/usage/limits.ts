/**
 * What the hosting plans include per month (sizes: at any moment). From the official pages, checked on 24 Dec 2026:
 * supabase.com/docs/guides/platform/billing-on-supabase and vercel.com/docs/plans/hobby.
 */
const MB = 1_000_000;
const GB = 1_000 * MB;

export const PLANS = {
  supabase: {
    free: { label: "Free", database: 500 * MB, storage: 1 * GB, downloads: 5 * GB },
    pro: { label: "Pro", database: 8 * GB, storage: 100 * GB, downloads: 250 * GB },
  },
  // Vercel's own numbers for Pro are not on the pages checked, so the paid plan is not measured against a limit here.
  vercel: {
    free: { label: "Hobby (free)", transfer: 100 * GB, requests: 1_000_000, calls: 1_000_000 },
    pro: { label: "Pro", transfer: null, requests: null, calls: null },
  },
} as const;

export type Plan = "free" | "pro";
export type SaverMode = "auto" | "on" | "off";

export interface UsageSettings {
  supabase: Plan;
  vercel: Plan;
  saver: SaverMode;
}

export const DEFAULT_USAGE_SETTINGS: UsageSettings = { supabase: "free", vercel: "free", saver: "auto" };

export function usageSettings(raw: unknown): UsageSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const plan = (v: unknown): Plan => (v === "pro" ? "pro" : "free");
  return { supabase: plan(r.supabase), vercel: plan(r.vercel), saver: r.saver === "on" || r.saver === "off" ? r.saver : "auto" };
}

/** Where a warning starts, where saving starts by itself, and where uploads stop. */
export const WARN_AT = 0.7;
export const SAVE_AT = 0.8;
export const STOP_UPLOADS_AT = 0.95;
