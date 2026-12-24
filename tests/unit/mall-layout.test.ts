import { test } from "node:test";
import assert from "node:assert/strict";
import { step, type Motion, type Rect, type ShopperShape } from "../../src/features/store3d/collision";
import { HALL } from "../../src/features/store3d/env/hall";
import { BENCHES, COURTS, MALL, MALL_ROOM, MALL_UNITS, unitLook } from "../../src/features/store3d/env/mall";
import { SHOP_DOOR, SHOP_UNITS } from "../../src/features/store3d/env/shops";
import { startFromLink, wantsMap } from "../../src/features/store3d/map/deep-link";
import { hallObstacles, mallObstaclesFor } from "../../src/features/store3d/obstacles";
import { TROLLEY } from "../../src/features/store3d/trolley/geometry";

const SHAPE: ShopperShape = {
  radius: 0.3,
  box: { offsetX: TROLLEY.collider.center[0], offsetZ: TROLLEY.collider.center[2], halfX: TROLLEY.collider.halfExtents[0], halfZ: TROLLEY.collider.halfExtents[2] },
};
const solid: Rect[] = [...hallObstacles(), ...mallObstaclesFor([])];
const room = (u: (typeof MALL_UNITS)[number]) => {
  const { outer } = u.planes;
  return u.side === "N" ? { x0: u.roomX0, x1: u.roomX1, z0: outer, z1: outer + u.depth } : { x0: u.roomX0, x1: u.roomX1, z0: outer - u.depth, z1: outer };
};

test("40 shops: numbers 1 to 40, each once", () => {
  assert.deepEqual(SHOP_UNITS.map((u) => Number(u.id.slice(5))).sort((a, b) => a - b), Array.from({ length: 40 }, (_, i) => i + 1));
  assert.equal(MALL_UNITS.length, 40);
  for (const a of ["golden", "garden"]) assert.equal(MALL_UNITS.filter((u) => u.avenue === a).length, 20, `20 shops on ${a}`);
  for (const u of SHOP_UNITS) assert.equal(u.label, `SHOP ${u.id.slice(5).padStart(2, "0")}`);
});

test("shops are all the same size, contain their door and never overlap another shop, a court or the entrance hall", () => {
  for (const u of MALL_UNITS) {
    assert.equal(u.roomX1 - u.roomX0, MALL_ROOM.width);
    assert.ok(u.roomX0 + 0.5 < u.x - SHOP_DOOR.width / 2 && u.roomX1 - 0.5 > u.x + SHOP_DOOR.width / 2, `${u.id} door inside its room`);
  }
  const rooms = MALL_UNITS.map((u) => ({ id: u.id, ...room(u) }));
  const others = [...rooms, ...COURTS.map((c) => ({ id: c.id as string, x0: c.x0, x1: c.x1, z0: c.z0, z1: c.z1 })), { id: "entrance hall", x0: HALL.x0, x1: HALL.x1, z0: HALL.z0, z1: HALL.z1 }];
  for (const [i, a] of rooms.entries()) {
    for (const b of others.slice(i + 1)) {
      const cross = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.01 && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > 0.01;
      assert.ok(!cross, `${a.id} and ${b.id} overlap`);
    }
  }
});

test("neighbouring free shops have different colours", () => {
  for (const u of MALL_UNITS) {
    const next = MALL_UNITS.find((v) => v.side === u.side && v.avenue === u.avenue && v.roomX0 === u.roomX1);
    if (next) assert.notEqual(unitLook(u).frame, unitLook(next).frame, `${u.id} and ${next.id}`);
  }
});

test("a link to any of the 40 shops starts in front of its door, facing it, and the trolley fits through", () => {
  for (const u of SHOP_UNITS) {
    const start = startFromLink(`?shop=${u.id}`);
    assert.ok(start, u.id);
    const m: Motion = { x: start.spawn[0], z: start.spawn[2], vx: 0, vz: 0 };
    const dz = u.side === "N" ? 1 : -1;
    const wall = u.planes.outer;
    for (let i = 0; i < 4 * 30; i++) {
      m.vx = 0;
      m.vz = dz * 3.5;
      step(m, start.yaw, start.yaw, 1 / 30, SHAPE, solid);
    }
    assert.ok((m.z - wall) * dz > 1.5, `${u.id}: stopped at z=${m.z.toFixed(2)}, its wall is at ${wall}`);
  }
});

test("the mall is closed: nobody walks out at the far ends", () => {
  for (const [z, yaw, vx] of [[4.5, -Math.PI / 2, 3.5], [56, -Math.PI / 2, 3.5], [56, Math.PI / 2, -3.5]] as const) {
    const m: Motion = { x: 99.5, z, vx: 0, vz: 0 };
    for (let i = 0; i < 30 * 30; i++) {
      m.vx = vx;
      m.vz = 0;
      step(m, yaw, yaw, 1 / 30, SHAPE, solid);
    }
    assert.ok(m.x > MALL.x0 && m.x < MALL.x1, `x=${m.x.toFixed(2)} at z=${z}`);
  }
});

test("links into the store: places, the map, and anything unknown opens at the entrance", () => {
  assert.ok(startFromLink("?at=fountain"));
  assert.equal(startFromLink("?shop=shop-41"), null);
  assert.equal(startFromLink("?at=<script>"), null);
  assert.equal(startFromLink(""), null);
  assert.equal(wantsMap("?map=1"), true);
  assert.equal(wantsMap("?map=0"), false);
});

test("nothing in the avenues stands in front of a shop door", () => {
  for (const u of SHOP_UNITS) {
    const z = u.planes.inner + (u.side === "N" ? -1 : 1) * 0.8;
    assert.ok(!solid.some((r) => r.minX < u.x + SHOP_DOOR.width / 2 && r.maxX > u.x - SHOP_DOOR.width / 2 && r.minZ < z && r.maxZ > z), `${u.id} is blocked`);
  }
  assert.ok(BENCHES.length > 0);
});
