import assert from "node:assert/strict";
import { test } from "node:test";
import { CAMERA_WAY, openWay, rollAway, SHOW, stepForward } from "../../src/features/store3d/avatar/dance-spot";
import type { Rect } from "../../src/features/store3d/collision";
import { STORE_CONFIG } from "../../src/features/store3d/env/hall";
import { hallObstacles } from "../../src/features/store3d/obstacles";

const wall = (minX: number, maxX: number): Rect => ({ minX, maxX, minZ: -5, maxZ: 5, maxY: 3 }) as Rect;

test("a visitor who dances right at the doors is seen from head to feet", () => {
  const rects = hallObstacles();
  const [x, , z] = STORE_CONFIG.spawn;
  assert.ok(openWay(rects, x, z, -1, 0, SHOW.far, CAMERA_WAY) < 1.5, "the doors are close behind");
  const lead = stepForward(rects, x, z, 1, 0);
  assert.ok(openWay(rects, x + lead, z, -1, 0, SHOW.far, CAMERA_WAY) >= SHOW.far - 0.15, String(lead));
  // The trolley still stands clear in front of the dancer.
  assert.ok(rollAway(rects, x, z, 1, 0, lead) - lead > 0.6);
});

test("with room behind nobody steps forward; between two walls nobody walks into the trolley", () => {
  assert.equal(stepForward([], 0, 0, 1, 0), 0);
  assert.equal(stepForward([wall(-9, -4)], 0, 0, 1, 0), 0);
  assert.equal(stepForward([wall(-2, -1), wall(2, 3)], 0, 0, 1, 0), 0);
  const some = stepForward([wall(-2, -1), wall(3.5, 4)], 0, 0, 1, 0);
  assert.ok(some > 0.5 && some < 1, String(some));
});
