import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ASSET_LICENCES, licenceConfirmed, parseLicenceRegister, XMAS_SONG_FILE } from "../../src/lib/launch/asset-licences";

const md = readFileSync(new URL("../../ASSET_INVENTORY.md", import.meta.url), "utf8");

test("the code's licence register matches ASSET_INVENTORY.md exactly (file, confirmed, in use)", () => {
  const parsed = parseLicenceRegister(md);
  assert.ok(parsed.length >= 5, "register table found");
  assert.deepEqual(parsed, [...ASSET_LICENCES]);
});

test("parser: confirmed only when the Status cell starts with 'confirmed'; 'not in use' rows are not served", () => {
  const sample = [
    "## Licence register — ACTION NEEDED",
    "| Served file | Source | Author | Licence | Proof | Status |",
    "|---|---|---|---|---|---|",
    "| `a.glb` | x | ? | ? | — | **UNKNOWN — confirm first** |",
    "| `b.mp3` | x | Jo | CC0 | link | confirmed (CC0) |",
    "| (c — not served) | x | ? | ? | — | not in use |",
    "### Withdrawn",
    "| File | Why |",
    "| `d` | e |",
  ].join("\n");
  assert.deepEqual(parseLicenceRegister(sample), [
    { file: "a.glb", confirmed: false, inUse: true },
    { file: "b.mp3", confirmed: true, inUse: true },
    { file: "(c — not served)", confirmed: false, inUse: false },
  ]);
});

test("Christmas music licence is not confirmed in the register (so the code keeps it off)", () => {
  assert.equal(licenceConfirmed(XMAS_SONG_FILE), /\| `public\/audio\/xmas\/christmas-song\.mp3` \|[^\n]*\| confirmed/i.test(md));
});
