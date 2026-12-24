/** Plan limits: estimate, levels, automatic saving mode; which pushes need a deployment. */
import assert from "node:assert/strict";
import test from "node:test";
import { usageSettings } from "../../src/lib/usage/limits";
import { estimateTraffic, fmtBytes, saverActive, usageItems, type Measured, type Traffic } from "../../src/lib/usage/report";
import { decide } from "../../tools/ops/needs-deploy.mjs";

const none: Traffic = { newVisits: 0, returningVisits: 0, newStoreVisits: 0, returningStoreVisits: 0, newHomeVisits: 0, returningHomeVisits: 0, views: 0 };
const at = (traffic: Partial<Traffic>, databaseBytes = 40e6, storageBytes: number | null = 10e6): Measured => ({ at: "2026-12-24T00:00:00.000Z", databaseBytes, storageBytes, storageFiles: 1, traffic: { ...none, ...traffic } });
const free = usageSettings(null);

test("settings: anything unknown means the free plans and automatic saving", () => {
  assert.deepEqual(free, { supabase: "free", vercel: "free", saver: "auto" });
  assert.deepEqual(usageSettings({ supabase: "pro", vercel: 3, saver: "on" }), { supabase: "pro", vercel: "free", saver: "on" });
});

test("a returning visitor costs a fraction of a new one", () => {
  const first = estimateTraffic({ ...none, newVisits: 1, newHomeVisits: 1, newStoreVisits: 1, views: 2 }).transfer;
  const again = estimateTraffic({ ...none, returningVisits: 1, returningHomeVisits: 1, returningStoreVisits: 1, views: 2 }).transfer;
  assert.ok(first > 15e6 && first < 25e6 && again < first / 20);
});

test("items: fullest first, unknown storage and unlimited plans left out", () => {
  const items = usageItems(at({}, 450e6, null), free);
  assert.equal(items[0]!.id, "database");
  assert.equal(items[0]!.level, "high");
  assert.ok(!items.some((i) => i.id === "storage"));
  assert.deepEqual(usageItems(at({}), { ...free, vercel: "pro" }).map((i) => i.id).sort(), ["database", "storage"]);
});

test("saving mode: on from 80 %, off below 70 %, only for visitor limits, and the owner's choice wins", () => {
  const visits = (n: number) => usageItems(at({ newVisits: n, newHomeVisits: n }), free);
  assert.equal(saverActive(visits(1000), free, false), false);
  assert.equal(saverActive(visits(9000), free, false), true);
  const between = visits(6800); // about 75 %
  assert.ok(between[0]!.share > 0.7 && between[0]!.share < 0.8, String(between[0]!.share));
  assert.equal(saverActive(between, free, false), false);
  assert.equal(saverActive(between, free, true), true);
  assert.equal(saverActive(usageItems(at({}, 499e6), free), free, false), false, "a full database isn't helped by lighter pages");
  assert.equal(saverActive(visits(9000), { ...free, saver: "off" }, true), false);
  assert.equal(saverActive([], { ...free, saver: "on" }, false), true);
});

test("sizes are written for people", () => {
  assert.deepEqual([fmtBytes(12_300), fmtBytes(4_560_000), fmtBytes(456_000_000), fmtBytes(1_250_000_000)], ["12 KB", "4.6 MB", "456 MB", "1.25 GB"]);
});

test("only changes to the website cause a deployment", () => {
  assert.equal(decide(["README.md", "docs/a.sql", "tests/unit/a.test.ts", "tools/ops/x.mjs", ".github/workflows/ci.yml"]), "skip");
  for (const files of [["README.md", "src/app/page.tsx"], ["public/video/a.mp4"], ["package.json"], ["vercel.json"], ["next.config.ts"], [], null]) assert.equal(decide(files), "build", String(files));
});
