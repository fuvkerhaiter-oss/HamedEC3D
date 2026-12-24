/** How many real models stand on a stretch of shelf, and where. Pure (no three.js), unit-tested. */
import { PLACEMENT, type ShelfRun } from "../layout";

/** Most triangles one product may draw on all its shelves together. */
export const SHELF_TRIANGLES = { desktop: 160_000, lowPower: 60_000 } as const;
/** Models appear when the shopper is this close (metres); before that the photo boxes stand there. */
export const SHOW_AT = 11;
export const HIDE_AT = 14;

export interface ModelSpot {
  run: number;
  /** Metres along the shelf from the middle of the run, and into the shelf from its front edge. */
  along: number;
  into: number;
}

/** Real size, made smaller only when the product is higher or deeper than the shelf (or wider than its stretch). */
export function shelfScale(size: { x: number; y: number; z: number }, heightM: number, runs: readonly ShelfRun[]): number {
  const length = Math.min(...runs.map((r) => r.length));
  const depth = Math.min(...runs.map((r) => r.depth));
  return Math.min(Math.min(heightM, PLACEMENT.shelfClearance) / size.y, length / size.x, depth / size.z);
}

/** Side by side with a finger of space, front row only, evenly spread; fewer when the model is heavy. */
export function modelSpots(runs: readonly ShelfRun[], width: number, depth: number, triangles: number, budget: number): ModelSpot[] {
  const each = Math.max(1, Math.floor(budget / Math.max(1, triangles) / Math.max(1, runs.length)));
  const gap = Math.max(PLACEMENT.facingGap, width * 0.12);
  return runs.flatMap((r, run) => {
    const n = Math.max(1, Math.min(each, Math.floor((r.length + gap) / (width + gap))));
    return Array.from({ length: n }, (_, i) => ({ run, along: ((i + 0.5) / n - 0.5) * r.length, into: depth / 2 }));
  });
}
