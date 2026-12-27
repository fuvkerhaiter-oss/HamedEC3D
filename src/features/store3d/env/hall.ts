/**
 * The entrance hall of the mall, where every visit starts: a bright hall in the mall's own stone, with the golden
 * balloon dog under a glass dome, WEGO SHIIIP's own products in lit wall niches, the games and boards along the sides
 * and, straight ahead, the gate to the avenues.
 *
 *   x −4.5            4.1   8.4   10.55   12.7   17                21.3                       34.2
 *   z −9.3 ┌─────┬─────┬─────┬── W1 ──┬── W2 ──┬─ claw ─┬── tree (Christmas) ──┬── mall plan ──┐
 *          │doors│     │ till│        ╭───────╮│        │                      │               │
 *   z  0.7 │ ▶ start   │     │        │  DOG  ││   ·    trees both sides   ·                gate ▶ Golden Avenue
 *          │     │     │     │        ╰───────╯│        │                      │               │
 *   z 10.7 └─────┴─────┴ duck┴── W3 ──┴── W4 ──┴ wheel ─┴── supporters ────────┴── what's new ─┘
 *
 * Whoever walks in is greeted from both sides, with the middle left open: on the left wall the champions' stage (the best shoppers of the club),
 * on the right wall the magic mirror with the shopper's own character.
 *
 * Pure data + math (no three.js), shared by the renderer (mall/Hall), collisions, the maps, the bots and tests.
 */
import { CHRISTMAS_ON, christmasColliders } from "./christmas";
import { MALL } from "./mall";
import type { Box, EnvLayout, ShelfFace, Vec3 } from "./types";

export const HALL = {
  /** Glass front with the doors. */
  x0: -4.5,
  /** Wall with the mall gate in it. */
  x1: MALL.gate.x0,
  z0: -9.3,
  z1: 10.7,
  /** Centre line: the same as Golden Avenue's, so the way in is one straight view. */
  zc: 0.7,
  ceiling: MALL.ceiling,
  /** Top of the lower wall storey (as on the avenues). */
  storey: MALL.storey,
  /** Wall bays, one pilaster every `bay` metres. */
  bays: 9,
  bay: 4.3,
  wallT: 0.4,
} as const;

/** x of the middle of wall bay `i` (0 = at the doors, 8 = at the gate). */
export const bayX = (i: number) => HALL.x0 + (i + 0.5) * HALL.bay;

/** Round room under the glass dome, in the middle of the hall. */
export const ROTUNDA = { x: 10.55, z: HALL.zc, columns: 8, ring: 6.6, columnR: 0.42, opening: 6.1, drum: 0.9, rise: 4.3 } as const;
/** Round stage with the balloon dog and cat. */
export const STAGE = { x: ROTUNDA.x, z: ROTUNDA.z, r: 2.5, top: 0.72 } as const;

/** Column centres around the stage; the axis to the gate runs between two of them. */
export const COLUMNS: { x: number; z: number; a: number }[] = Array.from({ length: ROTUNDA.columns }, (_, i) => {
  const a = ((i + 0.5) / ROTUNDA.columns) * Math.PI * 2;
  return { x: ROTUNDA.x + Math.cos(a) * ROTUNDA.ring, z: ROTUNDA.z + Math.sin(a) * ROTUNDA.ring, a };
});

export const STORE_CONFIG = {
  /** Just inside the doors, looking down the whole hall: dog, gate, avenue. */
  spawn: [-3.2, 1.0, HALL.zc] as Vec3,
  spawnYaw: -Math.PI / 2, // facing +X
} as const;

/** Where one of many people comes in: all over the entrance, so nobody stands inside somebody else. `a`, `b` = 0…1. */
export const arrival = (a: number, b: number): Vec3 => [STORE_CONFIG.spawn[0] + a * 1.8, STORE_CONFIG.spawn[1], STORE_CONFIG.spawn[2] + (b - 0.5) * 4.4];

/** The doors to the outside, in the middle of the glass front. */
export const ENTRANCE = { x: HALL.x0, z0: HALL.zc - 2.6, z1: HALL.zc + 2.6 } as const;

// ───────────────────────────── WEGO SHIIIP's own shelves ─────────────────────────────

/** Lit niche in a wall bay: four boards of products under an arch. */
export const NICHE = { width: 3.1, depth: 0.57, boards: [0.5, 0.97, 1.45, 1.92], head: 2.42 } as const;
const niche = (id: string, bay: number, side: "S" | "N"): ShelfFace => {
  const s = side === "S" ? 1 : -1; // into the hall
  const wall = side === "S" ? HALL.z0 : HALL.z1;
  const x = bayX(bay);
  const half = NICHE.width / 2 - 0.05;
  return {
    id,
    run: id,
    normal: [0, 0, s],
    frontEdge: wall + s * NICHE.depth,
    backEdge: wall + s * 0.08,
    bays: [[x - half, x - 0.02], [x + 0.02, x + half]],
    boards: [...NICHE.boards],
    clearance: 0.42,
    sign: [x, 3.12, wall + s * 0.09],
  };
};
/** W1 and W2 left, W3 and W4 right of the dog as you walk in. */
export const HOUSE_SHELVES: ShelfFace[] = [niche("W1", 3, "S"), niche("W2", 4, "S"), niche("W3", 3, "N"), niche("W4", 4, "N")];
/** Where each shelf is, in words (admin pages). */
export const shelfPlace = (id: string): string =>
  ({ W1: "left of the golden dog, first niche", W2: "left of the golden dog, second niche", W3: "right of the golden dog, first niche", W4: "right of the golden dog, second niche" })[id] ?? id;

/** Till of the house, beside the doors (E opens the cart and checkout). */
export const CHECKOUT_DESK: Box = { min: [bayX(1) - 1.6, 0, -7.5], max: [bayX(1) + 1.6, 1.08, -6.6] };

// ───────────────────────────── attractions ─────────────────────────────

/** Walk-blocking box around a rectangle turned by `yaw` (its front looks along (sin yaw, cos yaw)). */
function turned(p: { x: number; z: number; yaw: number }, halfWidth: number, back: number, front: number): Box {
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  const pts = [[-halfWidth, -back], [halfWidth, -back], [halfWidth, front], [-halfWidth, front]].map(([lx, lz]) => [p.x + lx! * c + lz! * s, p.z - lx! * s + lz! * c] as const);
  const xs = pts.map((q) => q[0]);
  const zs = pts.map((q) => q[1]);
  return { min: [Math.min(...xs), 0, Math.min(...zs)], max: [Math.max(...xs), 2, Math.max(...zs)] };
}

/** "Who supported us from the beginning" sign (admin content: /admin/supporters). */
export const SUPPORTERS_STAND = { x: 23.6, z: 8.7, yaw: -2.75, width: 2.6, depth: 0.6 } as const;
export const supportersStandCollider = (): Box => turned(SUPPORTERS_STAND, SUPPORTERS_STAND.width / 2, SUPPORTERS_STAND.depth / 2, SUPPORTERS_STAND.depth / 2);

/** Big "lucky wheel" with the supporters' names; the footprint covers the stand and the plinths beside it. */
export const LUCKY_WHEEL = { x: 19.0, z: 8.75, yaw: -2.85, halfWidth: 1.6, back: 0.7, front: 1.35 } as const;
export const luckyWheelCollider = (): Box => turned(LUCKY_WHEEL, LUCKY_WHEEL.halfWidth, LUCKY_WHEEL.back, LUCKY_WHEEL.front);

/** "What's new" screen wall along the north wall, last thing before the gate. */
export const UPDATES_DISPLAY = { x: 29.9, z: HALL.z1 - 0.62, width: 7.6, depth: 0.6 } as const;
export function updatesDisplayCollider(): Box {
  const { x, z, width, depth } = UPDATES_DISPLAY;
  return { min: [x - width / 2, 0, z - depth / 2], max: [x + width / 2, 2, HALL.z1] };
}

/** Prize claw machine (faces the hall) and the rubber duck on its little stage. */
export const CLAW = { x: bayX(5), z: -8.1, half: 0.9 } as const;
export const DUCKY = { x: bayX(1), z: 8.6, radius: 1.45 } as const;

/** A spot on a long wall: local x runs along it (to the right of someone looking at it), z comes out of the wall. */
const onWall = (bay: number, side: "S" | "N") => {
  const [x, z, d] = [bayX(bay), side === "S" ? HALL.z0 : HALL.z1, side === "S" ? 1 : -1];
  return { x, z, yaw: side === "S" ? 0 : Math.PI, at: (lx: number, lz: number) => ({ x: x + d * lx, z: z + d * lz }) };
};
/**
 * The champions' stage, built into the left wall between two pilasters: three drums (first place in the middle) on a
 * round step before a round-topped board. The figures look towards the doors (`turn`), where shoppers come from.
 */
export const CHAMPIONS = {
  ...onWall(2, "S"),
  turn: -0.36,
  scale: 1.1,
  step: [{ r: 2.3, y: 0.08 }, { r: 2.04, y: 0.16 }],
  drumR: 0.48,
  // Far enough apart that a champion's wings don't cover a neighbour's face.
  drums: [{ x: 0, z: 1.3, h: 0.7 }, { x: -1.18, z: 1.14, h: 0.48 }, { x: 1.22, z: 1.22, h: 0.36 }],
  board: { width: 3.24, z: 0.2, y0: 0.2, spring: 4.0, top: 4.86 },
} as const;
/** The magic mirror on the right wall, opposite: the shopper's own character; opens the fitting room. */
export const MIRROR = { ...onWall(2, "N"), turn: 0.42, scale: 1.18, stand: { z: 1.36, r: 0.66, h: 0.26 }, width: 1.7, z0: 0.34, top: 3.5 } as const;

/** Big lit plan of the mall on the south wall by the gate (E opens the map). */
export const WALL_PLAN = { x: 29.9, y: 3.0, z: HALL.z0, w: 5.6, h: 3.5 } as const;

/** Ficus trees lining the way to the gate. The Christmas tree takes the place of two of them. */
export const POTS: { x: number; z: number; h: number }[] = [21.3, 25.6, 29.9].flatMap((x) =>
  [-3.9, 5.3].filter((z) => !(CHRISTMAS_ON && z < 0 && x < 26)).map((z) => ({ x, z, h: 4.1 })),
);

// ───────────────────────────── collisions ─────────────────────────────

const box = (min: Vec3, max: Vec3): Box => ({ min, max });
const around = (x: number, z: number, hx: number, hz: number, h: number): Box => box([x - hx, 0, z - hz], [x + hx, h, z + hz]);

function hallWalls(): Box[] {
  const { x0, x1, z0, z1, wallT: t } = HALL;
  const g = MALL.gate;
  const h = 4;
  return [
    box([x0 - t, 0, z0 - t], [x1 + t, h, z0]), // south
    box([x0 - t, 0, z1], [x1 + t, h, z1 + t]), // north
    box([x0 - t, 0, z0 - t], [x0 + 0.12, h, z1 + t]), // glass front
    box([x1, 0, z0 - t], [x1 + t, h, g.z0]), // either side of the gate
    box([x1, 0, g.z1], [x1 + t, h, z1 + t]),
  ];
}

function hallFixtures(): Box[] {
  const r = STAGE.r;
  const k = r * 0.74;
  return [
    // Round stage ≈ two crossed boxes + the diagonal square.
    around(STAGE.x, STAGE.z, r, r * 0.42, 3),
    around(STAGE.x, STAGE.z, r * 0.42, r, 3),
    around(STAGE.x, STAGE.z, k, k, 3),
    ...COLUMNS.map((c) => around(c.x, c.z, 0.46, 0.46, 4)),
    ...HOUSE_SHELVES.map((f) => shelfBox(f)),
    CHECKOUT_DESK,
    around(CLAW.x, CLAW.z, CLAW.half, CLAW.half, 2.5),
    around(DUCKY.x, DUCKY.z, DUCKY.radius, DUCKY.radius, 2.5),
    ...championsColliders(),
    ...mirrorColliders(),
    supportersStandCollider(),
    luckyWheelCollider(),
    updatesDisplayCollider(),
    ...POTS.map((p) => around(p.x, p.z, 0.5, 0.5, 2)),
  ];
}

/** Boxes in the local measures of a spot on a wall: half width, from, to (metres out of the wall). */
const blocks = (p: { at: (lx: number, lz: number) => { x: number; z: number } }, list: readonly (readonly [number, number, number])[]): Box[] =>
  list.map(([hx, z0, z1]) => {
    const [a, b] = [p.at(-hx, z0), p.at(hx, z1)];
    return box([Math.min(a.x, b.x), 0, Math.min(a.z, b.z)], [Math.max(a.x, b.x), 3, Math.max(a.z, b.z)]);
  });
/** The round step, as three boxes. */
export const championsColliders = (): Box[] => blocks(CHAMPIONS, [[2.1, 0, 0.9], [1.75, 0.9, 1.5], [1.15, 1.5, 2.05]]);
export const mirrorColliders = (): Box[] => blocks(MIRROR, [[1.6, 0, 0.95], [MIRROR.stand.r, 0.95, MIRROR.stand.z + MIRROR.stand.r]]);

/** Footprint of a niche. */
export function shelfBox(f: ShelfFace): Box {
  const pad = 0.17;
  return { min: [f.bays[0]![0] - pad, 0, Math.min(f.frontEdge, f.backEdge) - 0.08], max: [f.bays.at(-1)![1] + pad, 2.5, Math.max(f.frontEdge, f.backEdge) + 0.08] };
}

/** The entrance hall as shoppers walk it and products fill it. */
export const STORE_ENV: EnvLayout = {
  source: "env/hall.ts",
  interior: { min: [HALL.x0, 0, HALL.z0], max: [HALL.x1, HALL.ceiling, HALL.z1] },
  ceilingY: HALL.ceiling,
  walls: hallWalls(),
  fixtures: [...hallFixtures(), ...(CHRISTMAS_ON ? christmasColliders() : [])],
  runs: HOUSE_SHELVES.map((f) => ({ id: f.run, box: shelfBox(f) })),
  faces: HOUSE_SHELVES,
  checkout: CHECKOUT_DESK,
};
