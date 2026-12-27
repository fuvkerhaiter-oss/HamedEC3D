import { test } from "node:test";
import assert from "node:assert/strict";
import { resolve, step, type Motion, type ShopperShape } from "../../src/features/store3d/collision";
import { arrival, CHAMPIONS, championsColliders, CHECKOUT_DESK, CLAW, COLUMNS, DUCKY, HALL, HOUSE_SHELVES, MIRROR, mirrorColliders, STAGE, STORE_CONFIG, STORE_ENV, shelfBox, shelfPlace } from "../../src/features/store3d/env/hall";
import { MALL } from "../../src/features/store3d/env/mall";
import type { Box } from "../../src/features/store3d/env/types";
import { balloonCat, balloonDog, inPaw, pawCloud } from "../../src/features/store3d/hall/balloons";
import { hallObstacles } from "../../src/features/store3d/obstacles";
import { TROLLEY } from "../../src/features/store3d/trolley/geometry";

const SHAPE: ShopperShape = {
  radius: 0.3,
  box: { offsetX: TROLLEY.collider.center[0], offsetZ: TROLLEY.collider.center[2], halfX: TROLLEY.collider.halfExtents[0], halfZ: TROLLEY.collider.halfExtents[2] },
};
const RECTS = hallObstacles();
const EAST = -Math.PI / 2;
const overlaps = (a: Box, b: Box) => a.min[0] < b.max[0] && a.max[0] > b.min[0] && a.min[2] < b.max[2] && a.max[2] > b.min[2];

/** Push the shopper (facing +x) towards +x for a while; returns where they end up. */
function walkEast(x: number, z: number, seconds = 14): Motion {
  const m: Motion = { x, z, vx: 0, vz: 0 };
  for (let i = 0; i < seconds * 30; i++) {
    m.vx = 3.5;
    m.vz = 0;
    step(m, EAST, EAST, 1 / 30, SHAPE, RECTS);
  }
  return m;
}

test("many people arrive at once: all over the entrance, each with room for the trolley", () => {
  const seen = new Set<string>();
  for (let a = 0; a <= 1; a += 0.25) {
    for (let b = 0; b <= 1; b += 0.125) {
      const [x, , z] = arrival(a, b);
      const m: Motion = { x, z, vx: 0, vz: 0 };
      assert.equal(resolve(m, EAST, SHAPE, RECTS), false, `stands in something at ${x.toFixed(1)}, ${z.toFixed(1)}`);
      assert.ok(walkEast(x, z, 1).x > x + 2, "and can walk in");
      seen.add(`${x.toFixed(1)}:${z.toFixed(1)}`);
    }
  }
  assert.ok(seen.size >= 40);
});

test("walking straight in ends at the golden dog; beside it the way to the mall is open", () => {
  const [x, , z] = STORE_CONFIG.spawn;
  assert.ok(walkEast(x, z).x < STAGE.x - STAGE.r, "the stage stops the trolley");
  // Between two columns and past the stage, on either side.
  for (const lane of [4.4, -3.0]) {
    const m = walkEast(6.2, lane);
    assert.ok(m.x > STAGE.x + 7, `lane z=${lane}: stopped at x=${m.x.toFixed(1)}`);
  }
  assert.ok(walkEast(22, HALL.zc).x > MALL.x0 + 1, "through the gate");
});

test("the champions' stage left and the magic mirror right greet whoever walks in; the middle and the till stay free", () => {
  const [x, , z] = STORE_CONFIG.spawn;
  for (const s of [CHAMPIONS, MIRROR]) {
    // Inside the first view of a laptop: 50° to each side (picture.ts).
    const p = s.at(0, 1.3);
    const angle = (Math.abs(Math.atan2(p.z - z, p.x - x)) * 180) / Math.PI;
    assert.ok(angle > 30 && angle < 47, `seen at ${angle.toFixed(0)}°`);
    // The figures look towards the doors.
    const look = s.yaw + s.turn;
    assert.ok(Math.sin(look) * (x - p.x) + Math.cos(look) * (z - p.z) > 0.85 * Math.hypot(x - p.x, z - p.z), "turned to the doors");
  }
  assert.ok(CHAMPIONS.z < HALL.zc && MIRROR.z > HALL.zc, "left and right");
  const m = walkEast(x, z, 6);
  assert.ok(m.x > 6.5 && Math.abs(m.z - z) < 0.05, "straight on between them");
  assert.ok(CHECKOUT_DESK.max[0] < CHAMPIONS.x - CHAMPIONS.step[0].r, "the till stands beside the stage");
  // Room to stand before the till and before the stage, with the trolley.
  for (const [px, pz] of [[(CHECKOUT_DESK.min[0] + CHECKOUT_DESK.max[0]) / 2, CHECKOUT_DESK.max[2] + 1.9], [CHAMPIONS.x, CHAMPIONS.z + 4.2]] as const) {
    const at: Motion = { x: px, z: pz, vx: 0, vz: 0 };
    step(at, 0, 0, 1 / 60, SHAPE, RECTS);
    assert.ok(Math.hypot(at.x - px, at.z - pz) < 0.02, `free at ${px.toFixed(1)}, ${pz.toFixed(1)}`);
  }
});

test("nobody leaves the hall except through the gate", () => {
  for (const z of [HALL.z0 + 0.6, HALL.z1 - 1.6]) assert.ok(walkEast(26.5, z, 20).x < HALL.x1, `z=${z}`);
});

test("things in the hall don't stand in each other and stay off the walls", () => {
  const around = (x: number, z: number, h: number): Box => ({ min: [x - h, 0, z - h], max: [x + h, 2, z + h] });
  const things: [string, Box][] = [
    ["stage", around(STAGE.x, STAGE.z, STAGE.r)],
    ["till", CHECKOUT_DESK],
    ["claw", around(CLAW.x, CLAW.z, CLAW.half)],
    ["duck", around(DUCKY.x, DUCKY.z, DUCKY.radius)],
    ...championsColliders().map((b, i): [string, Box] => [`stage ${i + 1}`, { min: [b.min[0], 0, b.min[2] + 0.002], max: [b.max[0], 2, b.max[2] - 0.002] }]),
    ...mirrorColliders().map((b, i): [string, Box] => [`mirror ${i + 1}`, { min: [b.min[0], 0, b.min[2] + 0.002], max: [b.max[0], 2, b.max[2] - 0.002] }]),
    ...COLUMNS.map((c, i): [string, Box] => [`column ${i}`, around(c.x, c.z, 0.6)]),
    ...HOUSE_SHELVES.map((f): [string, Box] => [f.id, shelfBox(f)]),
  ];
  things.forEach(([a, A], i) => {
    assert.ok(A.min[0] > HALL.x0 && A.max[0] < HALL.x1 && A.min[2] >= HALL.z0 - 0.01 && A.max[2] <= HALL.z1 + 0.01, `${a} is inside`);
    for (const [b, B] of things.slice(i + 1)) assert.ok(!overlaps(A, B), `${a} stands in ${b}`);
  });
});

test("the house's shelves: four niches with a sign, a place in words, boards further apart than the products are tall", () => {
  assert.deepEqual(HOUSE_SHELVES.map((f) => f.id), ["W1", "W2", "W3", "W4"]);
  assert.equal(new Set(HOUSE_SHELVES.map((f) => shelfPlace(f.id))).size, 4);
  for (const f of HOUSE_SHELVES) {
    assert.ok(f.sign && f.sign[1] > f.boards.at(-1)! + f.clearance, `${f.id} sign is above the products`);
    f.bays.forEach(([x0, x1], i) => assert.ok(x1 > x0 && (i === 0 || x0 >= f.bays[i - 1]![1] - 1e-9)));
    for (let i = 1; i < f.boards.length; i++) assert.ok(f.boards[i]! - f.boards[i - 1]! > f.clearance, `${f.id} board ${i}`);
    assert.equal(STORE_ENV.runs.find((r) => r.id === f.run)?.box.min[0], shelfBox(f).min[0]);
  }
});

test("balloon dog and cat: closed, standing on their feet, at the size they are meant to be", () => {
  for (const [name, g, h] of [["dog", balloonDog(1, 0.5), 3.75], ["cat", balloonCat(1, 0.5), 1.95]] as const) {
    g.computeBoundingBox();
    const b = g.boundingBox!;
    assert.ok(Math.abs(b.min.y) < 0.12, `${name} stands on the ground (${b.min.y.toFixed(2)})`);
    assert.ok(Math.abs(b.max.y - h) < 0.25, `${name} is ${b.max.y.toFixed(2)} high`);
    const p = g.getAttribute("position").array;
    const n = g.getAttribute("normal").array;
    assert.ok(p.every(Number.isFinite) && n.every(Number.isFinite), `${name} has no broken points`);
  }
});

test("the golden balls line up into a paw print from the doors, at all depths, below the roof and above the dog", () => {
  const eye = [STORE_CONFIG.spawn[0], 1.66, STORE_CONFIG.spawn[2]] as const;
  const [tilt, size] = [0.462, 0.122];
  const balls = pawCloud(eye, { near: 8.4, far: 14.2, tilt, size, step: 0.128 });
  assert.ok(balls.length > 120, `${balls.length} balls`);
  for (const b of balls) {
    const d = b.x - eye[0];
    assert.ok(inPaw((b.z - eye[2]) / d / size, ((b.y - eye[1]) / d - Math.tan(tilt)) / size), "seen inside the paw");
    assert.ok(b.y > 4.7 && b.y < HALL.ceiling + 3.4, `ball at ${b.y.toFixed(1)} m`);
  }
  const depths = balls.map((b) => b.x);
  assert.ok(Math.max(...depths) - Math.min(...depths) > 5, "spread over the depth of the dome");
});
