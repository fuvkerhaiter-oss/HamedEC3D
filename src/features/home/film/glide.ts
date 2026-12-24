/** Follows a goal like a hand-held camera would: picks up speed, never overshoots, comes to rest exactly on it. */
export interface Glide {
  at: number;
  speed: number;
}
/** `pull` in 1/s: 11 settles in about a third of a second. Exact for any step, so slow computers see the same path. */
export function glide(g: Glide, goal: number, dt: number, pull = 11, rest = 1e-3): void {
  const x = g.at - goal;
  const e = Math.exp(-pull * dt);
  const k = (g.speed + pull * x) * dt;
  g.speed = (g.speed - pull * k) * e;
  g.at = goal + (x + k) * e;
  if (Math.abs(g.at - goal) < rest && Math.abs(g.speed) < rest * pull) {
    g.at = goal;
    g.speed = 0;
  }
}

/** Which frames to have ready: `now` first, then the ones the scroll is heading for. Speeds in frames per picture. */
export function framesWanted(at: number, speed: number, last: number, keyOf: (i: number) => number): { from: number; to: number; keysOnly: boolean } {
  const a = Math.min(last, Math.max(0, Math.floor(at)));
  const pace = Math.abs(speed);
  // Racing past (someone flung the page): only stand-alone pictures, everything else would arrive too late.
  if (pace > 14) return { from: keyOf(a), to: keyOf(a), keysOnly: true };
  if (speed >= 0) return { from: a, to: Math.min(last, a + 5 + Math.ceil(pace * 5)), keysOnly: false };
  // Backwards: a frame needs all frames since its key picture, so take the whole group, and the one before in time.
  const key = keyOf(a);
  return { from: a - key < 7 + pace * 4 && key > 0 ? keyOf(key - 1) : key, to: Math.min(last, a + 1), keysOnly: false };
}
