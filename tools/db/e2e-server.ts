/**
 * Playwright web server: fresh local PostgreSQL (migrations + seed) → `next build` → `next start`,
 * with DATABASE_URL pointing at that database. Test-only; never touches the dev or hosted DB.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { startLocalDb } from "./embedded";
import { createSql } from "../../src/lib/db/client";
import { startModelStandIn } from "../../tests/helpers/model-server";
import { startRooms } from "../../tests/helpers/rooms-server";

const port = Number(process.env.E2E_PORT ?? 3100);
const dbPort = Number(process.env.E2E_DB_PORT ?? 54340);
// One data folder per port: a Postgres left running by an interrupted run keeps its folder locked, and
// another port can then still get a truly fresh database (E2E_DB_PORT=...).
const db = await startLocalDb({ name: `e2e-${dbPort}`, port: dbPort, fresh: true });
console.log(`[e2e] database ready on ${dbPort}`);
// The AI assistant is on in these tests and talks to a stand-in on this computer: no key, no cost, always the same answers.
const setup = createSql(db.url, 1);
await setup`insert into public.store_settings (key, value) values ('agent.settings', ${setup.json({ shoppers: true, renters: true })}) on conflict (key) do update set value = excluded.value`;
await setup.end();
const modelUrl = await startModelStandIn();
// The rooms of the 3D store: the real relay code, on this computer (tests/e2e/rooms.spec.ts knows the port).
const rooms = await startRooms(port + 30, [`http://localhost:${port}`]);
// Public data an earlier build has cached (products of another database) must not end up in these pages.
rmSync(path.resolve(import.meta.dirname, "..", "..", ".next", "cache", "fetch-cache"), { recursive: true, force: true });
// Product images go to a throwaway folder (local media driver; no Supabase keys in tests).
const mediaDir = mkdtempSync(path.join(os.tmpdir(), "mm-e2e-media-"));
const env = { ...process.env, DATABASE_URL: db.url, NEXT_PUBLIC_SITE_URL: `http://localhost:${port}`, LOCAL_MEDIA_DIR: mediaDir, MEDIA_STORAGE: "local-test-only", SHOW_SAMPLE_PRODUCTS: "true", NEXT_PUBLIC_SUPABASE_URL: "", SUPABASE_SECRET_KEY: "",
  RESEND_API_KEY: "", VERCEL: "", NVIDIA_API_KEY: "", AGENT_STAND_IN_URL: modelUrl, NEXT_PUBLIC_ROOMS_URL: rooms.url }; // never send real email from tests, whatever .env.local holds
const child = spawn(`npm run build && npx next start -p ${port}`, { shell: true, stdio: "inherit", env });
let stopping = false;
const stop = async (code = 0) => {
  if (stopping) return;
  stopping = true;
  child.kill();
  await db.stop().catch(() => {});
  process.exit(code);
};
child.on("exit", (code) => void stop(code ?? 0));
process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());
