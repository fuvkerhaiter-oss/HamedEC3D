/** Usage watch (server): measures, remembers the result, warns the owner, switches the saving mode, stops uploads when full. */
import type { Db } from "../db/client";
import { clearDedupe, notify } from "../admin/services/notifications";
import { getSetting } from "../admin/services/settings";
import { logError } from "../log";
import { PLANS, STOP_UPLOADS_AT, usageSettings, type UsageSettings } from "./limits";
import { fmtBytes, saverActive, usageItems, type Measured, type Traffic, type UsageItem } from "./report";

export const USAGE_SETTINGS_KEY = "usage.settings";
export const USAGE_STATE_KEY = "usage.state";

export interface UsageState {
  measured: Measured;
  saver: boolean;
}

export interface FileGroup {
  bucket: string;
  files: number;
  bytes: number;
}

/** File sizes from Supabase's own list of stored files; null when it can't be read from this database. */
export async function storageUse(db: Db): Promise<FileGroup[] | null> {
  try {
    const rows = await db<{ bucket: string; files: number; bytes: string }[]>`
      select bucket_id as bucket, count(*)::int as files, coalesce(sum((metadata->>'size')::bigint), 0)::text as bytes
        from storage.objects group by bucket_id order by coalesce(sum((metadata->>'size')::bigint), 0) desc`;
    return rows.map((r) => ({ bucket: r.bucket, files: r.files, bytes: Number(r.bytes) }));
  } catch {
    return null;
  }
}

async function readTraffic(db: Db): Promise<Traffic> {
  const [r] = await db<Record<keyof Traffic, number>[]>`
    with v as (
      select id, is_returning, page_views from public.site_visits where not is_bot and started_at > now() - interval '30 days'
    ), p as (
      select visit_id, bool_or(path = '/') as home, bool_or(path = '/store') as store from public.site_visit_pages
       where viewed_at > now() - interval '31 days' and path in ('/', '/store') group by visit_id
    )
    select count(*) filter (where not is_returning)::int as "newVisits", count(*) filter (where is_returning)::int as "returningVisits",
           count(*) filter (where not is_returning and p.store)::int as "newStoreVisits", count(*) filter (where is_returning and p.store)::int as "returningStoreVisits",
           count(*) filter (where not is_returning and p.home)::int as "newHomeVisits", count(*) filter (where is_returning and p.home)::int as "returningHomeVisits",
           coalesce(sum(page_views), 0)::int as views
      from v left join p on p.visit_id = v.id`;
  return r!;
}

export async function measure(db: Db, now = new Date()): Promise<Measured> {
  const [[size], files, traffic] = await Promise.all([db<{ bytes: string }[]>`select pg_database_size(current_database())::text as bytes`, storageUse(db), readTraffic(db)]);
  return {
    at: now.toISOString(),
    databaseBytes: Number(size!.bytes),
    storageBytes: files ? files.reduce((n, f) => n + f.bytes, 0) : null,
    storageFiles: files ? files.reduce((n, f) => n + f.files, 0) : null,
    traffic,
  };
}

export const loadUsageSettings = async (db: Db): Promise<UsageSettings> => usageSettings(await getSetting(db, USAGE_SETTINGS_KEY));

export async function loadUsageState(db: Db): Promise<UsageState | null> {
  const v = (await getSetting(db, USAGE_STATE_KEY)) as UsageState | null;
  return v && typeof v === "object" && v.measured ? v : null;
}

const alertKey = (i: Pick<UsageItem, "id">, level: "warn" | "high") => `usage:${i.id}:${level}`;

async function alertOwner(db: Db, items: readonly UsageItem[]): Promise<void> {
  for (const i of items) {
    for (const level of ["warn", "high"] as const) if (i.level !== level && !(level === "warn" && i.level === "high")) await clearDedupe(db, alertKey(i, level));
    if (i.level === "ok") continue;
    const amount = (n: number) => (i.unit === "bytes" ? fmtBytes(n) : Math.round(n).toLocaleString("en"));
    await notify(db, {
      kind: "usage", severity: i.level === "high" ? "critical" : "warning", link: "/admin/usage", dedupeKey: alertKey(i, i.level),
      title: `${i.label}: ${Math.round(i.share * 100)}% used`,
      body: `${i.exact ? "" : "About "}${amount(i.used)} of ${amount(i.limit)}. Open “Limits & savings” to see what you can do.`,
    });
  }
}

/** Measures now, warns when a limit comes near and works out the saving mode. Returns whether the saving mode changed. */
export async function updateUsage(db: Db): Promise<UsageState & { items: UsageItem[]; changed: boolean }> {
  const [measured, settings, before] = await Promise.all([measure(db), loadUsageSettings(db), loadUsageState(db)]);
  const items = usageItems(measured, settings);
  const saver = saverActive(items, settings, before?.saver ?? false);
  const state: UsageState = { measured, saver };
  await db`
    insert into public.store_settings (key, value, updated_at) values (${USAGE_STATE_KEY}, ${db.json(JSON.parse(JSON.stringify(state)))}, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()`;
  await alertOwner(db, items);
  return { ...state, items, changed: saver !== (before?.saver ?? false) };
}

/** Before saving a file: a message when the file storage is nearly full, else null. Never blocks because of a read error. */
export async function storageFull(db: Db): Promise<string | null> {
  try {
    const [files, settings] = await Promise.all([storageUse(db), loadUsageSettings(db)]);
    if (!files) return null;
    const used = files.reduce((n, f) => n + f.bytes, 0);
    return used >= PLANS.supabase[settings.supabase].storage * STOP_UPLOADS_AT ? "The file storage is almost full, so new files can't be added right now. Remove pictures you no longer use and try again." : null;
  } catch (e) {
    logError("storage check failed", e);
    return null;
  }
}
