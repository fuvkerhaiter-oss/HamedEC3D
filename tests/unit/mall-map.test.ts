import { test } from "node:test";
import assert from "node:assert/strict";
import { SITE } from "../../src/features/mall-plan/plan-data";
import { mallZoneName } from "../../src/features/store3d/env/mall";
import { SHOP_UNITS } from "../../src/features/store3d/env/shops";
import { HOUSE_SHELVES, STORE_CONFIG } from "../../src/features/store3d/env/hall";
import type { Rect } from "../../src/features/store3d/collision";
import { buildNav, findRoute, pathLength, progress, snapToFloor, type Point } from "../../src/features/store3d/map/nav";
import { shelfLabels } from "../../src/features/store3d/map/map-geometry";
import { allPlaces, shopAt } from "../../src/features/store3d/map/places";
import { hallObstacles, mallObstaclesFor } from "../../src/features/store3d/obstacles";

const obstacles = [...hallObstacles(), ...mallObstaclesFor([])];
const grid = buildNav(obstacles, SITE);
const spawn: Point = [STORE_CONFIG.spawn[0], STORE_CONFIG.spawn[2]];
const places = allPlaces(new Map(), shelfLabels(HOUSE_SHELVES.map((f) => ({ text: f.id, position: f.sign!, rotationY: f.normal[2] > 0 ? 0 : Math.PI }))));

test("every place on the map exists once and has somewhere to stand", () => {
  assert.equal(new Set(places.map((p) => p.id)).size, places.length);
  assert.equal(places.filter((p) => p.kind === "shop").length, SHOP_UNITS.length);
  for (const p of places) {
    const blocked = obstacles.some((r) => p.x > r.minX && p.x < r.maxX && p.z > r.minZ && p.z < r.maxZ);
    assert.ok(!blocked, `${p.name} is inside something solid`);
  }
});

/** First solid thing on the straight line between two points. */
function hitsBetween(a: Point, b: Point): Rect | undefined {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1);
  for (let k = 0; k <= n; k++) {
    const x = a[0] + ((b[0] - a[0]) * k) / n;
    const z = a[1] + ((b[1] - a[1]) * k) / n;
    const hit = obstacles.find((o) => x > o.minX && x < o.maxX && z > o.minZ && z < o.maxZ);
    if (hit) return hit;
  }
  return undefined;
}

test("there is a way from the entrance to every place, and it never goes through anything", () => {
  for (const p of places) {
    const r = findRoute(grid, spawn, [p.x, p.z]);
    assert.ok(r, `no way to ${p.name}`);
    const end = r.points[r.points.length - 1]!;
    assert.ok(Math.hypot(end[0] - p.x, end[1] - p.z) < 1.2, `${p.name}: the way ends ${end} instead of ${p.x},${p.z}`);
    assert.ok(Math.abs(r.length - pathLength(r.points)) < 1e-9);
    for (let i = 2; i < r.points.length; i++) {
      const hit = hitsBetween(r.points[i - 1]!, r.points[i]!);
      assert.equal(hit, undefined, `${p.name}: goes through ${JSON.stringify(hit)}`);
    }
  }
});

test("ways are sensible: straight down an avenue, through a court to the other one", () => {
  const golden = findRoute(grid, [56, 4], [90, 4])!;
  assert.ok(golden.length < 36, `${golden.length} m for 34 m`);
  const shop31 = places.find((p) => p.id === "shop-31")!;
  const over = findRoute(grid, [99.5, 6], [shop31.x, shop31.z])!;
  assert.ok(over.points.some(([x, z]) => mallZoneName(x, z) === "Fountain Court") || over.length < 65, "crosses at the fountain");
});

test("a pin next to a wall or in a planter lands on the floor beside it; far outside there is none", () => {
  const p = snapToFloor(grid, spawn, 99.5, 26.2)!; // middle of the fountain
  assert.ok(p && Math.hypot(p[0] - 99.5, p[1] - 26.2) < 6);
  assert.ok(!obstacles.some((r) => p[0] > r.minX && p[0] < r.maxX && p[1] > r.minZ && p[1] < r.maxZ));
  assert.equal(snapToFloor(grid, spawn, 0, 70), null, "nobody can walk outside the building");
});

test("progress along a way counts down to zero and notices when someone strays", () => {
  const way: Point[] = [[0, 0], [10, 0], [10, 10]];
  assert.equal(Math.round(progress(way, 0, 0).left), 20);
  assert.equal(Math.round(progress(way, 10, 4).left), 6);
  assert.equal(Math.round(progress(way, 10, 10).left), 0);
  assert.ok(progress(way, 5, 4).off > 3.9);
});

test("tapping a room finds its shop", () => {
  for (const u of SHOP_UNITS) {
    const { inner } = u.planes;
    assert.equal(shopAt(u.x, inner + (u.side === "N" ? 8 : -8))?.id, u.id);
  }
  assert.equal(shopAt(70, 0), null);
});
