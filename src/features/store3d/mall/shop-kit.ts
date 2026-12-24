/**
 * One mall shop (front + room behind it) as building-kit pieces in the shop's local frame (origin: door centre on the
 * wall's avenue face, +z out into the avenue, y up). The shelves use the same numbers as env/shop-interior, so a
 * tenant's products stand on them exactly like in the flagship shops.
 */
import { GONDOLA, GONDOLA_LEN, brandPanel, counterLayout, gondolaCenters, podiumLayout, roomDims, shelvingRun, windowPlinths, type UnitFrame } from "../env/shop-interior";
import { MALL } from "../env/mall";
import { SHOP_DOOR } from "../env/shops";
import * as THREE from "three";
import type { Foliage } from "./foliage";
import { AWNING, SIGN, type Kit, type Quads, type Surf } from "./kit";
import { rng } from "./textures";

/** Centre of the sign board on the front (local), and the text and badge on it. */
export const SIGN_Y = 5.06;
export const SIGN_FACE_Z = 0.36;
export const BADGE = { x: -SIGN.w / 2 + 0.2, y: SIGN_Y + 0.04, r: 0.66, z: 0.44 } as const;
export const SIGN_TEXT = { x: 0.42, y: SIGN_Y, w: 5.4, h: 1.08 } as const;

export interface ShopLook {
  /** Door frame, sign board, awning. */
  frame: string;
  /** Painted shop front. */
  clad: string;
  /** Lights and trims. */
  light: string;
}

const GOLD: Surf = { c: "#e0ad5c", m: "metal", rough: 0.3, metal: 0.72, glow: 0.1, edge: 0.008 };
const CREAM: Surf = { c: "#fbf1dc", rough: 0.35, glow: 0.14, edge: 0.02 };
const DARK: Surf = { c: "#24292c", m: "metal", rough: 0.45, metal: 0.6 };
const STEEL: Surf = { c: "#c9ced3", m: "metal", rough: 0.3, metal: 1 };
const WHITE: Surf = { c: "#f6f3ec", rough: 0.5, glow: 0.05, edge: 0.012 };
const PEG: Surf = { c: "#f1ece1", m: "peg", rough: 0.75, glow: 0.05 };
const LAMP: Surf = { c: "#fff4e2", glow: 2.4 };
/** Shop floors, timbers and baskets vary from shop to shop. */
const FLOORS = ["#dcb287", "#c39162", "#efe0ca", "#a87a4e", "#d2bb9c"];
const WOODS = ["#d2a26a", "#ad7844", "#e2c496", "#8f6540"];
const CLOTH = ["#c9b795", "#7f8f78", "#a65f45", "#54687a", "#d6c7ab", "#8a5a63"];

const W = SHOP_DOOR.width;
const H = SHOP_DOOR.height;
/** Half width of the glazed part of the front (the stone pilasters between shops cover the rest). */
const GLASS_X = 4.52;

export interface ShopParts {
  /** Opaque pieces. */
  kit: Kit;
  /** Window panes. */
  glass: Kit;
  /** Wooden floors (tinted quads). */
  boards: Quads;
  /** Pot plants. */
  leaf: Foliage;
  /** Soft dark edges. */
  edge: Quads;
}

export function buildShop(out: ShopParts, f: UnitFrame, look: ShopLook, n: number, state: { open: boolean; rented: boolean }) {
  const { kit, glass, boards } = out;
  const r = rng(n * 977);
  const { xl, xr, w, zf, zb, h } = roomDims(f);
  const d = zf - zb;
  const cz = (zf + zb) / 2;
  const frame: Surf = { c: look.frame, m: "paint", rough: 0.3, glow: 0.06, edge: 0.016 };
  const clad: Surf = { c: look.clad, m: "paint", rough: 0.5, glow: 0.06, edge: 0.012 };
  const trim: Surf = { c: "#e9e4da", m: "metal", rough: 0.35, metal: 0.7, glow: 0.04 };
  const wood: Surf = { c: WOODS[n % WOODS.length]!, m: "wood", rough: 0.48, edge: 0.01 };
  const top = MALL.storey;

  // ── front ──
  kit.span(-5, 5, H + 0.2, top, -f.t, 0, clad); // fascia the sign hangs on
  kit.span(-5, 5, H + 0.2, H + 0.27, 0, 0.05, GOLD);
  for (const s of [-1, 1]) {
    // Door posts, proud of the front, and the painted piers with the window between them.
    kit.span(s * (W / 2), s * (W / 2 + 0.28), 0, H + 0.2, -f.t - 0.02, 0.14, frame);
    kit.span(s * (W / 2 + 0.02), s * (W / 2 + 0.26), 0, 0.3, -f.t, 0.19, DARK);
    kit.span(s * (W / 2 + 0.28), s * 5, 0, 0.42, -f.t, 0.06, { ...frame, glow: 0.03 });
    kit.add("box", (s * (W / 2 + 0.28 + 5)) / 2, 0.22, 0.05, (5 - W / 2 - 0.28) * 0.86, 0.24, 0.06, { ...frame, glow: 0.07, edge: 0.03 }); // raised panel
    kit.span(s * (W / 2 + 0.28), s * 5, 0.42, 0.48, -f.t, 0.1, GOLD);
    kit.span(s * (W / 2 + 0.28), s * 5, 3.52, H + 0.2, -f.t, 0.02, clad);
    kit.span(s * GLASS_X, s * 5, 0.42, 3.6, -f.t, 0, clad);
    // Window: slim frame, one mullion, transom, pane, light line along the head.
    const x0 = W / 2 + 0.28;
    for (const x of [x0 + 0.03, (x0 + GLASS_X) / 2, GLASS_X - 0.03]) kit.add("box", s * x, 2.0, -0.12, 0.06, 3.1, 0.09, frame);
    for (const y of [0.51, 2.86, 3.49]) kit.add("box", (s * (x0 + GLASS_X)) / 2, y, -0.12, GLASS_X - x0, 0.06, 0.09, frame);
    glass.add("box", (s * (x0 + GLASS_X)) / 2, 2.0, -0.12, GLASS_X - x0 - 0.04, 3.0, 0.012, { c: "#eaf4f4", rough: 0.04 });
    kit.add("box", (s * (x0 + GLASS_X)) / 2, 3.44, -0.3, GLASS_X - x0 - 0.1, 0.04, 0.08, LAMP);
  }
  kit.span(-W / 2 - 0.28, W / 2 + 0.28, H - 0.02, H + 0.2, -f.t - 0.02, 0.16, frame);
  kit.add("box", 0, H - 0.04, -f.t / 2, W - 0.3, 0.02, 0.07, LAMP);
  kit.span(-W / 2, W / 2, 0, 0.014, -f.t, 0.1, DARK);

  // Closed (rented, not opened yet): glass double door. Open shops have it swung away.
  if (!state.open) {
    for (const s of [-1, 1]) {
      for (const x of [0.04, W / 2 - 0.05]) kit.add("box", s * x, H / 2, -0.2, 0.08, H - 0.05, 0.07, frame);
      for (const y of [0.12, H - 0.1]) kit.add("box", (s * W) / 4, y, -0.2, W / 2, y < 1 ? 0.24 : 0.14, 0.07, frame);
      glass.add("box", (s * W) / 4, H / 2, -0.2, W / 2 - 0.12, H - 0.3, 0.012, { c: "#dfecef", rough: 0.05 });
      kit.add("cyl", s * 0.18, 1.3, -0.12, 0.035, 1.5, 0.035, STEEL);
    }
  }

  // Sign board, badge, awning.
  kit.add("signEdge", 0, SIGN_Y, 0.06, 1, 1, 1, CREAM);
  kit.add("sign", 0, SIGN_Y, 0.16, 1, 1, 1, { c: look.frame, rough: 0.24, glow: 0.12 });
  kit.add("cyl", BADGE.x, BADGE.y, 0.24, (BADGE.r + 0.1) * 2, 0.22, (BADGE.r + 0.1) * 2, CREAM, Math.PI / 2);
  kit.add("cyl", BADGE.x, BADGE.y, 0.33, BADGE.r * 2, 0.2, BADGE.r * 2, { c: look.frame, rough: 0.25, glow: 0.2 }, Math.PI / 2);
  kit.add("torus", BADGE.x, BADGE.y, BADGE.z, (BADGE.r - 0.02) * 2, (BADGE.r - 0.02) * 2, 2, GOLD);
  kit.add("awning", 0, H + 0.12, 0.14, 1, 1, 1, { c: look.frame, m: "fabric", rough: 0.9, glow: 0.07 });
  kit.add("awningLight", 0, H + 0.12, 0.14, 1, 1, 1, { c: "#f7efdf", m: "fabric", rough: 0.9, glow: 0.08 });
  kit.add("cyl", 0, H + 0.12, 0.17, 0.09, AWNING.w + 0.1, 0.09, GOLD, 0, 0, Math.PI / 2);

  // ── room shell ──
  const wall: Surf = { c: n % 3 === 0 ? look.clad : "#f4eee3", m: "plaster", rough: 0.9, glow: 0.12 };
  kit.span(xl - 0.09, xl, 0, h, zb, zf, wall);
  kit.span(xr, xr + 0.09, 0, h, zb, zf, wall);
  kit.span(xl, xr, 0, h, zb - 0.1, zb, { c: look.clad, m: "plaster", rough: 0.9, glow: 0.12 });
  kit.span(xl, xr, h, h + 0.1, zb, zf, { c: "#fbf7ef", m: "plaster", rough: 0.95, glow: 0.3 });
  boards.floor(xl, xr, zb, 0, 0.002, [2.4, 2.4], FLOORS[n % FLOORS.length]);
  for (const x of [xl + 0.012, xr - 0.012]) kit.add("box", x, 0.07, cz, 0.024, 0.14, d, DARK);
  // Ceiling lights: two rows of panels, a coloured cove at the back.
  for (let z = zf - 1.6; z > zb + 1.2; z -= 2.6) for (const x of [-2.6, 0, 2.6]) kit.add("box", x, h - 0.012, z, 1.3, 0.02, 0.5, LAMP);
  kit.add("box", 0, h - 0.1, zb + 0.35, w - 0.6, 0.05, 0.08, { c: "#ffdca6", glow: 1.8 });

  // ── wall shelving on both sides ──
  const run = shelvingRun(f);
  const len = run.z0 - run.z1;
  const mid = (run.z0 + run.z1) / 2;
  for (const s of [-1, 1]) {
    const wx = s < 0 ? xl : xr;
    const at = (o: number) => wx - s * o;
    kit.add("box", at(0.03), 1.5, mid, 0.05, 2.8, len, PEG);
    kit.add("box", at(0.24), 0.09, mid, 0.44, 0.18, len, DARK);
    for (let i = 0; i <= 5; i++) kit.add("box", at(0.24), 1.45, run.z0 - (i * len) / 5, 0.42, 2.7, 0.045, wood);
    for (const y of [0.55, 1.15, 1.75, 2.35]) {
      kit.add("box", at(0.25), y, mid, 0.42, 0.035, len, wood);
      kit.add("box", at(0.465), y, mid, 0.014, 0.05, len, trim);
    }
    kit.add("box", at(0.27), 2.98, mid, 0.54, 0.34, len + 0.08, frame);
    kit.add("box", at(0.5), 2.79, mid, 0.05, 0.02, len, LAMP);
  }

  // ── gondolas (same shelves as productSlots) ──
  for (const g of gondolaCenters(f)) {
    const L = GONDOLA_LEN;
    kit.add("box", g.x, 0.1, g.z, GONDOLA.half * 2, 0.2, L, DARK);
    kit.add("box", g.x, 1.15, g.z, 0.06, 2.0, L - 0.05, PEG);
    for (const b of [-1.5, -0.5, 0.5, 1.5]) kit.add("box", g.x, 1.15, g.z + (b * L) / 3, 0.09, 2.04, 0.05, DARK);
    for (const y of GONDOLA.boards) {
      kit.add("box", g.x, y - 0.018, g.z, GONDOLA.half * 2 - 0.02, 0.03, L - 0.04, WHITE);
      for (const s of [-1, 1]) {
        kit.add("box", g.x + s * GONDOLA.half, y - 0.02, g.z, 0.014, 0.06, L - 0.04, trim);
        for (const b of [-1.5, -0.5, 0.5, 1.5]) kit.add("box", g.x + s * 0.24, y - 0.055, g.z + (b * (L - 0.12)) / 3, 0.44, 0.05, 0.02, DARK); // brackets
      }
    }
    for (const s of [-1, 1]) kit.add("box", g.x, 1.12, g.z + s * (L / 2 - 0.02), GONDOLA.half * 2, 2.1, 0.05, wood);
    kit.add("box", g.x, 2.26, g.z, 0.34, 0.2, L, frame);
  }

  // ── counter along the side wall ──
  const c = counterLayout(f);
  kit.add("box", c.ccx, 0.5, c.ccz, c.hx * 2 - 0.06, 1.0, c.hz * 2, wood);
  for (let i = 0; i < 9; i++) kit.add("box", c.ccx - c.cs * (c.hx - 0.015), 0.34, c.ccz - c.hz + 0.16 + i * ((c.hz * 2 - 0.32) / 8), 0.035, 0.46, 0.09, wood); // slatted front
  kit.add("box", c.ccx, 1.03, c.ccz, c.hx * 2 + 0.06, 0.06, c.hz * 2 + 0.08, { c: "#efe7da", m: "terrazzo", rough: 0.25, edge: 0.02 });
  kit.add("box", c.ccx - c.cs * (c.hx - 0.02), 0.62, c.ccz, 0.02, 0.16, c.hz * 2 - 0.1, { c: "#ffdca6", glow: 1.1 });
  // Till: screen on a stand, card reader, a pot plant.
  kit.add("box", c.ccx, 1.34, c.ccz + 0.45, 0.03, 0.3, 0.44, DARK, 0, 0, c.cs * 0.16);
  kit.add("box", c.ccx - c.cs * 0.018, 1.34, c.ccz + 0.45, 0.012, 0.27, 0.41, { c: "#dfeef0", glow: 0.55 }, 0, 0, c.cs * 0.16);
  kit.add("cyl", c.ccx, 1.13, c.ccz + 0.45, 0.05, 0.16, 0.05, STEEL);
  kit.add("cyl", c.ccx, 1.07, c.ccz + 0.45, 0.24, 0.02, 0.24, STEEL);
  kit.add("box", c.ccx - c.cs * 0.16, 1.09, c.ccz + 0.02, 0.17, 0.035, 0.09, DARK, 0, 0, c.cs * 0.25);
  // Pendant lamps over the counter.
  for (const o of [-0.7, 0, 0.7]) {
    kit.add("cyl", c.ccx, (h + 2.62) / 2, c.ccz + o, 0.014, h - 2.62, 0.014, DARK);
    kit.add("cone", c.ccx, 2.52, c.ccz + o, 0.36, 0.24, 0.36, { c: look.frame, m: "metal", rough: 0.4, metal: 0.3 });
    kit.add("sph", c.ccx, 2.42, c.ccz + o, 0.15, 0.15, 0.15, { c: "#ffe6bd", glow: 2.2 });
  }

  // ── brand wall at the back (its lettering is one of the pictures in lettering.ts) ──
  const { pw, y0, y1 } = brandPanel(w);
  kit.add("box", 0, (y0 + y1) / 2, zb + 0.05, pw + 0.16, y1 - y0 + 0.16, 0.05, { c: "#ffdca6", glow: 1.0 });
  kit.add("box", 0, (y0 + y1) / 2, zb + 0.08, pw, y1 - y0, 0.06, frame);
  kit.add("box", 0, 0.26, zb + 0.52, pw, 0.52, 0.92, WHITE);
  kit.add("box", 0, 0.54, zb + 0.52, pw + 0.04, 0.04, 0.96, wood);

  // ── things in the windows and by the door: baskets, crates and plants, no make-believe products ──
  const { leaf } = out;
  const plant = (x: number, y: number, z: number, s: number) => {
    const pot = CLOTH[Math.floor(r() * CLOTH.length)]!;
    kit.add("taper", x, y + s * 0.2, z, s * 0.44, s * 0.4, s * 0.44, { c: pot, m: "stone", rough: 0.7 }, Math.PI);
    kit.add("cyl", x, y + s * 0.37, z, s * 0.4, 0.02, s * 0.4, { c: "#5a4532", m: "soil", rough: 1 });
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      leaf.add(n % 2 ? "ficus" : "ivy", ...local(x, y + s * 0.36, z), s * (0.6 + r() * 0.3), dir(Math.cos(a) * 0.7, 1, Math.sin(a) * 0.7), dir(Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5), r() * 6.28, "#ffffff", 0.95);
    }
  };
  const local = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(kit.frame).toArray() as [number, number, number];
  const dir = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).transformDirection(kit.frame).toArray() as [number, number, number];
  const toy = (x: number, y: number, z: number, s: number) => {
    const cloth: Surf = { c: CLOTH[Math.floor(r() * CLOTH.length)]!, m: "fabric", rough: 0.92, edge: 0.03 };
    const kind = r();
    if (kind < 0.3) plant(x, y, z, s * 1.2);
    else if (kind < 0.55) {
      // Woven basket with a rolled rim.
      kit.add("ring", x, y, z, s, s * 0.62, s, cloth);
      kit.add("cyl", x, y + s * 0.3, z, s * 0.86, 0.02, s * 0.86, cloth);
    } else if (kind < 0.8) {
      // Slatted wooden crate.
      const a = r() * 0.5;
      const f = kit.frame;
      kit.frame = f.clone().multiply(new THREE.Matrix4().makeRotationY(a).setPosition(x, y, z));
      for (const q of [0.12, 0.42, 0.72]) for (const o of [-1, 1]) {
        kit.add("box", 0, s * q, o * s * 0.36, s, s * 0.22, 0.018, wood);
        kit.add("box", o * s * 0.49, s * q, 0, 0.018, s * 0.22, s * 0.72, wood);
      }
      kit.add("box", 0, 0.012, 0, s, 0.02, s * 0.72, wood);
      kit.frame = f;
    } else {
      // Folded blankets.
      for (let i = 0; i < 3; i++) kit.add("box", x + (r() - 0.5) * 0.02, y + 0.05 + i * 0.1, z, s * 1.05, 0.1, s * 0.8, { ...cloth, c: CLOTH[(n + i) % CLOTH.length]!, edge: 0.04 });
    }
  };
  if (!state.rented) {
    for (const p of windowPlinths(f)) {
      kit.span(p.x0, p.x1, 0, p.h, p.z0, p.z1, WHITE);
      kit.span(p.x0 - 0.02, p.x1 + 0.02, p.h, p.h + 0.03, p.z0 - 0.02, p.z1 + 0.02, wood);
      for (let i = 0; i < 3; i++) toy(p.x0 + ((i + 0.6 + r() * 0.2) * (p.x1 - p.x0)) / 3.2, p.h + 0.03, (p.z0 + p.z1) / 2 + (r() - 0.5) * 0.3, 0.34 + r() * 0.3);
    }
  } else
    for (const p of windowPlinths(f)) {
      kit.span(p.x0, p.x1, 0, p.h, p.z0, p.z1, WHITE);
      kit.span(p.x0 - 0.02, p.x1 + 0.02, p.h, p.h + 0.03, p.z0 - 0.02, p.z1 + 0.02, trim);
    }
  const pod = podiumLayout(f);
  if (pod.show) for (const p of pod.items) {
    kit.post(p.x, 0, p.z, p.r, p.h, WHITE);
    kit.post(p.x, p.h, p.z, p.r + 0.02, 0.03, trim);
  }
  kit.span(-W / 2 + 0.35, W / 2 - 0.35, 0.002, 0.016, zf - 2.0, zf - 0.25, { c: look.frame, m: "fabric", rough: 1 });

  // ── soft dark edges: room corners, under shelves, counter and plinths ──
  const { edge } = out;
  const y = 0.006;
  edge.edge([xl, y, zb], [xl, y, zf], [1.1, 0, 0], 0.75).edge([xr, y, zb], [xr, y, zf], [-1.1, 0, 0], 0.75).edge([xl, y, zb], [xr, y, zb], [0, 0, 1.5], 0.75);
  edge.edge([xl, h - 0.005, zb], [xl, h - 0.005, zf], [1.2, 0, 0], 0.4).edge([xr, h - 0.005, zb], [xr, h - 0.005, zf], [-1.2, 0, 0], 0.4).edge([xl, h - 0.005, zb], [xr, h - 0.005, zb], [0, 0, 1.2], 0.4);
  edge.edge([xl, h, zb + 0.006], [xr, h, zb + 0.006], [0, -1.1, 0], 0.4).edge([xl + 0.006, h, zb], [xl + 0.006, h, zf], [0, -1.0, 0], 0.4).edge([xr - 0.006, h, zb], [xr - 0.006, h, zf], [0, -1.0, 0], 0.4);
  for (const g of gondolaCenters(f)) for (const s of [-1, 1]) {
    edge.edge([g.x + s * GONDOLA.half, y, g.z - GONDOLA_LEN / 2], [g.x + s * GONDOLA.half, y, g.z + GONDOLA_LEN / 2], [s * 0.45, 0, 0], 0.7);
    edge.edge([g.x - GONDOLA.half, y, g.z + (s * GONDOLA_LEN) / 2], [g.x + GONDOLA.half, y, g.z + (s * GONDOLA_LEN) / 2], [0, 0, s * 0.45], 0.7);
  }
}
