/**
 * Goldie's place beside the shopper: a few steps ahead and to one side, where they see him and he is not in front of the
 * trolley or of the shelf they look at. Pure functions, unit-tested.
 */
import { forwardXZ } from "../map/map-live";
import type { Point } from "../map/nav";

export interface You { x: number; z: number; yaw: number }

/** [metres ahead, metres to the side], best first; beside or behind the shopper where there is no room ahead. */
const WIDE: Point[] = [[2.5, 1.25], [1.7, 1.45], [0.6, 1.5], [-1.5, 0.7]];
/** A phone held upright sees less to the sides. */
const TALL: Point[] = [[3.1, 0.72], [2.2, 1], [0.6, 1.4], [-1.5, 0.6]];

/** Where a point is, seen from the shopper: [ahead, to the right]. */
export function seenFrom(you: You, x: number, z: number): Point {
  const [fx, fz] = forwardXZ(you.yaw);
  return [(x - you.x) * fx + (z - you.z) * fz, -(x - you.x) * fz + (z - you.z) * fx];
}

/** He is in the picture and out of the way: no need to get up. */
export function comfortable(you: You, x: number, z: number, tall: boolean): boolean {
  const [ahead, side] = seenFrom(you, x, z);
  return ahead > 1.6 && ahead < 4.2 && Math.abs(side) > 0.5 && Math.abs(side) < ahead * (tall ? 0.34 : 0.8);
}

/**
 * The best free place now. `going` = how fast the shopper walks (m/s, x and z), so he is there when they are.
 * He stays on the side he is on when both are free.
 */
export function heelSpot(you: You, at: Point, going: Point, tall: boolean, free: (x: number, z: number) => Point | null): Point | null {
  const [fx, fz] = forwardXZ(you.yaw);
  const mine = seenFrom(you, at[0], at[1])[1] < 0 ? -1 : 1;
  for (const [ahead, side] of tall ? TALL : WIDE) {
    for (const s of [mine, -mine]) {
      const x = you.x + fx * ahead - fz * side * s + going[0] * 0.35;
      const z = you.z + fz * ahead + fx * side * s + going[1] * 0.35;
      const spot = free(x, z);
      if (spot && Math.hypot(spot[0] - x, spot[1] - z) < 0.45) return spot;
    }
  }
  return null;
}

/** Runs around the shopper, never through them: the next point of the way from `at` to `to`. */
export function around(you: You, at: Point, to: Point): Point {
  const from = Math.atan2(at[1] - you.z, at[0] - you.x);
  const turn = Math.atan2(Math.sin(Math.atan2(to[1] - you.z, to[0] - you.x) - from), Math.cos(Math.atan2(to[1] - you.z, to[0] - you.x) - from));
  if (Math.abs(turn) < 1.1 || Math.hypot(at[0] - you.x, at[1] - you.z) > 5) return to;
  const r = Math.max(1.7, Math.hypot(to[0] - you.x, to[1] - you.z));
  const a = from + Math.sign(turn) * 0.9;
  return [you.x + Math.cos(a) * r, you.z + Math.sin(a) * r];
}
