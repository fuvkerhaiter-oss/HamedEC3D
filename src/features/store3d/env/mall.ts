/**
 * The mall behind the entrance hall: a gate opens onto two parallel shopping avenues joined by three courts (a loop, so
 * nobody has to turn back), with all 40 rental shops (SHOP 01 → SHOP 40).
 *
 *            x 37.5  39.5  51.5                 91.5   107.5                147.5  159.5
 *   z −8.3   ┌─────┬── shops (12, left side) ──────────────────────────────────────────┐
 *            │ gate →   │                  GOLDEN AVENUE                       │       │
 *   z  9.7   │ WELCOME  ├── 4 shops ──────────┬ FOUNTAIN ┬── 4 shops ──────────┤ PET   │
 *            │ COURT    ├── 4 shops ──────────┴ COURT    ┴── 4 shops ──────────┤ PARK  │
 *   z 42.7   │          │                  GARDEN AVENUE                       │       │
 *   z 60.7   └─────┴── shops (12, right side) ─────────────────────────────────────────┘
 *
 * Pure data + math (no three.js, no React), shared by the renderer (mall/*), collisions, the map, the booking page's
 * floor plan and tests.
 */
import type { Box, Vec3 } from "./types";
import type { ShopUnit } from "./shops";

/** Level of the finished floor everywhere (hall and mall); shoppers and trolleys stand on it. */
export const MALL_FLOOR_Y = 0.088;

export type AvenueId = "golden" | "garden";

export interface Avenue {
  id: AvenueId;
  name: string;
  /** Inner faces of its two long walls. */
  z0: number;
  z1: number;
  /** Centre line. */
  zc: number;
}

export const MALL = {
  /** Gate passage between the entrance hall (env/hall) and the mall. */
  gate: { x0: 34.2, x1: 37.5, z0: -4.1, z1: 5.5, height: 4.7 },
  x0: 37.5,
  x1: 159.5,
  z0: -8.3,
  z1: 60.7,
  /** Flat ceiling height; the avenues have a glass vault above their middle. */
  ceiling: 9.5,
  /** Shop storey: the gallery slab above the shop signs starts here. */
  storey: 5.95,
  wallT: 0.4,
  vault: { halfWidth: 4, rise: 3.2 },
} as const;

export const AVENUES: Record<AvenueId, Avenue> = {
  golden: { id: "golden", name: "Golden Avenue", z0: -8.3, z1: 9.7, zc: 0.7 },
  garden: { id: "garden", name: "Garden Avenue", z0: 42.7, z1: 60.7, zc: 51.7 },
};

export type CourtId = "welcome" | "fountain" | "park";
export interface Court {
  id: CourtId;
  name: string;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
/** Cross halls between the avenues. */
export const COURTS: Court[] = [
  { id: "welcome", name: "Welcome Court", x0: 37.5, x1: 51.5, z0: 9.7, z1: 42.7 },
  { id: "fountain", name: "Fountain Court", x0: 91.5, x1: 107.5, z0: 9.7, z1: 42.7 },
  { id: "park", name: "Pet Park", x0: 147.5, x1: 159.5, z0: 9.7, z1: 42.7 },
];
export const court = (id: CourtId) => COURTS.find((c) => c.id === id)!;

// ───────────────────────────── shops ─────────────────────────────

/** Every shop: 10 m wide, 16 m deep. */
export const MALL_ROOM = { width: 10, depth: 16 } as const;

/** Room extents along x of every row of shops. */
export const OUTER_ROW = { x0: 39.5, shops: 12 } as const; // without a gap, to the far end
export const INNER_BLOCKS = [51.5, 107.5]; // two blocks of four, the fountain court between them

interface Slot {
  side: "N" | "S";
  roomX0: number;
}
function avenueSlots(av: AvenueId): Slot[] {
  const outer = Array.from({ length: OUTER_ROW.shops }, (_, i) => OUTER_ROW.x0 + i * MALL_ROOM.width);
  const inner = INNER_BLOCKS.flatMap((x0) => Array.from({ length: 4 }, (_, i) => x0 + i * MALL_ROOM.width));
  // Golden Avenue's outer wall is its south one, Garden Avenue's its north one.
  const slots: Slot[] = [
    ...outer.map((roomX0) => ({ side: av === "golden" ? ("S" as const) : ("N" as const), roomX0 })),
    ...inner.map((roomX0) => ({ side: av === "golden" ? ("N" as const) : ("S" as const), roomX0 })),
  ];
  return slots.sort((a, b) => a.roomX0 - b.roomX0 || a.side.localeCompare(b.side));
}

function mallUnits(): ShopUnit[] {
  let n = 1;
  return (["golden", "garden"] as const).flatMap((id) => {
    const av = AVENUES[id];
    return avenueSlots(id).map(({ side, roomX0 }): ShopUnit => {
      const inner = side === "S" ? av.z0 : av.z1;
      const num = n++;
      return {
        id: `shop-${num}`,
        label: `SHOP ${String(num).padStart(2, "0")}`,
        side,
        x: roomX0 + MALL_ROOM.width / 2,
        roomX0,
        roomX1: roomX0 + MALL_ROOM.width,
        depth: MALL_ROOM.depth,
        planes: { inner, outer: side === "S" ? inner - MALL.wallT : inner + MALL.wallT },
        avenue: id,
      };
    });
  });
}
export const MALL_UNITS: ShopUnit[] = mallUnits();

/** Look of a shop nobody rents yet (a rented one uses its tenant's door style). `clad` = the painted front. */
export interface UnitLook {
  frame: string;
  light: string;
  clad: string;
}
const LOOKS: UnitLook[] = [
  { frame: "#8c2f27", light: "#ffcf7a", clad: "#eadcc4" }, // oxblood
  { frame: "#1f5a45", light: "#bff0c8", clad: "#d5dfcd" }, // racing green
  { frame: "#27456f", light: "#a9d8ff", clad: "#d4dde6" }, // navy
  { frame: "#a04a5e", light: "#ffc2cf", clad: "#eedcd8" }, // raspberry
  { frame: "#b8672c", light: "#ffd59a", clad: "#efdfc6" }, // burnt orange
  { frame: "#574272", light: "#dcc8ff", clad: "#e0dae6" }, // plum
  { frame: "#23686b", light: "#a8f0ea", clad: "#d2e0dc" }, // petrol
  { frame: "#8a6a2c", light: "#ffe9b0", clad: "#ebe1c9" }, // old gold
];
/** Neighbours and shops across the avenue always differ. */
export function unitLook(u: Pick<ShopUnit, "id">): UnitLook {
  const n = Number(u.id.slice(5));
  return LOOKS[(n * 3) % LOOKS.length]!;
}

/** Where a visitor stands to look at a shop (in front of its door), facing it. */
export function shopViewpoint(u: ShopUnit, wallInner: number): { x: number; z: number; yaw: number } {
  const into = u.side === "N" ? -1 : 1;
  return { x: u.x, z: wallInner + into * 4.6, yaw: u.side === "N" ? Math.PI : 0 };
}

// ───────────────────────────── fixed things on the floor ─────────────────────────────

/** Round planters with a tree and a bench ring down the middle of Golden Avenue. */
export const TREE_RINGS: { x: number; z: number; r: number }[] = [58.5, 70.5, 82.5, 116.5, 128.5, 140.5].map((x) => ({ x, z: AVENUES.golden.zc, r: 1.45 }));
/** Long flower beds with trees down the middle of Garden Avenue. */
export const GARDEN_BEDS: { x: number; z: number; hx: number; hz: number }[] = [60, 73.5, 86, 113, 125.5, 139].map((x) => ({ x, z: AVENUES.garden.zc, hx: 3.1, hz: 1.05 }));
/** Landmarks at the two crossings of the fountain court. */
export const PAW_MONUMENT = { x: 99.5, z: AVENUES.golden.zc, r: 2.1 } as const;
export const BONE_MONUMENT = { x: 99.5, z: AVENUES.garden.zc, r: 2.1 } as const;
export const FOUNTAIN = { x: 99.5, z: 26.2, r: 4.2 } as const;
/** Square planters with a tree. */
export const COURT_TREES: { x: number; z: number; court: CourtId }[] = [
  ...[-5.6, 5.6].flatMap((dx) => [14.2, 38.2].map((z) => ({ x: 99.5 + dx, z, court: "fountain" as const }))),
  ...[-4.9, 4.9].flatMap((dx) => [14.2, 38.2].map((z) => ({ x: 44.5 + dx, z, court: "welcome" as const }))),
];
export const COURT_TREE_HALF = 0.8;
/** Benches: centre, along x or z. */
export const BENCHES: { x: number; z: number; along: "x" | "z" }[] = [
  { x: 93.2, z: 26.2, along: "z" }, { x: 105.8, z: 26.2, along: "z" },
  { x: 39.2, z: 26.2, along: "z" }, { x: 49.8, z: 26.2, along: "z" },
  ...[64.5, 76.5, 122.5, 134.5].map((x) => ({ x, z: AVENUES.golden.zc, along: "x" as const })),
];
export const BENCH = { length: 2.2, depth: 0.62 } as const;
/** Stack of giant gift boxes in the welcome court. */
export const GIFTS = { x: 44.5, z: 26.2, r: 2.3 } as const;
/** Touch-screen directories (E opens the shop directory). `yaw`: the screen looks along (sin yaw, cos yaw). */
export const DIRECTORIES: { x: number; z: number; yaw: number }[] = [
  { x: 44.5, z: 7.6, yaw: -2.36 },
  { x: 90, z: AVENUES.golden.zc, yaw: -Math.PI / 2 },
  { x: 44.5, z: 40.4, yaw: 0 },
  { x: 109, z: AVENUES.garden.zc, yaw: Math.PI / 2 },
];
export const DIRECTORY_HALF = 0.55;

/** The indoor pet park: lawn, low fence with an opening at both ends, and things to look at. */
export const PARK = {
  x0: 149.3,
  x1: 157.7,
  z0: 13.2,
  z1: 39.2,
  gate: 1.5,
  trees: [
    { x: 151.1, z: 16.6 },
    { x: 156.0, z: 26.0 },
    { x: 151.2, z: 35.6 },
  ],
  houses: [
    { x: 156.0, z: 17.6, yaw: -Math.PI / 2 },
    { x: 156.0, z: 34.8, yaw: -Math.PI / 2 },
  ],
  hoops: [20.4, 23.4, 29.2],
  hydrant: { x: 151.0, z: 30.6 },
  frame: { x: 151.3, z: 25.4 },
} as const;

const box = (min: Vec3, max: Vec3): Box => ({ min, max });
const around = (x: number, z: number, hx: number, hz: number, h: number): Box => box([x - hx, 0, z - hz], [x + hx, h, z + hz]);

/** Long walls with shop doors in them: the caller cuts a gap for every open shop (shop-interior wallsWithDoorGaps). */
export function mallShopWalls(): Box[] {
  const { golden, garden } = AVENUES;
  const t = MALL.wallT;
  const h = 4;
  const inner = INNER_BLOCKS.map((x0) => [x0, x0 + 4 * MALL_ROOM.width] as const);
  return [
    box([MALL.x0, 0, golden.z0 - t], [MALL.x1, h, golden.z0]),
    ...inner.map(([a, b]) => box([a, 0, golden.z1], [b, h, golden.z1 + t])),
    ...inner.map(([a, b]) => box([a, 0, garden.z0 - t], [b, h, garden.z0])),
    box([MALL.x0, 0, garden.z1], [MALL.x1, h, garden.z1 + t]),
  ];
}

/** Everything else that blocks the way: gate, end walls, court walls, planters, fountain, park. */
export function mallColliders(): Box[] {
  const g = MALL.gate;
  const { golden, garden } = AVENUES;
  const h = 4;
  const T = 0.3;
  const walls: Box[] = [
    // Gate passage, both sides, and the mall's west wall either side of it.
    box([g.x0, 0, -6.98], [g.x1, h, g.z0]),
    box([g.x0, 0, g.z1], [g.x1, h, 8.38]),
    box([MALL.x0 - T, 0, golden.z0 - T], [MALL.x0, h, g.z0]),
    box([MALL.x0 - T, 0, g.z1], [MALL.x0, h, garden.z1 + T]),
    box([MALL.x1, 0, golden.z0 - T], [MALL.x1 + T, h, garden.z1 + T]),
    // Court side walls (the shops' outer partitions).
    ...INNER_BLOCKS.flatMap((x0) => [x0, x0 + 4 * MALL_ROOM.width]).map((x) => box([x - 0.12, 0, golden.z1], [x + 0.12, h, garden.z0])),
  ];
  const f = FOUNTAIN;
  const k = f.r * 0.72;
  const p = PARK;
  const fence = 1.0;
  const cx = (p.x0 + p.x1) / 2;
  const props: Box[] = [
    ...TREE_RINGS.map((t) => around(t.x, t.z, t.r, t.r, 0.55)),
    ...GARDEN_BEDS.map((b) => around(b.x, b.z, b.hx, b.hz, 0.8)),
    around(PAW_MONUMENT.x, PAW_MONUMENT.z, PAW_MONUMENT.r, PAW_MONUMENT.r, 3),
    around(BONE_MONUMENT.x, BONE_MONUMENT.z, BONE_MONUMENT.r, BONE_MONUMENT.r, 3),
    // Round basin ≈ two crossed boxes + the diagonal square.
    around(f.x, f.z, f.r, f.r * 0.42, 3),
    around(f.x, f.z, f.r * 0.42, f.r, 3),
    around(f.x, f.z, k, k, 3),
    ...COURT_TREES.map((t) => around(t.x, t.z, COURT_TREE_HALF, COURT_TREE_HALF, 0.9)),
    ...BENCHES.map((b) => around(b.x, b.z, (b.along === "x" ? BENCH.length : BENCH.depth) / 2, (b.along === "x" ? BENCH.depth : BENCH.length) / 2, 0.5)),
    around(GIFTS.x, GIFTS.z, GIFTS.r, GIFTS.r, 3),
    ...DIRECTORIES.map((d) => around(d.x, d.z, DIRECTORY_HALF, DIRECTORY_HALF, 3)),
    // Park fence: long sides + the ends with an opening in the middle.
    box([p.x0 - 0.06, 0, p.z0], [p.x0 + 0.06, fence, p.z1]),
    box([p.x1 - 0.06, 0, p.z0], [p.x1 + 0.06, fence, p.z1]),
    ...[p.z0, p.z1].flatMap((z) => [
      box([p.x0, 0, z - 0.06], [cx - p.gate, fence, z + 0.06]),
      box([cx + p.gate, 0, z - 0.06], [p.x1, fence, z + 0.06]),
    ]),
    ...p.trees.map((t) => around(t.x, t.z, 0.3, 0.3, 3)),
    ...p.houses.map((d) => around(d.x, d.z, 0.75, 0.65, 1.3)),
    around(p.hydrant.x, p.hydrant.z, 0.25, 0.25, 0.95),
    around(p.frame.x, p.frame.z, 0.55, 1.25, 0.9),
  ];
  return [...walls, ...props];
}

// ───────────────────────────── what can be seen from where ─────────────────────────────

export interface MallView {
  /** The entrance hall (west of the gate). */
  store: boolean;
  golden: boolean;
  garden: boolean;
  courts: Record<CourtId, boolean>;
}

/** How far to the side of a court's opening you can stand on one avenue and still see the other through it. */
const PEEK = 10;

/**
 * Occlusion by layout: walls never let you see from one avenue into the other except through a court, and the sliding
 * doors at the gate separate the mall from the entrance hall, so whole parts can be skipped by position alone (exact, no
 * popping). Written into `out` (no allocations per frame).
 */
export function mallViewAt(x: number, z: number, gateOpen: boolean, out: MallView): MallView {
  const inMall = x > MALL.gate.x1 - 0.5;
  const nearCourt = COURTS.some((c) => x > c.x0 - PEEK && x < c.x1 + PEEK);
  out.store = !inMall || gateOpen;
  // Between the avenues the shops stand back to back (their rooms belong to the avenue they open onto).
  const back = (AVENUES.golden.z1 + AVENUES.garden.z0) / 2;
  out.golden = inMall ? z < back || nearCourt : gateOpen;
  out.garden = inMall && (z > back || nearCourt);
  for (const c of COURTS) out.courts[c.id] = inMall ? x > c.x0 - 60 && x < c.x1 + 60 : c.id === "welcome" && gateOpen;
  return out;
}

/** Where someone is, in words. */
export function mallZoneName(x: number, z: number): string | null {
  if (x < MALL.gate.x0) return null;
  if (x < MALL.x0) return "Mall gate";
  for (const c of COURTS) if (x >= c.x0 && x <= c.x1 && z > c.z0 && z < c.z1) return c.name;
  return z < (AVENUES.golden.z1 + AVENUES.garden.z0) / 2 ? AVENUES.golden.name : AVENUES.garden.name;
}
