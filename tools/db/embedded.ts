/**
 * LOCAL DEVELOPMENT / TEST DATABASE. Starts a real PostgreSQL server (npm `embedded-postgres`), applies the
 * Supabase stubs + every migration in supabase/migrations (tracked), and seeds sample data on first creation.
 * Production uses the hosted Supabase Postgres via DATABASE_URL instead — never this.
 */
import { execFile, type ChildProcess } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import postgres from "postgres";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const MIGRATIONS = path.join(ROOT, "supabase", "migrations");

export interface LocalDbOptions {
  name: string; // data directory name (dev, e2e, test-xyz)
  port: number;
  fresh?: boolean; // wipe the data directory first
  seed?: boolean; // apply supabase/seed.sql on first creation (default true)
  dir?: string;
}

export interface LocalDb {
  url: string;
  stop(): Promise<void>;
}

export function localDbDir(name: string): string {
  // Outside the (OneDrive-synced) project folder: a live Postgres data dir must not be synced.
  return path.join(process.env.LOCALAPPDATA ?? os.tmpdir(), "megamarket-db", name);
}

export async function applyMigrations(url: string, opts: { seed: boolean }): Promise<string[]> {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  const applied: string[] = [];
  try {
    await sql.unsafe(readFileSync(path.join(ROOT, "supabase", "local", "supabase_stubs.sql"), "utf8")).simple();
    await sql`create schema if not exists local_meta`;
    await sql`create table if not exists local_meta.migrations (name text primary key, applied_at timestamptz not null default now())`;
    const done = new Set((await sql<{ name: string }[]>`select name from local_meta.migrations`).map((r) => r.name));
    const fresh = done.size === 0;
    for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
      if (done.has(file)) continue;
      await sql.begin(async (tx) => {
        await tx.unsafe(readFileSync(path.join(MIGRATIONS, file), "utf8")).simple();
        await tx`insert into local_meta.migrations (name) values (${file})`;
      });
      applied.push(file);
    }
    if (fresh && opts.seed) await sql.unsafe(readFileSync(path.join(ROOT, "supabase", "seed.sql"), "utf8")).simple();
  } finally {
    await sql.end();
  }
  return applied;
}

/**
 * Clean shutdown. embedded-postgres kills the process tree on Windows; a helper process PostgreSQL starts at that very
 * moment survives and keeps our output pipes open, so the program that started the database never ends (seen in the
 * integration suites). pg_ctl lets the server close its own helpers first.
 */
async function stopServer(pg: EmbeddedPostgres, dir: string): Promise<void> {
  const server = pg as unknown as { process?: ChildProcess };
  const pgCtl = path.join(ROOT, "node_modules", "@embedded-postgres", "windows-x64", "native", "bin", "pg_ctl.exe");
  const running = server.process;
  if (process.platform !== "win32" || !running || running.exitCode !== null || !existsSync(pgCtl)) return pg.stop();
  const gone = new Promise<boolean>((resolve) => running.once("exit", () => resolve(true)));
  const ok = await new Promise<boolean>((resolve) => execFile(pgCtl, ["stop", "-D", dir, "-m", "fast", "-w", "-t", "20"], { windowsHide: true }, (err) => resolve(!err)));
  if (!ok || !(await Promise.race([gone, new Promise<boolean>((r) => setTimeout(() => r(false), 5000).unref())]))) return pg.stop();
  server.process = undefined; // already gone: nothing left for the package's own exit handler to kill
}

export async function startLocalDb(opts: LocalDbOptions): Promise<LocalDb> {
  const dir = opts.dir ?? localDbDir(opts.name);
  if (opts.fresh && existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  const pg = new EmbeddedPostgres({
    databaseDir: dir,
    user: "postgres",
    password: "postgres",
    port: opts.port,
    persistent: true,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: () => {},
    onError: (e) => console.error("[local-db]", String(e)),
  });
  if (!existsSync(path.join(dir, "PG_VERSION"))) await pg.initialise();
  await pg.start();
  const url = `postgres://postgres:postgres@127.0.0.1:${opts.port}/postgres`;
  await applyMigrations(url, { seed: opts.seed ?? true });
  return { url, stop: () => stopServer(pg, dir) };
}
