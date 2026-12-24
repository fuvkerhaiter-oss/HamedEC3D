import assert from "node:assert/strict";
import { test } from "node:test";
import { bonusText, DEFAULT_PROGRAM, levelOf, levelProgress, pointsForOrder } from "../../src/lib/club/program";
import { ClubProgram, programFrom } from "../../src/lib/club/program-schema";

test("the default programme is valid", () => {
  assert.deepEqual(ClubProgram.parse(DEFAULT_PROGRAM), DEFAULT_PROGRAM);
});

test("a voucher is never worth more than the shopping behind it", () => {
  for (const r of DEFAULT_PROGRAM.rewards) {
    // Even at the highest level bonus, points cost more in products than the voucher gives back.
    const top = DEFAULT_PROGRAM.levels.at(-1)!.bonusBps;
    const spend = (r.points / DEFAULT_PROGRAM.pointsPerUnit) * 100 * (10_000 / top);
    assert.ok(r.amount < spend * 0.1, `${r.id}: ${r.amount} for ${spend}`);
    assert.ok(r.minOrder > r.amount);
  }
});

test("levels go up exactly at their threshold", () => {
  assert.equal(levelOf(DEFAULT_PROGRAM, 0), 1);
  assert.equal(levelOf(DEFAULT_PROGRAM, -5), 1);
  assert.equal(levelOf(DEFAULT_PROGRAM, 99), 1);
  assert.equal(levelOf(DEFAULT_PROGRAM, 100), 2);
  assert.equal(levelOf(DEFAULT_PROGRAM, 1_000_000), 5);
  const p = levelProgress(DEFAULT_PROGRAM, 200);
  assert.equal(p.name, "Explorer");
  assert.equal(p.percent, 50);
  assert.deepEqual(p.next, { name: "Adventurer", from: 300, missing: 100 });
  assert.deepEqual([levelProgress(DEFAULT_PROGRAM, 5000).next, levelProgress(DEFAULT_PROGRAM, 5000).percent], [null, 100]);
});

test("order points: full units only, integer maths, bonuses rounded down", () => {
  assert.equal(pointsForOrder(DEFAULT_PROGRAM, 4999), 49);
  assert.equal(pointsForOrder(DEFAULT_PROGRAM, 99), 0);
  assert.equal(pointsForOrder(DEFAULT_PROGRAM, 0), 0);
  assert.equal(pointsForOrder(DEFAULT_PROGRAM, -100), 0);
  assert.equal(pointsForOrder(DEFAULT_PROGRAM, 4999, 12_500), 61); // 49 × 1.25 = 61.25
  assert.equal(pointsForOrder(DEFAULT_PROGRAM, 4999, 12_500, 20_000), 122);
  assert.throws(() => pointsForOrder(DEFAULT_PROGRAM, 10.5));
});

test("broken settings close the club instead of guessing", () => {
  assert.equal(programFrom(null).enabled, true);
  assert.equal(programFrom({ enabled: true }).enabled, false);
  const bad = (p: Partial<typeof DEFAULT_PROGRAM>) => ClubProgram.safeParse({ ...DEFAULT_PROGRAM, ...p }).success;
  assert.equal(bad({ levels: [{ name: "Late", from: 10, bonusBps: 10_000 }] }), false);
  assert.equal(bad({ levels: [...DEFAULT_PROGRAM.levels].reverse() }), false);
  assert.equal(bad({ rewards: [{ id: "x", points: 1, amount: 500, minOrder: 500 }] }), false, "a voucher can't cover a whole order");
});

test("bonus text", () => {
  assert.equal(bonusText(12_500), "×1.25");
  assert.equal(bonusText(20_000), "×2");
});
