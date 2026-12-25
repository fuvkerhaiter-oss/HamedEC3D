/**
 * The entrance hall as building-kit pieces (layout: ../env/hall), in the same stone, brass and green marble as the mall:
 * arched daylight windows between pilasters, a glass barrel vault on both sides of a round glass dome on eight columns,
 * lit wall niches for the house's own products and the gate to the avenues under a great fan window. Everything static.
 */
import * as THREE from "three";
import { CHECKOUT_DESK, COLUMNS, ENTRANCE, HALL, HOUSE_SHELVES, NICHE, POTS, ROTUNDA, STAGE, WALL_PLAN, bayX } from "../env/hall";
import { MALL, MALL_FLOOR_Y } from "../env/mall";
import type { ShelfFace } from "../env/types";
import { BRONZE, CEILING, COVE, GOLD, GREEN, LAMP, OAK, PANE, PLASTER, RIB, STONE, WHITE, pilaster, pottedTree, shade, tint, vault, wallFeature, type ZoneParts } from "../mall/building";
import type { Kit, Surf } from "../mall/kit";
import { rng } from "../mall/textures";

const H = HALL.ceiling;
const ST = HALL.storey;
const { x0: X0, x1: X1, z0: Z0, z1: Z1, zc: ZC } = HALL;
/** Where the barrel vaults stop, either side of the round room. */
export const VAULT = { half: MALL.vault.halfWidth, rise: MALL.vault.rise, west: ROTUNDA.x - 7.5, east: ROTUNDA.x + 7.5 } as const;

const LETTER: Surf = { c: "#f2c869", m: "metal", rough: 0.22, metal: 1, glow: 0.2 };
/** Flat ceilings catch no light from below in the renderer: lifted a little so they read as white plaster. */
const SOFFIT: Surf = { ...CEILING, c: "#fbf7ee", glow: 0.42 };
const BACKLIGHT: Surf = { c: "#ffe7c2", m: "plaster", rough: 0.8, glow: 0.62 };

// ───────────────────────────── curved pieces ─────────────────────────────

/** Ring of short blocks lying flat (beams, steps, light lines). */
function hoop(kit: Kit, x: number, y: number, z: number, r: number, n: number, h: number, d: number, surf: Surf) {
  const w = ((Math.PI * 2 * (r + d / 2)) / n) * 1.01;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI * 2;
    kit.add("box", x + Math.cos(a) * r, y, z + Math.sin(a) * r, w, h, d, surf, 0, -a - Math.PI / 2);
  }
}

/** Half ring standing on a wall (arches). `out` = direction the wall faces, along x or z. */
function arch(kit: Kit, at: readonly [number, number, number], out: readonly [number, number], r: number, n: number, thick: number, depth: number, surf: Surf) {
  const [nx, nz] = out;
  const w = ((Math.PI * (r + thick / 2)) / n) * 1.03;
  const yaw = Math.atan2(nx, nz);
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * Math.PI;
    const s = Math.cos(a) * r;
    kit.add("box", at[0] + nz * s + (nx * depth) / 2, at[1] + Math.sin(a) * r, at[2] - nx * s + (nz * depth) / 2, w, thick, depth, surf, 0, yaw, a - Math.PI / 2);
  }
}

/** Sky picture in the shape of an arched opening. */
function arched(p: ZoneParts, at: readonly [number, number, number], yaw: number, w: number, h: number, u = 0) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(w / 2, h);
  s.absarc(0, h, w / 2, 0, Math.PI, false);
  s.lineTo(-w / 2, 0);
  const g = new THREE.ShapeGeometry(s, 14);
  const pos = g.getAttribute("position");
  const uv = g.getAttribute("uv");
  for (let i = 0; i < pos.count; i++) uv.setXY(i, u + pos.getX(i) / 26, 0.16 + pos.getY(i) / 15);
  p.sky.push(g.rotateY(yaw).translate(...at));
}

/** Tall window with daylight behind it; `x` = its middle, on the south (+z facing) or north wall. */
function daylight(p: ZoneParts, x: number, y: number, d: 1 | -1, w: number, h: number, bars: number) {
  const { kit } = p;
  const wall = d > 0 ? Z0 : Z1;
  const yaw = d > 0 ? 0 : Math.PI;
  const f = kit.frame;
  arched(p, [x, y, wall + d * 0.05], yaw, w, h, x / 26);
  kit.frame = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, wall);
  for (const s of [-1, 1]) kit.add("box", s * (w / 2 + 0.1), h / 2, 0.09, 0.22, h, 0.2, STONE);
  arch(kit, [0, h, 0], [0, 1], w / 2 + 0.1, 14, 0.22, 0.2, STONE);
  kit.add("box", 0, h + w / 2 + 0.16, 0.13, 0.26, 0.42, 0.28, STONE); // keystone
  kit.add("box", 0, -0.06, 0.16, w + 0.62, 0.14, 0.34, STONE);
  kit.add("box", 0, 0.02, 0.17, w + 0.5, 0.03, 0.32, GOLD);
  // White glazing bars.
  for (const k of [-1, 1]) kit.add("box", (k * w) / 6, h / 2, 0.08, 0.05, h, 0.05, RIB);
  for (let i = 1; i <= bars; i++) kit.add("box", 0, (h * i) / bars, 0.08, w, 0.05, 0.05, RIB);
  for (const a of [0.25, 0.5, 0.75]) {
    const t = a * Math.PI;
    kit.add("box", (Math.cos(t) * w) / 4, h + (Math.sin(t) * w) / 4, 0.08, w / 2, 0.045, 0.05, RIB, 0, 0, t);
  }
  kit.frame = f;
}

// ───────────────────────────── walls ─────────────────────────────

/** What stands in or on the lower part of each wall bay. */
const BAYS: Record<"S" | "N", ("window" | "leaves" | "niche" | "till" | "panel" | "plan" | "none")[]> = {
  S: ["leaves", "till", "panel", "niche", "niche", "window", "window", "plan", "plan"],
  N: ["leaves", "leaves", "panel", "niche", "niche", "none", "window", "none", "none"],
};

function longWall(p: ZoneParts, side: "S" | "N", r: () => number) {
  const { kit } = p;
  const wall = side === "S" ? Z0 : Z1;
  const d = side === "S" ? 1 : -1;
  const yaw = side === "S" ? 0 : Math.PI;
  const at = (o: number) => wall + d * o;
  kit.span(X0, X1, 0, H, wall, at(-HALL.wallT), PLASTER);
  // Ledge between the storeys with a light line under it, and the cornice.
  kit.span(X0, X1, ST, ST + 0.26, wall, at(0.52), STONE);
  kit.span(X0, X1, ST + 0.08, ST + 0.16, at(0.52), at(0.55), GOLD);
  kit.span(X0, X1, ST - 0.03, ST, at(0.3), at(0.4), LAMP);
  kit.span(X0, X1, H - 0.45, H - 0.3, wall, at(0.22), GOLD);
  kit.span(X0, X1, H - 0.3, H, wall, at(0.32), STONE);
  for (let i = 0; i <= HALL.bays; i++) {
    const x = X0 + i * HALL.bay;
    if (i && i < HALL.bays) {
      // The mall's plan runs across two bays.
      if (BAYS[side][i] !== "plan" || BAYS[side][i - 1] !== "plan") pilaster(p, x, wall, 0, d, 0.8, 0.3);
      pilasterAbove(kit, x, wall, d);
    }
    if (i === HALL.bays) break;
    const c = bayX(i);
    const what = BAYS[side][i]!;
    // Skirting, left out where something stands against the wall.
    if (what !== "niche") {
      kit.span(c - HALL.bay / 2, c + HALL.bay / 2, 0, 0.5, wall, at(0.06), GREEN);
      kit.span(c - HALL.bay / 2, c + HALL.bay / 2, 0.5, 0.56, wall, at(0.08), GOLD);
    }
    daylight(p, c, ST + 0.72, d, 2.0, 1.15, 2);
    if (what === "window") daylight(p, c, 0.98, d, 2.3, 2.95, 3);
    if (what === "panel") panel(p, c, wall, d);
    if (what === "leaves") wallFeature(p, "leaves", c, 3.0, wall, yaw, 2.6, 4.2);
    // Ivy spilling over the ledge.
    for (let k = 0; k < 26; k++) {
      const u = -1.75 + (k % 13) * 0.29;
      const low = k >= 13;
      p.leaf.add(low ? "ivy" : k % 4 === 0 ? "flower" : "ficus", c + u, ST + (low ? 0.24 - (k % 3) * 0.17 : 0.36), at(low ? 0.5 : 0.3), 0.36 + r() * 0.2, [(r() - 0.5) * 0.6, low ? -0.6 : 1, d * (low ? 0.7 : 0.3)], [0, 0.6, d], (r() - 0.5) * 1.6, tint(r), 0.8 + r() * 0.24);
    }
  }
  p.edge.edge([X0, H - 0.46, at(0.012)], [X1, H - 0.46, at(0.012)], [0, -1.2, 0], 0.45);
  p.edge.edge([X0, ST - 0.03, at(0.012)], [X1, ST - 0.03, at(0.012)], [0, -0.8, 0], 0.4);
  p.edge.edge([X0, 0.011, wall], [X1, 0.011, wall], [0, 0, d * 0.8], 0.55);
  p.edge.edge([X0, H - 0.004, at(0.32)], [X1, H - 0.004, at(0.32)], [0, 0, d * 1.2], 0.35);
}

/** Fluted green wall in a brass frame, lit from above and below: the background of the stage and of the mirror. */
function panel(p: ZoneParts, x: number, wall: number, d: 1 | -1) {
  const { kit } = p;
  const at = (o: number) => wall + d * o;
  const half = 1.7;
  const [y0, y1] = [0.56, ST - 0.12];
  kit.span(x - half, x + half, y0, y1, wall, at(0.05), { c: "#0f3d2c", m: "plaster", rough: 0.5 });
  const n = 28;
  for (let i = 0; i < n; i++) {
    const c = x - half + ((i + 0.5) * half * 2) / n;
    kit.add("cyl", c, (y0 + y1) / 2, at(0.045), (half * 2.02) / n, y1 - y0, 0.09, { c: i % 2 ? "#1b5c43" : "#164f39", m: "fabric", rough: 0.6 });
  }
  for (const s of [-1, 1]) kit.span(x + s * half, x + s * (half + 0.07), y0, y1, wall, at(0.13), GOLD);
  kit.span(x - half - 0.07, x + half + 0.07, y1, y1 + 0.07, wall, at(0.13), GOLD);
  kit.span(x - half + 0.1, x + half - 0.1, y1 - 0.05, y1 - 0.02, at(0.12), at(0.18), LAMP);
  kit.span(x - half + 0.1, x + half - 0.1, y0 + 0.01, y0 + 0.035, at(0.1), at(0.16), LAMP);
  p.glow.wall(x, 3.4, at(0.13), 3.3, 4.6, d > 0 ? 0 : Math.PI, undefined, "#ffdf9e", 0.22);
  p.glow.floor(x - 2.6, x + 2.6, at(0) - (d > 0 ? 0 : 3.6), at(0) + (d > 0 ? 3.6 : 0), 0.014, null, "#ffdca0", 0.16);
}

/** Upper half of a wall column, from the ledge to the cornice. */
function pilasterAbove(kit: Kit, x: number, wall: number, d: 1 | -1) {
  const y0 = ST + 0.26;
  const y1 = H - 0.45;
  kit.span(x - 0.34, x + 0.34, y0, y1, wall, wall + d * 0.2, STONE);
  kit.span(x - 0.4, x + 0.4, y0, y0 + 0.2, wall, wall + d * 0.26, STONE);
  kit.span(x - 0.4, x + 0.4, y1 - 0.34, y1 - 0.26, wall, wall + d * 0.26, GOLD);
  kit.span(x - 0.44, x + 0.44, y1 - 0.26, y1, wall, wall + d * 0.3, STONE);
}

/** Arched wall niche: glowing back, oak boards with a brass lip and a light line under each, green arch for the name. */
function niche(p: ZoneParts, f: ShelfFace) {
  const { kit, props } = p;
  const d = f.normal[2] > 0 ? 1 : -1;
  const wall = d > 0 ? Z0 : Z1;
  const x = (f.bays[0]![0] + f.bays.at(-1)![1]) / 2;
  const half = NICHE.width / 2;
  const at = (o: number) => wall + d * o;
  const D = NICHE.depth;
  const head = NICHE.head;
  kit.span(x - half, x + half, 0.3, head, wall, at(0.07), BACKLIGHT);
  kit.add("cyl", x, head, at(0.03), NICHE.width, 0.06, NICHE.width, GREEN, Math.PI / 2);
  // Oak sides, base and arch; a brass line along the whole front edge.
  for (const s of [-1, 1]) {
    props.span(x + s * half, x + s * (half + 0.2), 0, head, wall, at(D + 0.03), OAK);
    kit.span(x + s * (half + 0.07), x + s * (half + 0.13), 0.3, head, at(D + 0.03), at(D + 0.045), LETTER);
    kit.span(x + s * (half + 0.2), x + s * (half + 0.27), 0, head, wall, at(0.24), STONE);
  }
  arch(props, [x, head, wall], [0, d], half + 0.1, 22, 0.2, D + 0.03, OAK);
  arch(kit, [x, head, at(D + 0.03)], [0, d], half + 0.1, 22, 0.06, 0.015, LETTER);
  props.span(x - half, x + half, 0, 0.3, wall, at(D), GREEN);
  kit.span(x - half, x + half, 0.3, 0.33, wall, at(D + 0.01), GOLD);
  for (const y of f.boards) {
    const top = y - MALL_FLOOR_Y;
    props.span(x - half, x + half, top - 0.035, top, wall, at(D), OAK);
    kit.span(x - half, x + half, top - 0.038, top + 0.004, at(D), at(D + 0.012), GOLD);
    kit.span(x - half + 0.04, x + half - 0.04, top - 0.042, top - 0.036, at(D - 0.06), at(D - 0.1), LAMP);
  }
  // Closes the top board off; the name stands in the arch above it.
  props.span(x - half, x + half, head - 0.06, head, wall, at(D), OAK);
  kit.span(x - half, x + half, head - 0.063, head + 0.004, at(D), at(D + 0.012), GOLD);
  kit.span(x - half + 0.04, x + half - 0.04, head - 0.068, head - 0.06, at(D - 0.06), at(D - 0.1), LAMP);
  kit.span(x - 1.2, x + 1.2, head + 0.02, head + 0.035, at(D - 0.12), at(D - 0.2), LAMP);
  p.glow.floor(x - 2.1, x + 2.1, at(D) - 1.5, at(D) + 1.5, 0.014, null, "#ffd9a0", 0.12);
  p.edge.edge([x - half - 0.2, 0.011, at(D)], [x + half + 0.2, 0.011, at(D)], [0, 0, d * 0.5], 0.8);
}

// ───────────────────────────── the round room ─────────────────────────────

function rotunda(p: ZoneParts) {
  const { kit, props } = p;
  const { x, z, opening, drum, rise, ring, columnR } = ROTUNDA;
  // Columns: green foot, fluted stone, brass collar, spreading head.
  for (const c of COLUMNS) {
    props.post(c.x, 0, c.z, 0.6, 0.12, GREEN);
    props.post(c.x, 0.12, c.z, 0.54, 0.3, GREEN);
    props.post(c.x, 0.42, c.z, 0.56, 0.06, GOLD);
    props.post(c.x, 0.48, c.z, columnR, 7.42, STONE);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      kit.add("cyl", c.x + Math.cos(a) * columnR * 0.97, 4.1, c.z + Math.sin(a) * columnR * 0.97, 0.12, 6.7, 0.12, { ...STONE, c: "#eee3d0" });
    }
    props.post(c.x, 7.56, c.z, 0.5, 0.08, GOLD);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      kit.add("sph", c.x + Math.cos(a) * 0.45, 7.98, c.z + Math.sin(a) * 0.45, 0.17, 0.62, 0.17, GOLD, Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3);
    }
    props.post(c.x, 7.64, c.z, 0.44, 0.66, STONE);
    props.post(c.x, 8.3, c.z, 0.66, 0.1, GOLD);
    props.post(c.x, 8.4, c.z, 0.7, 0.16, STONE);
    shade(p, c.x, c.z, 1.05, 1.05, 0.75);
  }
  // Round beam on the columns.
  hoop(props, x, 8.98, z, ring, 48, 0.86, 1.0, STONE);
  hoop(kit, x, 8.62, z, ring - 0.5, 48, 0.09, 0.05, GOLD);
  hoop(kit, x, 9.34, z, ring - 0.5, 48, 0.05, 0.05, GOLD);
  hoop(kit, x, 8.62, z, ring + 0.5, 48, 0.09, 0.05, GOLD);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    kit.add("sph", x + Math.cos(a) * (ring - 0.51), 8.98, z + Math.sin(a) * (ring - 0.51), 0.19, 0.19, 0.19, { c: "#fff0c8", glow: 1.9 });
  }
  // Low drum with a light line, and the ribs of the glass dome.
  hoop(kit, x, H + drum / 2, z, opening + 0.16, 48, drum, 0.3, PLASTER);
  hoop(kit, x, H + 0.06, z, opening - 0.04, 48, 0.14, 0.12, GOLD);
  hoop(kit, x, H + 0.22, z, opening + 0.02, 48, 0.07, 0.06, COVE);
  hoop(kit, x, H + drum, z, opening - 0.02, 48, 0.16, 0.16, GOLD);
  const point = (t: number, a: number, k = 0.985): THREE.Vector3 => new THREE.Vector3(x + Math.cos(a) * Math.cos(t) * opening * k, H + drum + Math.sin(t) * rise * k, z + Math.sin(a) * Math.cos(t) * opening * k);
  const N = 8;
  const top = 1.38;
  const up = new THREE.Vector3(0, 1, 0);
  const e = new THREE.Euler();
  const q = new THREE.Quaternion();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    for (let k = 0; k < N; k++) {
      const [u, v] = [point((k / N) * top, a), point(((k + 1) / N) * top, a)];
      const m = u.clone().add(v).multiplyScalar(0.5);
      const len = v.distanceTo(u);
      e.setFromQuaternion(q.setFromUnitVectors(up, v.sub(u).normalize()), "YXZ");
      p.props.add("box", m.x, m.y, m.z, 0.13, len + 0.03, 0.13, RIB, e.x, e.y, e.z);
    }
  }
  for (const t of [0.36, 0.72, 1.06]) hoop(p.props, x, H + drum + Math.sin(t) * rise * 0.985, z, Math.cos(t) * opening * 0.985, 32, 0.08, 0.08, RIB);
  hoop(p.props, x, H + drum + Math.sin(top) * rise * 0.985, z, Math.cos(top) * opening, 24, 0.22, 0.22, GOLD);
  // Sky over the dome.
  const pts = Array.from({ length: 17 }, (_, i) => new THREE.Vector2(Math.cos((i / 16) * (Math.PI / 2)) * opening, Math.sin((i / 16) * (Math.PI / 2)) * rise));
  const g = new THREE.LatheGeometry(pts, 56);
  const pos = g.getAttribute("position");
  const uv = g.getAttribute("uv");
  for (let i = 0; i < pos.count; i++) uv.setXY(i, 0.2 + pos.getX(i) / 22, 0.5 + pos.getZ(i) / 17);
  p.sky.push(g.translate(x, H + drum, z));
}

/** Round stage: two marble steps and a turntable, lamps set in the lower one. */
function stage(p: ZoneParts) {
  const { props, kit } = p;
  const { x, z, r, top } = STAGE;
  props.post(x, 0, z, r, 0.3, GREEN);
  hoop(kit, x, 0.045, z, r + 0.02, 72, 0.05, 0.04, { c: "#ffd98a", glow: 2.2 });
  props.post(x, 0.3, z, r + 0.03, 0.045, GOLD);
  props.post(x, 0.345, z, r - 0.36, 0.2, WHITE);
  props.post(x, 0.545, z, r - 0.34, 0.03, GOLD);
  props.post(x, 0.575, z, r - 0.44, top - 0.575 - 0.03, { c: "#173f31", m: "stone", rough: 0.12 });
  props.post(x, top - 0.03, z, r - 0.42, 0.022, GOLD);
  props.post(x, top - 0.008, z, r - 0.56, 0.008, { c: "#1d4c3b", m: "stone", rough: 0.1 });
  hoop(kit, x, top + 0.002, z, r - 0.95, 48, 0.004, 0.05, GOLD);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    kit.add("sph", x + Math.cos(a) * (r - 0.17), 0.36, z + Math.sin(a) * (r - 0.17), 0.13, 0.1, 0.13, { c: "#fff0c8", glow: 2.4 });
  }
  shade(p, x, z, r * 1.32, r * 1.32, 0.7);
  p.glow.floor(x - r * 1.75, x + r * 1.75, z - r * 1.75, z + r * 1.75, 0.018, null, "#ffcf6a", 0.13);
}

// ───────────────────────────── ends ─────────────────────────────

/** Glass front with the doors to the street, daylight behind. */
function facade(p: ZoneParts) {
  const { kit, glass, props } = p;
  const { z0: d0, z1: d1 } = ENTRANCE;
  const dh = 3.5;
  const at = [Z0, Z0 + 2.45, Z0 + 4.9, d0, d1, Z1 - 4.9, Z1 - 2.45, Z1];
  // Sky and a hedge outside.
  const sky = new THREE.PlaneGeometry(Z1 - Z0 + 8, 11).rotateY(Math.PI / 2).translate(X0 - 2.4, 5.2, ZC);
  p.sky.push(sky);
  p.floor.floor(X0 - 2.5, X0, Z0, Z1, 0, [18, 18], "#ffffff", 0.9, [6.05, Z1 - 1]);
  const r = rng(19);
  for (let i = 0; i < 230; i++) {
    const z = Z0 + r() * (Z1 - Z0);
    if (z > d0 - 0.3 && z < d1 + 0.3) continue;
    p.leaf.add(i % 7 === 0 ? "flower" : "ficus", X0 - 1.25 - r() * 0.7, 0.25 + r() * 0.95, z, 0.5 + r() * 0.3, [0.5, 1, (r() - 0.5) * 0.6], [0.7, 0.6, 0], r() * 6.28, tint(r), 0.75 + r() * 0.25);
  }
  for (const z of at) {
    const door = z === d0 || z === d1;
    kit.span(X0 - 0.12, X0 + (door ? 0.14 : 0.06), 0, H, z - (door ? 0.13 : 0.06), z + (door ? 0.13 : 0.06), door ? GOLD : BRONZE);
  }
  for (const y of [ST, 7.8]) kit.span(X0 - 0.1, X0 + 0.06, y - 0.06, y + 0.06, Z0, Z1, BRONZE);
  kit.span(X0 - 0.14, X0 + 0.16, dh, dh + 0.2, d0, d1, GOLD);
  for (const [a, b] of [[Z0, d0], [d1, Z1]] as const) {
    kit.span(X0 - 0.14, X0 + 0.12, 0, 0.5, a, b, GREEN);
    kit.span(X0 - 0.16, X0 + 0.14, 0.5, 0.56, a, b, GOLD);
  }
  // Two glazed double doors with long brass handles and a doormat.
  for (let i = 0; i < 4; i++) {
    const w = (d1 - d0) / 4;
    const a = d0 + i * w;
    for (const s of [a + 0.04, a + w - 0.04]) kit.span(X0 - 0.03, X0 + 0.05, 0, dh, s - 0.04, s + 0.04, BRONZE);
    kit.span(X0 - 0.03, X0 + 0.05, 0, 0.24, a, a + w, BRONZE);
    kit.span(X0 - 0.03, X0 + 0.05, dh - 0.1, dh, a, a + w, BRONZE);
    const hz = i % 2 ? a + 0.17 : a + w - 0.17;
    props.add("cyl", X0 + 0.13, 1.25, hz, 0.045, 1.2, 0.045, GOLD);
    for (const y of [0.75, 1.75]) props.add("box", X0 + 0.08, y, hz, 0.1, 0.035, 0.035, GOLD);
  }
  glass.add("box", X0, H / 2, ZC, 0.02, H, Z1 - Z0, PANE);
  kit.span(X0 - 0.2, X0 + 0.3, H - 0.4, H, Z0, Z1, STONE);
  kit.span(X0 + 0.35, X0 + 1.75, 0.001, 0.014, d0 + 0.4, d1 - 0.4, { c: "#1b4636", m: "fabric", rough: 1 });
  for (const s of [-1, 1]) pottedTree(p, rng(30 + s), X0 + 0.95, ZC + s * 4.3, 3.6);
}

/** The wall with the mall gate: stone portal, green band for "THE MALL", fan window above, planted walls beside it. */
function gateWall(p: ZoneParts) {
  const { kit } = p;
  const g = MALL.gate;
  const zc = (g.z0 + g.z1) / 2;
  const w = (g.z1 - g.z0) / 2;
  kit.span(X1, X1 + 0.25, 0, H, Z0, g.z0, PLASTER);
  kit.span(X1, X1 + 0.25, 0, H, g.z1, Z1, PLASTER);
  kit.span(X1, X1 + 0.25, g.height, H, g.z0, g.z1, PLASTER);
  for (const s of [-1, 1]) {
    const z = zc + s * w;
    kit.span(X1 - 0.5, X1, 0, 5.95, z, z + s * 0.85, STONE);
    kit.span(X1 - 0.57, X1, 0, 0.5, z - s * 0.02, z + s * 0.92, GREEN);
    kit.span(X1 - 0.59, X1, 0.5, 0.57, z - s * 0.03, z + s * 0.94, GOLD);
    kit.span(X1 - 0.52, X1 - 0.5, 0.9, 4.4, z + s * 0.2, z + s * 0.65, { ...STONE, c: "#ece0cb", edge: 0.03 });
    kit.span(X1 - 0.57, X1, 4.55, 4.63, z - s * 0.02, z + s * 0.92, GOLD);
    // Skirting and planted wall outside the portal.
    const end = s < 0 ? Z0 : Z1;
    kit.span(X1 - 0.06, X1, 0, 0.5, z + s * 0.9, end, GREEN);
    kit.span(X1 - 0.08, X1, 0.5, 0.56, z + s * 0.9, end, GOLD);
    wallFeature(p, "leaves", X1, 3.1, z + s * 3.0, -Math.PI / 2, 3.0, 4.4);
    kit.span(X1 - 0.4, X1, ST, ST + 0.26, z + s * 0.9, end, STONE);
    kit.span(X1 - 0.43, X1 - 0.4, ST + 0.08, ST + 0.16, z + s * 0.9, end, GOLD);
    p.edge.edge([X1 - 0.012, ST - 0.01, z + s * 0.9], [X1 - 0.012, ST - 0.01, end], [0, -0.8, 0], 0.4);
  }
  // Band over the gate (the letters are real 3D ones, see Hall.tsx).
  kit.span(X1 - 0.42, X1, g.height, 5.95, g.z0, g.z1, GREEN);
  kit.span(X1 - 0.5, X1, g.height, g.height + 0.1, g.z0, g.z1, GOLD);
  kit.span(X1 - 0.38, X1 - 0.3, g.height - 0.03, g.height, g.z0 + 0.1, g.z1 - 0.1, LAMP);
  kit.span(X1 - 0.62, X1, 5.95, 6.2, g.z0 - 0.95, g.z1 + 0.95, STONE);
  kit.span(X1 - 0.65, X1 - 0.62, 6.02, 6.12, g.z0 - 0.95, g.z1 + 0.95, GOLD);
  // Fan window.
  const R = 2.75;
  const y = 6.25;
  arched(p, [X1 - 0.06, y, zc], -Math.PI / 2, R * 2, 0.02, 0.4);
  arch(kit, [X1, y, zc], [-1, 0], R + 0.14, 26, 0.3, 0.34, STONE);
  arch(kit, [X1 - 0.34, y, zc], [-1, 0], R + 0.02, 26, 0.05, 0.03, GOLD);
  arch(kit, [X1 - 0.05, y, zc], [-1, 0], R * 0.42, 14, 0.07, 0.07, RIB);
  for (let i = 1; i < 8; i++) {
    const a = (i / 8) * Math.PI;
    kit.add("box", X1 - 0.09, y + (Math.sin(a) * R) / 2, zc - (Math.cos(a) * R) / 2, 0.06, 0.06, R, RIB, a, 0, 0);
  }
  kit.span(X1 - 0.22, X1, H - 0.45, H - 0.3, Z0, Z1, GOLD);
  kit.span(X1 - 0.32, X1, H - 0.3, H, Z0, Z1, STONE);
  p.edge.edge([X1 - 0.012, H - 0.46, Z0], [X1 - 0.012, H - 0.46, Z1], [0, -1.2, 0], 0.4);
  p.edge.edge([X1, 0.011, Z0], [X1, 0.011, g.z0], [-0.8, 0, 0], 0.55);
  p.edge.edge([X1, 0.011, g.z1], [X1, 0.011, Z1], [-0.8, 0, 0], 0.55);
  for (const s of [-1, 1]) p.glow.floor(X1 - 3.2, X1 + 0.6, zc + s * 2.2 - 2.4, zc + s * 2.2 + 2.4, 0.016, null, "#ffcf6a", 0.14);
}

// ───────────────────────────── till ─────────────────────────────

function till(p: ZoneParts) {
  const { props, kit } = p;
  const b = CHECKOUT_DESK;
  const [ax, bx, az, bz] = [b.min[0], b.max[0], b.min[2], b.max[2]];
  const cx = (ax + bx) / 2;
  // Oak slats behind the desk, in an arch of brass.
  kit.span(cx - 1.55, cx + 1.55, 0.56, 3.9, Z0, Z0 + 0.06, { c: "#7a5230", m: "wood", rough: 0.6 });
  for (let i = 0; i < 26; i++) kit.span(cx - 1.53 + i * 0.12, cx - 1.46 + i * 0.12, 0.56, 3.9, Z0 + 0.06, Z0 + 0.12, OAK);
  for (const s of [-1, 1]) kit.span(cx + s * 1.55, cx + s * 1.64, 0.56, 3.98, Z0, Z0 + 0.16, GOLD);
  kit.span(cx - 1.64, cx + 1.64, 3.9, 3.98, Z0, Z0 + 0.16, GOLD);
  kit.span(cx - 1.2, cx + 1.2, 2.5, 3.3, Z0 + 0.12, Z0 + 0.2, GREEN);
  kit.span(cx - 1.24, cx + 1.24, 2.46, 2.5, Z0 + 0.12, Z0 + 0.22, GOLD);
  kit.span(cx - 1.24, cx + 1.24, 3.3, 3.34, Z0 + 0.12, Z0 + 0.22, GOLD);
  kit.span(cx - 1.2, cx + 1.2, 3.41, 3.43, Z0 + 0.12, Z0 + 0.26, LAMP);
  // Counter: green marble front in an oak frame, stone top.
  props.span(ax + 0.05, bx - 0.05, 0.1, 0.96, az, bz - 0.06, OAK);
  props.span(ax + 0.12, bx - 0.12, 0, 0.1, az + 0.05, bz - 0.12, BRONZE);
  props.span(ax + 0.22, bx - 0.22, 0.2, 0.86, bz - 0.06, bz - 0.03, GREEN);
  for (const y of [0.17, 0.87]) kit.span(ax + 0.2, bx - 0.2, y, y + 0.022, bz - 0.06, bz - 0.015, GOLD);
  props.span(ax, bx, 0.96, 1.03, az - 0.03, bz, WHITE);
  kit.span(ax + 0.05, bx - 0.05, 0.93, 0.955, bz - 0.06, bz - 0.04, LAMP);
  // Two screens, a card reader and gift bags.
  for (const s of [-1, 1]) {
    const x = cx + s * 0.95;
    props.span(x - 0.12, x + 0.12, 1.03, 1.05, az + 0.24, az + 0.44, BRONZE);
    props.add("cyl", x, 1.14, az + 0.34, 0.05, 0.2, 0.05, GOLD);
    props.add("box", x, 1.36, az + 0.36, 0.5, 0.33, 0.03, { c: "#1b2022", m: "metal", rough: 0.35, metal: 0.7 }, 0.12);
    kit.add("box", x, 1.36, az + 0.377, 0.45, 0.28, 0.004, { c: "#2c7a5a", glow: 0.9 }, 0.12);
  }
  props.add("box", cx + 0.3, 1.06, bz - 0.24, 0.1, 0.04, 0.18, { c: "#1b2022", rough: 0.4 }, 0.2);
  for (const [dx, h, c] of [[-0.34, 0.42, "#1f5241"], [-0.05, 0.34, "#d8a13a"], [0.2, 0.28, "#8f2a22"]] as const) {
    props.add("box", cx + dx, 1.03 + h / 2, az + 0.36, h * 0.72, h, h * 0.4, { c, m: "fabric", rough: 0.75, edge: 0.006 });
    props.add("torus", cx + dx, 1.03 + h * 1.02, az + 0.36, h * 0.34, h * 0.42, 0.16, GOLD);
  }
  shade(p, cx, (az + bz) / 2, 2.3, 1.1, 0.6);
}

// ───────────────────────────── all of it ─────────────────────────────

/** Ceiling around the round opening (three flat pieces; the one in the middle has the hole). */
export function hallCeiling(): THREE.BufferGeometry {
  const { x, z, opening } = ROTUNDA;
  const s = new THREE.Shape();
  s.moveTo(VAULT.west, -Z0);
  s.lineTo(VAULT.east, -Z0);
  s.lineTo(VAULT.east, -Z1);
  s.lineTo(VAULT.west, -Z1);
  s.closePath();
  s.holes.push(new THREE.Path().absarc(x, -z, opening, 0, Math.PI * 2, true));
  // Drawn on the xy plane, then laid flat: (x, y, 0) → (x, H, −y).
  return new THREE.ShapeGeometry(s, 48).rotateX(-Math.PI / 2).translate(0, H, 0);
}

export function buildHall(p: ZoneParts) {
  const { kit } = p;
  const r = rng(63);
  // Golden Avenue's marble, laid so that its paws fall between the round floor and the walls.
  p.floor.floor(X0, X1, Z0, Z1, 0, [18, 18], "#ffffff", 1, [6.05, ZC + 9]);
  for (const side of ["S", "N"] as const) longWall(p, side, r);
  for (const f of HOUSE_SHELVES) niche(p, f);
  for (const [a, b] of [[X0, VAULT.west], [VAULT.east, X1]] as const) {
    vault(p, "x", a, b, ZC, VAULT.half, VAULT.rise, true);
    for (const s of [-1, 1]) {
      const wall = s < 0 ? Z0 : Z1;
      kit.span(a, b, H, H + 0.2, wall, ZC + s * VAULT.half, SOFFIT);
      p.roof.span(a, b, H, H + 0.2, wall + s * 3, ZC + s * VAULT.half, CEILING);
      for (let i = 0; i < HALL.bays; i++) {
        const x = bayX(i);
        if (x < a + 0.4 || x > b - 0.4) continue;
        kit.add("cyl", x, H - 0.015, wall - s * 3.0, 0.42, 0.04, 0.42, GOLD);
        kit.add("cyl", x, H - 0.03, wall - s * 3.0, 0.32, 0.03, 0.32, LAMP);
      }
    }
  }
  p.roof.span(VAULT.west, VAULT.east, H, H + 0.2, Z1, Z1 + 3, CEILING);
  p.roof.span(X1, X1 + 2.6, H, H + 0.2, Z0, Z1 + 3, CEILING);
  rotunda(p);
  stage(p);
  facade(p);
  gateWall(p);
  till(p);
  const w = WALL_PLAN;
  wallFeature(p, "loop", w.x, w.y, w.z, 0, w.w, w.h);
  POTS.forEach((t, i) => pottedTree(p, rng(100 + i), t.x, t.z, t.h));
}
