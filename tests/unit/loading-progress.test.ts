import assert from "node:assert/strict";
import test from "node:test";
import { doorProgress, FIRST_FILES } from "../../src/features/store3d/hud/loading-progress";

test("the loading counter only ever goes up, and reaches 100 only when the doors open", () => {
  let p = 0;
  for (let files = 0; files <= FIRST_FILES * 3; files++) {
    const next = doorProgress(p, files, 0, false);
    assert.ok(next >= p && next <= 50, "files alone never claim more than half");
    p = next;
  }
  assert.equal(p, 50);
  // A new batch starting (the counter of the loader restarts) changes nothing.
  assert.equal(doorProgress(p, 0, 0, false), 50);
  for (let built = 0; built <= 1; built += 0.05) {
    const next = doorProgress(p, FIRST_FILES, built, false);
    assert.ok(next >= p && next < 100);
    p = next;
  }
  assert.equal(doorProgress(p, FIRST_FILES, 1, false), 98);
  assert.equal(doorProgress(98, 3, 1, true), 100);
});
