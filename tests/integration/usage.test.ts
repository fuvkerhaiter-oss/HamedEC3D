/** Limits watch on a real database: measuring, warnings, saving mode, upload stop, and what the nightly cleaning may delete. */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { purgeHelperRows } from "../../src/lib/usage/cleanup";
import { loadUsageState, measure, storageFull, storageUse, updateUsage, USAGE_SETTINGS_KEY } from "../../src/lib/usage/watch";
import { makeAdmin, startTestDb, type TestDb } from "./helpers";

let t: TestDb;
before(async () => {
  t = await startTestDb("usage");
});
after(() => t.close());

const visit = async (o: { returning?: boolean; bot?: boolean; daysAgo?: number; pages: string[] }) => {
  const at = new Date(Date.now() - (o.daysAgo ?? 1) * 86_400_000);
  const [v] = await t.sql<{ id: string }[]>`
    insert into public.site_visits ${t.sql({ ip: "203.0.113.7", visitor_key: "a".repeat(64), device: o.bot ? "bot" : "desktop", started_at: at, last_seen_at: at, landing_path: o.pages[0]!, last_path: o.pages.at(-1)!, page_views: o.pages.length, is_returning: !!o.returning, is_bot: !!o.bot })} returning id`;
  for (const path of o.pages) await t.sql`insert into public.site_visit_pages (visit_id, path, viewed_at) values (${v!.id}, ${path}, ${at})`;
  return v!.id;
};
const setSettings = (v: object) => t.sql`insert into public.store_settings (key, value) values (${USAGE_SETTINGS_KEY}, ${t.sql.json(v as never)}) on conflict (key) do update set value = excluded.value`;
const alerts = () => t.sql<{ title: string; severity: string }[]>`select title, severity from public.admin_notifications where kind = 'usage' order by created_at`;

test("counts people's visits of 30 days by what they cost; bots and older visits don't count", async () => {
  await visit({ pages: ["/", "/store", "/"] });
  await visit({ returning: true, pages: ["/store"] });
  await visit({ pages: ["/catalog"] });
  await visit({ bot: true, pages: ["/", "/store"] });
  await visit({ daysAgo: 45, pages: ["/"] });
  const m = await measure(t.sql);
  assert.deepEqual(m.traffic, { newVisits: 2, returningVisits: 1, newStoreVisits: 1, returningStoreVisits: 1, newHomeVisits: 1, returningHomeVisits: 0, views: 5 });
  assert.ok(m.databaseBytes > 1e6);
});

test("file storage: unknown without Supabase's file list, exact with it; uploads stop just before it is full", async () => {
  await t.sql`drop schema if exists storage cascade`;
  assert.equal(await storageUse(t.sql), null);
  assert.equal(await storageFull(t.sql), null, "unknown never blocks an upload");
  await t.sql`create schema storage`;
  await t.sql`create table storage.objects (bucket_id text, name text, metadata jsonb)`;
  await t.sql`insert into storage.objects values ('products', 'a', '{"size": 600000000}'), ('products', 'b', '{"size": 100000000}'), ('product-models', 'c', '{"size": 240000000}'), ('products', 'd', null), ('product-images', 'old', '{"size": 90000}')`;
  assert.deepEqual(await storageUse(t.sql), [{ bucket: "products", files: 3, bytes: 700e6 }, { bucket: "product-models", files: 1, bytes: 240e6 }, { bucket: "product-images", files: 1, bytes: 90e3 }], "largest first, by number and not by text");
  assert.equal(await storageFull(t.sql), null);
  await t.sql`insert into storage.objects values ('products', 'e', '{"size": 15000000}')`;
  assert.match((await storageFull(t.sql))!, /almost full/);
  await setSettings({ supabase: "pro" });
  assert.equal(await storageFull(t.sql), null, "the bigger plan has room");
  await setSettings({ supabase: "free" });
});

test("warns once per level, and again after it had gone down", async () => {
  const first = await updateUsage(t.sql);
  assert.equal(first.items[0]!.id, "storage");
  assert.equal(first.saver, false, "a full file storage isn't helped by lighter pages");
  await updateUsage(t.sql);
  assert.deepEqual((await alerts()).map((a) => a.severity), ["critical"], "one warning, not one every night");
  await t.sql`delete from storage.objects where name = 'a'`;
  await updateUsage(t.sql);
  await t.sql`insert into storage.objects values ('products', 'a', '{"size": 400000000}')`; // 755 MB
  await updateUsage(t.sql);
  assert.deepEqual((await alerts()).map((a) => a.severity), ["critical", "warning"]);
});

test("the saving mode is remembered for the website and says when it changes", async () => {
  await setSettings({ saver: "on" });
  assert.equal((await updateUsage(t.sql)).changed, true);
  assert.equal((await loadUsageState(t.sql))!.saver, true);
  assert.equal((await updateUsage(t.sql)).changed, false);
  await setSettings({ saver: "auto" });
  assert.equal((await updateUsage(t.sql)).saver, false);
});

test("nightly cleaning: only helper rows, only old ones", async () => {
  const [bot, person] = [await visit({ bot: true, daysAgo: 20, pages: ["/"] }), await visit({ daysAgo: 20, pages: ["/"] })];
  await t.sql`insert into public.admin_notifications (kind, title, body, created_at) values ('usage', 'very old', '', now() - interval '200 days')`;
  await t.sql`insert into public.automation_logs (event, message, created_at) values ('test', 'old', now() - interval '900 days')`;
  const admin = await makeAdmin(t.sql, "SUPER_ADMIN", "usage@test.local");
  await t.sql`insert into public.admin_sessions (admin_user_id, token_hash, created_at, expires_at) values
    (${admin.id}, ${"a".repeat(64)}, now() - interval '61 days', now() - interval '60 days'), (${admin.id}, ${"b".repeat(64)}, now(), now() + interval '1 day')`;
  const count = async () => (await t.sql<{ t: string; n: number }[]>`
    select 'orders' as t, count(*)::int as n from public.orders union all select 'audit', count(*)::int from public.admin_activity_log
    union all select 'automation', count(*)::int from public.automation_logs
    union all select 'emails', count(*)::int from public.email_outbox union all select 'products', count(*)::int from public.products order by 1`).map((r) => `${r.t} ${r.n}`);
  const before = await count();
  const r = await purgeHelperRows(t.sql);
  assert.deepEqual(r, { botVisits: 1, adminSessions: 1, alerts: 1, shopStats: 0 });
  const left = await t.sql<{ id: string }[]>`select id from public.site_visits where id in (${bot}, ${person})`;
  assert.deepEqual(left.map((v) => v.id), [person]);
  assert.deepEqual((await t.sql<{ token_hash: string }[]>`select token_hash from public.admin_sessions`).map((s) => s.token_hash[0]), ["b"], "a session still in use stays");
  assert.deepEqual(await count(), before, "orders, products and every history stay");
});
