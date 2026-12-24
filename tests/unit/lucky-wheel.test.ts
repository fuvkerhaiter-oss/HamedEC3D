import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_WHEEL_SEGMENTS, segmentAtPointer, spinTarget, wheelNames } from "../../src/features/store3d/wing/lucky-wheel";
import { HALL, HOUSE_SHELVES, LUCKY_WHEEL, STORE_ENV, SUPPORTERS_STAND, luckyWheelCollider, shelfBox, supportersStandCollider, updatesDisplayCollider } from "../../src/features/store3d/env/hall";

test("every spin lands on the chosen name, clockwise, with the requested turns", () => {
  for (const count of [1, 2, 3, 7, 12, 30, 120]) {
    for (let winner = 0; winner < count; winner += Math.max(1, Math.floor(count / 5))) {
      for (const from of [0, 1.3, -40.2, 17]) {
        for (const jitter of [-0.5, -0.2, 0, 0.3, 0.9]) {
          const to = spinTarget(from, winner, count, 4, jitter);
          assert.equal(segmentAtPointer(to, count), winner, `count ${count} winner ${winner} from ${from} jitter ${jitter}`);
          assert.ok(from - to >= 4 * Math.PI * 2 - 1e-9, "at least 4 full turns");
          assert.ok(from - to < 5 * Math.PI * 2 + 1e-9, "less than one extra turn");
        }
      }
    }
  }
});

test("wheel names are trimmed, non-empty and capped", () => {
  assert.deepEqual(wheelNames([" Ana ", "", "  ", "Bo"]), ["Ana", "Bo"]);
  assert.equal(wheelNames(Array.from({ length: 500 }, (_, i) => `n${i}`)).length, MAX_WHEEL_SEGMENTS);
});

test("the wheel's stand blocks walking and stays inside the hall", () => {
  const box = luckyWheelCollider();
  assert.ok(box.min[0] < LUCKY_WHEEL.x && box.max[0] > LUCKY_WHEEL.x);
  assert.ok(box.min[0] > HALL.x0 && box.max[0] < HALL.x1 && box.min[2] > HALL.zc + 3 && box.max[2] < HALL.z1, "in front of the right-hand wall");
  assert.ok(STORE_ENV.fixtures.some((b) => b.min[0] === box.min[0] && b.max[2] === box.max[2]));
});

test("the wheel stands beside the supporters sign without overlapping it, the updates display or a shelf", () => {
  const wheel = luckyWheelCollider();
  const overlaps = (a: typeof wheel, b: typeof wheel) => a.min[0] < b.max[0] && a.max[0] > b.min[0] && a.min[2] < b.max[2] && a.max[2] > b.min[2];
  for (const b of [supportersStandCollider(), updatesDisplayCollider(), ...HOUSE_SHELVES.map(shelfBox)]) assert.ok(!overlaps(wheel, b), `wheel overlaps ${JSON.stringify(b)}`);
  assert.ok(Math.hypot(LUCKY_WHEEL.x - SUPPORTERS_STAND.x, LUCKY_WHEEL.z - SUPPORTERS_STAND.z) < 5, "near the supporters sign");
  assert.ok(LUCKY_WHEEL.x < SUPPORTERS_STAND.x, "before the sign on the way in, not behind it");
});
