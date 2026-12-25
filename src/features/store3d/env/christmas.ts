/**
 * Christmas decoration of the entrance hall (../xmas/ChristmasDecor renders it): a big tree with presents on the way to
 * the mall gate, Santa and a snowman greeting shoppers either side of the golden dog, the sleigh by the till, wreaths on
 * the pilasters, strings of lights under the ledges and around the dome, giant ornaments, stockings on the counter, a
 * Christmas screen on the wall and falling snow.
 *
 * Seasonal: on from 15 Nov to 7 Jan (local date), or forced with NEXT_PUBLIC_CHRISTMAS=on|off.
 * Pure data + math (no three.js), shared by the renderer, the collision setup (hall.ts) and unit tests.
 * Models: public/models/xmas/*.opt.glb (sources in assets-src/christmas/, see ASSET_INVENTORY.md).
 */
import type { Box } from "./types";

export function isChristmasSeason(date: Date, override?: string): boolean {
  if (override === "on") return true;
  if (override === "off") return false;
  const m = date.getMonth();
  const d = date.getDate();
  return (m === 10 && d >= 15) || m === 11 || (m === 0 && d <= 7);
}

/** Decided once per page load. */
export const CHRISTMAS_ON = isChristmasSeason(new Date(), process.env.NEXT_PUBLIC_CHRISTMAS);

/** A floor prop: centre x/z, yaw (radians about +Y; 0 = the model's own front), collider half-size. */
export interface XmasProp {
  x: number;
  z: number;
  yaw: number;
  half: [number, number];
}

/** Against the left wall between the dog and the gate; two of the ficus trees make room for it (POTS in hall.ts). */
export const XMAS_TREE = { x: 23.45, z: -6.05, height: 5, radius: 3.1 } as const;
/** Between the doors and the till. */
export const XMAS_SLEIGH: XmasProp = { x: -2.35, z: -7.35, yaw: -Math.PI / 2 + 0.2, half: [0.9, 1.35] };
/** Santa beside the till and a snowman opposite, out of the line of sight to the stage and the mirror, both turned to the shopper who just walked in. */
export const XMAS_SANTA: XmasProp = { x: -0.7, z: -5.1, yaw: 0.1, half: [0.55, 0.55] };
export const XMAS_SNOWMEN: XmasProp[] = [
  { x: -0.7, z: 6.6, yaw: 3.04, half: [0.5, 0.5] },
  // By the gate, seen from the avenue as well.
  { x: 33.1, z: -5.7, yaw: -1.1, half: [0.5, 0.5] },
];

/** Walk-blocking boxes (added to the store walls while the decoration is on). */
export function christmasColliders(): Box[] {
  const t = XMAS_TREE;
  const prop = (p: XmasProp): Box => {
    // Axis-aligned bounds of the rotated footprint.
    const c = Math.abs(Math.cos(p.yaw));
    const s = Math.abs(Math.sin(p.yaw));
    const hx = p.half[0] * c + p.half[1] * s;
    const hz = p.half[0] * s + p.half[1] * c;
    return { min: [p.x - hx, 0, p.z - hz], max: [p.x + hx, 1.8, p.z + hz] };
  };
  return [
    { min: [t.x - t.radius, 0, t.z - t.radius], max: [t.x + t.radius, 3, t.z + t.radius] },
    prop(XMAS_SLEIGH),
    prop(XMAS_SANTA),
    ...XMAS_SNOWMEN.map(prop),
  ];
}

// Walls of the entrance hall (HALL in ./hall.ts, which imports this file: tests/unit/christmas.test.ts keeps them equal).
const WALLS = { x0: -4.5, bay: 4.3, bays: 9, south: -9.3, north: 10.7 } as const;
const DOME = { x: 10.55, z: 0.7, ring: 6.6, columns: 8 } as const;

/** String-light spans: from (x0,z0) to (x1,z1) at hook height y (the string sags below it). */
export interface LightSpan {
  from: [number, number];
  to: [number, number];
  y: number;
}
export const XMAS_LIGHT_SPANS: LightSpan[] = [
  // Under the ledges, from pilaster to pilaster.
  ...Array.from({ length: WALLS.bays }, (_, i) => WALLS.x0 + i * WALLS.bay).flatMap((x) =>
    [WALLS.south + 0.62, WALLS.north - 0.62].map((z) => ({ from: [x, z] as [number, number], to: [x + WALLS.bay, z] as [number, number], y: 5.92 })),
  ),
  // From column to column around the dome.
  ...Array.from({ length: DOME.columns }, (_, i) => {
    const at = (k: number): [number, number] => {
      const a = ((k + 0.5) / DOME.columns) * Math.PI * 2;
      return [DOME.x + Math.cos(a) * DOME.ring, DOME.z + Math.sin(a) * DOME.ring];
    };
    return { from: at(i), to: at(i + 1), y: 8.3 };
  }),
];

/** Giant ornaments hanging from the ceiling (x, z, height of the ornament's top). */
export const XMAS_ORNAMENTS: [number, number, number][] = [
  [1.95, -5.2, 6.7],
  [1.95, 6.6, 6.3],
  [19.15, -5.2, 6.4],
  [23.45, 6.6, 6.8],
  [29.9, -5.2, 6.7],
  [32.0, 6.6, 6.2],
];

/** Christmas screen on the planted wall opposite the till: centre, and the way it faces. */
export const XMAS_SCREEN = { x: 1.95, y: 2.75, z: WALLS.north - 0.3, yaw: Math.PI, width: 3.2 } as const;

/** Wreaths on the pilasters: x, y (bottom), z, yaw (0 = facing +Z). */
export const XMAS_WALL_WREATHS: [number, number, number, number][] = Array.from({ length: WALLS.bays - 1 }, (_, i) => WALLS.x0 + (i + 1) * WALLS.bay).flatMap((x) => [
  // Not over the mall's plan, which runs across the last two bays on that side.
  ...(x > 29 ? [] : [[x, 3.7, WALLS.south + 0.36, 0] as [number, number, number, number]]),
  [x, 3.7, WALLS.north - 0.36, Math.PI] as [number, number, number, number],
]);

/** Stockings on the front of the till. */
export const XMAS_STOCKINGS = { x: 1.95, y: 0.32, z: -6.54, yaw: Math.PI / 2 } as const;
