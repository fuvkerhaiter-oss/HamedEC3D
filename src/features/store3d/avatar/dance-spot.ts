/** Where a dancing shopper is shown, and from how far. Pure, tested in tests/unit/dance-spot.test.ts. */
import type { Rect } from "../collision";

/** far/near: distance of the camera (m). height: where it looks from. rest: lowest it goes. away: how far the trolley rolls off. */
export const SHOW = { far: 2.55, near: 1.1, height: 1.02, rest: 0.22, speed: 5, away: 0.8 } as const;
/** From the shopper to the front of their trolley (m). */
const TROLLEY_FRONT = 1.5;
/** Half as wide as the way the camera / the trolley needs (m). */
export const CAMERA_WAY = 0.16;
const TROLLEY_WAY = 0.3;

/** How far (m) something of radius r gets from (x, z) in a direction before it touches something. */
export function openWay(rects: readonly Rect[], x: number, z: number, dx: number, dz: number, most: number, r: number): number {
  for (let d = 0.2; d < most; d += 0.12) {
    const [px, pz] = [x + dx * d, z + dz * d];
    for (const b of rects) if ((b.maxY ?? 9) > 0.5 && px > b.minX - r && px < b.maxX + r && pz > b.minZ - r && pz < b.maxZ + r) return Math.max(0, d - 0.12);
  }
  return most;
}

/**
 * How far (m) the dancer steps forward. The camera backs out along the line of sight; with a wall or the doors close
 * behind there is no room for it, and head and feet would be cut off. Their trolley rolls on in front of them.
 */
export function stepForward(rects: readonly Rect[], x: number, z: number, dx: number, dz: number): number {
  const missing = SHOW.far - openWay(rects, x, z, -dx, -dz, SHOW.far, CAMERA_WAY);
  if (missing <= 0) return 0;
  const trolley = TROLLEY_FRONT + SHOW.away;
  return Math.max(0, openWay(rects, x, z, dx, dz, trolley + missing, TROLLEY_WAY) - trolley);
}

/** How far (m) the trolley rolls off, with the dancer `lead` metres ahead. */
export function rollAway(rects: readonly Rect[], x: number, z: number, dx: number, dz: number, lead: number): number {
  return openWay(rects, x, z, dx, dz, TROLLEY_FRONT + SHOW.away + lead, TROLLEY_WAY) - TROLLEY_FRONT;
}
