import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { readingMs, seenMs, whenRead } from "../../src/features/store3d/hud/message-time";

const real = globalThis.requestAnimationFrame;
afterEach(() => {
  globalThis.requestAnimationFrame = real;
});

test("longer messages stay longer, within limits", () => {
  assert.ok(readingMs("Champion opens in 2,000 more club points") > readingMs("Music on"));
  assert.ok(readingMs("") >= 1800);
  assert.equal(readingMs("x".repeat(500)), 6000);
});

test("a device that stands still doesn't use up the reading time", () => {
  assert.equal(seenMs(16), 16);
  assert.equal(seenMs(5000), 200);
  assert.equal(seenMs(-3), 0);

  let next: ((now: number) => void) | null = null;
  globalThis.requestAnimationFrame = ((f: (now: number) => void) => {
    next = f;
    return 1;
  }) as typeof requestAnimationFrame;
  let gone = false;
  let now = performance.now();
  whenRead("Champion opens in 2,000 more club points", () => (gone = true));
  const draw = (ms: number) => {
    now += ms;
    const f = next!;
    next = null;
    f(now);
  };
  draw(5000); // one picture took five seconds
  assert.equal(gone, false);
  let pictures = 0;
  while (!gone) {
    draw(16);
    pictures++;
  }
  assert.ok(pictures > 180 && pictures < 260, String(pictures));
  assert.equal(next, null); // nothing keeps running
});
