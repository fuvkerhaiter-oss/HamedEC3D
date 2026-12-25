/**
 * How long a short message stays: long enough to read it, counted only while pictures are being drawn. (With a plain
 * timer, a device that stood still for some seconds took the message away before anyone had seen it.)
 */
const LONGEST_PICTURE_MS = 200;

export function readingMs(text: string): number {
  return Math.min(6000, 1800 + text.length * 45);
}

/** Time that counts for a picture that took `ms`. */
export function seenMs(ms: number): number {
  return Math.min(LONGEST_PICTURE_MS, Math.max(0, ms));
}

/** Calls `done` once `text` has been on screen long enough. */
export function whenRead(text: string, done: () => void): void {
  let left = readingMs(text);
  let last = performance.now();
  const tick = (now: number) => {
    left -= seenMs(now - last);
    last = now;
    if (left > 0) requestAnimationFrame(tick);
    else done();
  };
  requestAnimationFrame(tick);
}
