import { test } from "node:test";
import assert from "node:assert/strict";
import { headingUpRotation, mapHeading, shelfLabels } from "../../src/features/store3d/map/map-geometry";
import { planTiles, SITE } from "../../src/features/mall-plan/plan-data";
import { STORE_ENV } from "../../src/features/store3d/env/hall";
import { MALL } from "../../src/features/store3d/env/mall";

test("the plan shows the whole site: entrance hall, both avenues and every shop room", () => {
  const { min, max } = STORE_ENV.interior;
  for (const [x, z] of [[min[0], min[2]], [max[0], max[2]], [MALL.x0, MALL.z0], [MALL.x1, MALL.z1]] as const)
    assert.ok(x >= SITE.minX && x <= SITE.maxX && z >= SITE.minZ && z <= SITE.maxZ, `${x},${z} on the plan`);
  const tiles = planTiles(null);
  assert.equal(tiles.length, 40);
  for (const t of tiles) {
    assert.ok(t.x > SITE.minX && t.x + t.w < SITE.maxX && t.y > SITE.minZ && t.y + t.h < SITE.maxZ, `${t.unit.id} on the plan`);
    assert.ok(t.free, "nothing is shown as rented when nothing is known");
  }
});

test("shop rooms don't overlap on the plan", () => {
  const tiles = planTiles(null);
  tiles.forEach((a, i) =>
    tiles.slice(i + 1).forEach((b) => {
      const over = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.01 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.01;
      assert.ok(!over, `${a.unit.id} and ${b.unit.id}`);
    }),
  );
});

const near = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 1e-9;

test("player heading: yaw 0 looks −z (map up), −90° looks +x (map right)", () => {
  assert.ok(near(mapHeading(0), -Math.PI / 2), "up");
  assert.ok(near(mapHeading(-Math.PI / 2), 0), "right");
  assert.ok(near(mapHeading(Math.PI), Math.PI / 2), "down");
});

test("the map is not mirrored: what is on the shopper's right is on the arrow's right", () => {
  // Facing +x (yaw −90°), the shopper's right hand points to +z (three.js: right = forward × up); maps draw +z down.
  const h = mapHeading(-Math.PI / 2);
  assert.ok(Math.sin(h + Math.PI / 2) > 0, "same side");
});

test("heading-up rotation turns the heading to screen up", () => {
  for (const yaw of [0, 1, -2, 3]) assert.ok(near(mapHeading(yaw) + headingUpRotation(mapHeading(yaw)), -Math.PI / 2));
});

test("shelf signs become one label each: where to stand in front of the shelf, looking back at it", () => {
  const [south, north] = shelfLabels([
    { text: "Dog food", position: [10, 3, -9], rotationY: 0 },
    { text: "Cat toys", position: [14, 3, 10], rotationY: Math.PI },
  ]);
  assert.deepEqual([south!.text, south!.x], ["Dog food", 10]);
  assert.ok(south!.z > -9 + 1, "in front of the left-hand shelf");
  assert.ok(north!.z < 10 - 1, "in front of the right-hand shelf");
  assert.ok(near(mapHeading(south!.yaw), -Math.PI / 2) && near(mapHeading(north!.yaw), Math.PI / 2), "facing the shelf");
});
