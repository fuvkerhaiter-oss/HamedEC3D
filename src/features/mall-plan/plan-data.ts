/**
 * The mall seen from above: rooms, floors and landmarks in metres (same axes as the 3D store: +x right, +z down).
 * Used by the map in the store, the mini-map, the landing page and the booking page.
 */
import type { PublicShop } from "@/features/rentals/format";
import { CHRISTMAS_ON, XMAS_TREE } from "@/features/store3d/env/christmas";
import { CHAMPIONS, CLAW, DUCKY, HALL, ENTRANCE as DOORS, LUCKY_WHEEL, POTS, STAGE, STORE_ENV, SUPPORTERS_STAND, UPDATES_DISPLAY } from "@/features/store3d/env/hall";
import { AVENUES, BENCH, BENCHES, BONE_MONUMENT, COURT_TREES, COURTS, DIRECTORIES, FOUNTAIN, GARDEN_BEDS, GIFTS, MALL, PARK, PAW_MONUMENT, TREE_RINGS, unitLook } from "@/features/store3d/env/mall";
import { SHOP_UNITS, intoStore, wallOf, type ShopUnit } from "@/features/store3d/env/shops";
import { signColor } from "@/features/store3d/wing/sign-color";

/** Whole site shown on a plan (m), shop rooms included. */
export const SITE = { minX: -9, maxX: 161, minZ: -33.5, maxZ: 78.5 } as const;
export const SITE_W = SITE.maxX - SITE.minX;
export const SITE_H = SITE.maxZ - SITE.minZ;

export interface PlanRect {
  x: number;
  y: number;
  w: number;
  h: number;
}
const rect = (x0: number, z0: number, x1: number, z1: number): PlanRect => ({ x: x0, y: z0, w: x1 - x0, h: z1 - z0 });

export interface Tile extends PlanRect {
  unit: ShopUnit;
  /** Door: centre, width and which way it opens (+1 = down the plan). */
  door: { x: number; y: number; w: number; dir: 1 | -1 };
  num: string;
  brand: string | null;
  color: string;
  free: boolean;
}

/** One tile per rental shop. `shops` null = nothing known about who rents what (all shown as shops to rent). */
export function planTiles(shops: ReadonlyMap<string, PublicShop> | null): Tile[] {
  return SHOP_UNITS.map((unit) => {
    const shop = shops?.get(unit.id);
    const free = shop?.state !== "rented";
    const { inner } = wallOf(unit);
    const dir = intoStore(unit.side) as 1 | -1;
    const depth = unit.depth;
    const gap = 0.3;
    return {
      unit,
      x: unit.roomX0 + gap,
      w: unit.roomX1 - unit.roomX0 - 2 * gap,
      y: dir > 0 ? inner - depth : inner + 0.4,
      h: depth - 0.4,
      door: { x: unit.x, y: inner, w: 3.6, dir },
      num: unit.label.replace(/\D/g, ""),
      brand: free ? null : (shop?.brand ?? shop?.storefront?.brand ?? "").trim() || "Reserved",
      color: free ? unitLook(unit).frame : signColor(shop?.door?.frame ?? "#000000"),
      free,
    };
  });
}

/** Breaks a brand into at most two short lines that fit a shop's tile. */
export function brandLines(brand: string, max = 9): string[] {
  const lines: string[] = [""];
  for (const w of brand.split(/\s+/)) {
    const last = lines[lines.length - 1]!;
    if (!last || (last + " " + w).length <= max) lines[lines.length - 1] = last ? `${last} ${w}` : w;
    else lines.push(w);
  }
  return lines.slice(0, 2).map((l) => (l.length > max + 2 ? `${l.slice(0, max + 1)}…` : l));
}

const env = STORE_ENV;
const { golden, garden } = AVENUES;

/** The doors, in the west wall of the entrance hall. */
export const ENTRANCE = { x: DOORS.x, z0: DOORS.z0, z1: DOORS.z1 } as const;

export const FLOORS = {
  hall: rect(HALL.x0, HALL.z0, HALL.x1, HALL.z1),
  gate: rect(MALL.gate.x0 - 0.4, MALL.gate.z0, MALL.gate.x1 + 0.4, MALL.gate.z1),
  golden: rect(MALL.x0, golden.z0, MALL.x1, golden.z1),
  garden: rect(MALL.x0, garden.z0, MALL.x1, garden.z1),
  courts: COURTS.map((c) => rect(c.x0, c.z0 - 0.2, c.x1, c.z1 + 0.2)),
  lawn: rect(PARK.x0, PARK.z0, PARK.x1, PARK.z1),
} as const;

/** Shelves and other things standing in the entrance hall (the round stage, trees and badges are drawn on their own). */
export const RUNS: PlanRect[] = env.runs.map((r) => rect(r.box.min[0], r.box.min[2], r.box.max[0], r.box.max[2]));
export const FIXTURES: PlanRect[] = [
  rect(CLAW.x - CLAW.half, CLAW.z - CLAW.half, CLAW.x + CLAW.half, CLAW.z + CLAW.half),
  rect(UPDATES_DISPLAY.x - UPDATES_DISPLAY.width / 2, UPDATES_DISPLAY.z - UPDATES_DISPLAY.depth / 2, UPDATES_DISPLAY.x + UPDATES_DISPLAY.width / 2, HALL.z1),
];
export const CHECKOUT: PlanRect | null = env.checkout ? rect(env.checkout.min[0], env.checkout.min[2], env.checkout.max[0], env.checkout.max[2]) : null;

export const TREES: { x: number; y: number; r: number }[] = [
  ...POTS.map((t) => ({ x: t.x, y: t.z, r: 0.95 })),
  ...TREE_RINGS.map((t) => ({ x: t.x, y: t.z, r: 2 })),
  ...COURT_TREES.map((t) => ({ x: t.x, y: t.z, r: 1.5 })),
  ...PARK.trees.map((t) => ({ x: t.x, y: t.z, r: 1.6 })),
];
export const BEDS: PlanRect[] = GARDEN_BEDS.map((b) => rect(b.x - b.hx, b.z - b.hz, b.x + b.hx, b.z + b.hz));
export const SEATS: PlanRect[] = BENCHES.map((b) => {
  const [hx, hz] = b.along === "x" ? [BENCH.length / 2, BENCH.depth / 2] : [BENCH.depth / 2, BENCH.length / 2];
  return rect(b.x - hx, b.z - hz, b.x + hx, b.z + hz);
});
export const KIOSKS = DIRECTORIES.map((d) => ({ x: d.x, y: d.z }));

export const SIGHTS = {
  dog: { x: STAGE.x, y: STAGE.z, r: STAGE.r },
  duck: { x: DUCKY.x, y: DUCKY.z, r: DUCKY.radius },
  champions: { x: CHAMPIONS.at(0, 1.5).x, y: CHAMPIONS.at(0, 1.5).z },
  fountain: { x: FOUNTAIN.x, y: FOUNTAIN.z, r: FOUNTAIN.r },
  gifts: { x: GIFTS.x, y: GIFTS.z, r: GIFTS.r },
  paw: { x: PAW_MONUMENT.x, y: PAW_MONUMENT.z },
  bone: { x: BONE_MONUMENT.x, y: BONE_MONUMENT.z },
  wheel: { x: LUCKY_WHEEL.x, y: LUCKY_WHEEL.z },
  supporters: { x: SUPPORTERS_STAND.x, y: SUPPORTERS_STAND.z },
  updates: { x: UPDATES_DISPLAY.x, y: HALL.z1 - 0.4 },
  tree: CHRISTMAS_ON ? { x: XMAS_TREE.x, y: XMAS_TREE.z } : null,
} as const;

/** Names written on the floor. `place` = the place they stand for (map/places). */
export const NAMES: { place: string; text: string; x: number; y: number; size: number }[] = [
  { place: "golden", text: "Golden Avenue", x: 72, y: golden.zc - 5.6, size: 3.1 },
  { place: "golden", text: "Golden Avenue", x: 128, y: golden.zc - 5.6, size: 3.1 },
  { place: "garden", text: "Garden Avenue", x: 72, y: garden.zc + 5.7, size: 3.1 },
  { place: "garden", text: "Garden Avenue", x: 128, y: garden.zc + 5.7, size: 3.1 },
  { place: "dog", text: "Entrance hall", x: 22.6, y: 1, size: 1.65 },
  { place: "welcome", text: "Welcome Court", x: 44.5, y: 19.6, size: 1.65 },
  { place: "fountain", text: "Fountain Court", x: 99.5, y: 18.4, size: 1.8 },
  { place: "park", text: "Pet Park", x: 153.5, y: 11.6, size: 1.8 },
];
