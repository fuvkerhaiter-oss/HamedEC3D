import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import postgres, { type Sql } from "postgres";
import { buildLiveUpdate, LIVE_BASE, LIVE_UPDATE_FILE, LIVE_UPDATES } from "../../tools/db/build-live-update";
import { startTestDb, type TestDb } from "./helpers";

let t: TestDb;
let live: Sql;
const update = buildLiveUpdate();
type Row = { what: string; name: string; result: string };
const run = async (): Promise<Row[]> => (await live.unsafe(update).simple() as unknown as Row[][]).at(-1)!;

/** Everything the app can notice about the public tables. */
const shape = async (sql: Sql) => ({
  columns: await sql`select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' order by 1, 2`,
  indexes: await sql`select indexname, indexdef from pg_indexes where schemaname = 'public' order by 1`,
  checks: await sql`select conrelid::regclass::text as t, pg_get_constraintdef(oid) as def from pg_constraint where connamespace = 'public'::regnamespace order by 1, 2`,
  rls: await sql`select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by 1`,
  triggers: await sql`select tgrelid::regclass::text as t, tgname from pg_trigger where not tgisinternal order by 1, 2`,
  grants: await sql`select table_name, grantee, privilege_type from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon', 'authenticated') order by 1, 2, 3`,
});

before(async () => {
  t = await startTestDb("live-update");
  await t.sql`create database old_live`;
  live = postgres(t.db.url.replace(/\/postgres$/, "/old_live"), { max: 1, onnotice: () => {} });
  await live.unsafe(readFileSync("supabase/local/supabase_stubs.sql", "utf8")).simple();
  for (const f of readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql") && f <= LIVE_BASE).sort()) await live.unsafe(readFileSync(`supabase/migrations/${f}`, "utf8")).simple();
  await live.unsafe(readFileSync("supabase/seed.sql", "utf8")).simple();
  await live`insert into public.shop_leases (reference, shop_id, plan, months, currency, amount, regular_amount, status, brand_name, contact_name, email, category, description, country, starts_at, ends_at, hold_expires_at, terms_accepted_at)
    values ('RS-TEST01', 'shop-2', 'monthly', 1, 'EUR', 9900, 9900, 'active', 'Test brand', 'Test person', 'tenant@test.local', 'Pets', 'A test booking that must survive the update.', 'FR', now(), now() + interval '20 days', now(), now())`;
});
after(async () => {
  await live?.end({ timeout: 5 });
  await t?.close();
});

test("the file for the live database is up to date and covers every newer migration", () => {
  assert.equal(readFileSync(LIVE_UPDATE_FILE, "utf8").replace(/\r\n/g, "\n"), update, "run: npx tsx tools/db/build-live-update.ts");
  assert.deepEqual(readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql") && f > LIVE_BASE).sort(), LIVE_UPDATES.map((u) => u.file));
});

test("an old database ends up exactly like a new one, keeps its data, and a second run changes nothing", async () => {
  const [before] = await live`select (select count(*)::int from public.products) as products, (select count(*)::int from public.discounts) as discounts`;
  const first = await run();
  assert.deepEqual(first.filter((r) => r.what === "database").map((r) => r.result), ["done", "done", "done", "done", "done"]);
  assert.match(first.find((r) => r.what === "booking")!.name, /shop-2 RS-TEST01/);
  const updated = await shape(live);
  assert.deepEqual(updated, await shape(t.sql));

  const [lease] = await live`select amount, status, cancel_at_period_end from public.shop_leases where reference = 'RS-TEST01'`;
  assert.deepEqual({ ...lease }, { amount: 9900, status: "active", cancel_at_period_end: false });
  const [now] = await live`select (select count(*)::int from public.products) as products, (select count(*)::int from public.discounts) as discounts`;
  assert.deepEqual({ ...now }, { ...before });
  assert.equal((await live`select reference from backup_20261224.shop_leases`)[0]!.reference, "RS-TEST01");

  await live`update public.categories set is_active = true where slug = 'pantry'`; // the owner's later choice
  assert.deepEqual(await run(), first);
  assert.deepEqual(await shape(live), updated);
  assert.equal((await live`select is_active from public.categories where slug = 'pantry'`)[0]!.is_active, true);
});

test("a wrong database is refused and stays untouched", async () => {
  await t.sql`create database other_project`;
  const other = postgres(t.db.url.replace(/\/postgres$/, "/other_project"), { max: 1, onnotice: () => {} });
  try {
    await assert.rejects(other.unsafe(update).simple(), /not the shop's live database/);
    await other.unsafe("rollback").simple();
    assert.equal((await other`select count(*)::int as n from pg_tables where schemaname not in ('pg_catalog', 'information_schema')`)[0]!.n, 0);
  } finally {
    await other.end({ timeout: 5 });
  }
});
