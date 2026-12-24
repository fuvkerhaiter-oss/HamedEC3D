import { test } from "node:test";
import assert from "node:assert/strict";
import {
  XMAS_LIGHT_SPANS,
  XMAS_ORNAMENTS,
  XMAS_TREE,
  XMAS_WALL_WREATHS,
  christmasColliders,
  isChristmasSeason,
} from "../../src/features/store3d/env/christmas";
import { CHECKOUT_DESK, COLUMNS, HALL, HOUSE_SHELVES, ROTUNDA, STAGE, STORE_CONFIG, STORE_ENV, WALL_PLAN, luckyWheelCollider, shelfBox, supportersStandCollider, updatesDisplayCollider } from "../../src/features/store3d/env/hall";
import { MALL } from "../../src/features/store3d/env/mall";
import type { Box } from "../../src/features/store3d/env/types";

const overlaps = (a: Box, b: Box, pad = 0) =>
  a.min[0] - pad < b.max[0] && a.max[0] + pad > b.min[0] && a.min[2] - pad < b.max[2] && a.max[2] + pad > b.min[2];

test("christmas season: 15 Nov – 7 Jan, with an on/off override", () => {
  assert.equal(isChristmasSeason(new Date(2026, 10, 14)), false);
  assert.equal(isChristmasSeason(new Date(2026, 10, 15)), true);
  assert.equal(isChristmasSeason(new Date(2026, 11, 31)), true);
  assert.equal(isChristmasSeason(new Date(2027, 0, 7)), true);
  assert.equal(isChristmasSeason(new Date(2027, 0, 8)), false);
  assert.equal(isChristmasSeason(new Date(2026, 6, 1), "on"), true);
  assert.equal(isChristmasSeason(new Date(2026, 11, 24), "off"), false);
});

test("christmas props stay inside the hall and clear of the spawn, the way to the gate and everything else in it", () => {
  const { min, max } = STORE_ENV.interior;
  const [sx, , sz] = STORE_CONFIG.spawn;
  const post = (x: number, z: number, h: number): Box => ({ min: [x - h, 0, z - h], max: [x + h, 2, z + h] });
  const others = [luckyWheelCollider(), supportersStandCollider(), updatesDisplayCollider(), CHECKOUT_DESK, post(STAGE.x, STAGE.z, STAGE.r), ...COLUMNS.map((c) => post(c.x, c.z, 0.6)), ...HOUSE_SHELVES.map(shelfBox)];
  const gate: Box = { min: [MALL.gate.x0 - 6, 0, HALL.zc - 3], max: [MALL.gate.x0, 2, HALL.zc + 3] };
  for (const b of christmasColliders()) {
    assert.ok(b.min[0] > min[0] && b.max[0] < max[0] && b.min[2] > min[2] && b.max[2] < max[2], `inside the hall: ${JSON.stringify(b)}`);
    assert.ok(!(sx > b.min[0] - 1 && sx < b.max[0] + 1 && sz > b.min[2] - 1 && sz < b.max[2] + 1), "spawn is clear");
    for (const o of others) assert.ok(!overlaps(b, o), `clear of ${JSON.stringify(o)}: ${JSON.stringify(b)}`);
    assert.ok(!overlaps(b, gate), "the way to the gate stays free");
  }
});

test("christmas tree stands against the left wall and leaves the way to the mall open", () => {
  const { min, max } = STORE_ENV.interior;
  const gapToWall = XMAS_TREE.z - XMAS_TREE.radius - min[2];
  assert.ok(gapToWall >= 0 && gapToWall < 0.6, `against the wall (gap ${gapToWall.toFixed(2)} m)`);
  assert.ok(max[2] - (XMAS_TREE.z + XMAS_TREE.radius) > 8, "more than 8 m free beside it");
});

test("decoration on the walls and the dome follows the hall it hangs in", () => {
  const near = (a: number, b: number) => Math.abs(a - b) < 1;
  const ledge = XMAS_LIGHT_SPANS.filter((s) => s.from[1] === s.to[1] && s.y < 7);
  assert.equal(ledge.length, HALL.bays * 2);
  for (const s of ledge) {
    assert.ok(near(s.from[1], HALL.z0) || near(s.from[1], HALL.z1));
    assert.ok(Math.abs(s.to[0] - s.from[0] - HALL.bay) < 1e-9 && s.y < HALL.storey);
  }
  const dome = XMAS_LIGHT_SPANS.filter((s) => s.y > 7);
  assert.equal(dome.length, ROTUNDA.columns);
  for (const s of dome) assert.ok(COLUMNS.some((c) => Math.hypot(c.x - s.from[0], c.z - s.from[1]) < 0.01), "hung from a column");
  for (const [x, y, z, yaw] of XMAS_WALL_WREATHS) {
    assert.ok(near(z, yaw === 0 ? HALL.z0 : HALL.z1) && y + 1 < HALL.storey);
    assert.ok(yaw !== 0 || Math.abs(x - WALL_PLAN.x) > WALL_PLAN.w / 2, "not over the mall's plan");
  }
});

test("string lights and ornaments hang well above head height and below the ceiling", () => {
  for (const s of XMAS_LIGHT_SPANS) {
    assert.ok(s.y < STORE_ENV.ceilingY && s.y - 1 > 2.6, `span at ${s.y}`);
  }
  for (const [, , top] of XMAS_ORNAMENTS) assert.ok(top - 0.9 > 2.5 && top < STORE_ENV.ceilingY);
});
