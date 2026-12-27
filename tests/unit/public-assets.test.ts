/**
 * Files in public/ are kept by browsers and the CDN for a year (next.config.ts), so a file must never change under its
 * old name: visitors would keep the old one. They also decide how much of the hosting's monthly transfer a visit costs.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import test from "node:test";
import known from "./public-assets.json";

const files = ["audio", "fonts", "images", "models", "video", "voice"].flatMap((dir) =>
  readdirSync(`public/${dir}`, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => `${e.parentPath}/${e.name}`.replaceAll("\\", "/").slice("public/".length)),
);
const hash = (f: string) => {
  const data = readFileSync(`public/${f}`);
  return createHash("sha256").update(/\.(json|txt)$/.test(f) ? data.toString("utf8").replace(/\r/g, "") : data).digest("hex").slice(0, 16);
};

test("a changed file gets a new name", () => {
  const list = known as Record<string, string>;
  for (const f of files) {
    if (!list[f]) assert.fail(`${f} is new: add "${f}": "${hash(f)}" to tests/unit/public-assets.json`);
    assert.equal(hash(f), list[f], `${f} changed but kept its name. Rename it (e.g. name.v2.ext), update the code that loads it and the list in tests/unit/public-assets.json`);
  }
  for (const f of Object.keys(list)) assert.ok(files.includes(f), `${f} no longer exists: remove it from tests/unit/public-assets.json`);
});

test("one visit stays affordable", () => {
  const mb = (list: string[]) => list.reduce((n, f) => n + statSync(`public/${f}`).size, 0) / 1e6;
  const always = files.filter((f) => /^(fonts|images\/mall|models\/props)\//.test(f));
  assert.ok(mb(always) < 4.5, `the 3D store always loads ${mb(always).toFixed(1)} MB of files; make them smaller (tools/assets/optimize-glb.mjs)`);
  assert.ok(mb(files.filter((f) => /xmas/.test(f) && !f.startsWith("audio/"))) < 6, "Christmas decoration");
  for (const f of files) assert.ok(statSync(`public/${f}`).size < 11e6, `${f} is too large`);
});
