import assert from "node:assert/strict";
import test from "node:test";
import { nextSharpness, playFov, startSharpness, usualMs, type Sharpness } from "../../src/features/store3d/picture";

/** Runs a device whose time per picture depends on how sharp it is drawn. */
const run = (s: Sharpness, ms: (ratio: number) => number, windows = 40) => {
  for (let i = 0; i < windows; i++) s = nextSharpness(s, ms(s.ratio));
  return s;
};
const laptop = { width: 1536, height: 730, density: 1.25, kind: "computer" } as const;
const phone = { width: 844, height: 390, density: 3, kind: "phone" } as const;

test("a computer with power to spare draws finer than the screen, and stays within its budget", () => {
  const s = run(startSharpness(laptop), () => 16.7);
  assert.ok(s.ratio >= 1.5 && s.ratio <= 2, String(s.ratio));
  const big = startSharpness({ width: 3840, height: 2160, density: 1, kind: "computer" });
  assert.ok(big.max * big.max * 3840 * 2160 <= 8.4e6);
  assert.ok(startSharpness({ width: 1920, height: 1080, density: 1, kind: "computer" }).ratio >= 1);
});

test("a weak graphics card gets fewer points, but only as few as it needs, and is not tried over and over", () => {
  // 1.5 → 40 ms, 1.25 → 28 ms, 1 → 18 ms
  const cost = (r: number) => 18 * r * r;
  let s = startSharpness({ ...laptop, density: 1.5 });
  const seen: number[] = [];
  for (let i = 0; i < 60; i++) {
    s = nextSharpness(s, cost(s.ratio));
    seen.push(s.ratio);
  }
  assert.ok(cost(s.ratio) < 30, `${s.ratio}`);
  assert.equal(new Set(seen.slice(-25)).size, 1, "comes to rest");
});

test("a slow processor doesn't blur the picture: a step that doesn't help is taken back", () => {
  const first = startSharpness(phone);
  const s = run(first, () => 45);
  assert.equal(s.ratio, first.ratio);
  assert.ok(first.ratio >= 1.5, "phones start sharp");
});

test("one hiccup changes nothing", () => {
  const s = startSharpness(laptop);
  assert.equal(nextSharpness(s, 60).ratio, s.ratio);
  assert.equal(usualMs([...Array.from({ length: 78 }, () => 16), 400, 900]), 16);
});

test("the view is never wider than looks natural, and never a keyhole", () => {
  const across = (aspect: number) => (2 * Math.atan(Math.tan((playFov(aspect) * Math.PI) / 360) * aspect) * 180) / Math.PI;
  assert.ok(across(16 / 9) < 102 && across(16 / 9) > 95);
  assert.ok(playFov(2.17) >= 64, "the trolley stays in the picture on wide phones");
  assert.equal(playFov(390 / 844), 74, "upright phones see as much as possible");
  assert.ok(playFov(2.1) <= playFov(1.6) && playFov(1.6) <= playFov(1));
});
