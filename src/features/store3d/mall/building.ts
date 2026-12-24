/**
 * The mall's architecture as building-kit pieces: avenues (pilasters, gallery with glass balustrade, arched upper
 * windows, glass vault with ribs), courts, gate, planting and landmarks. Everything is static and split by zone, so
 * whatever can't be seen from where the visitor stands is not drawn (env/mall mallViewAt).
 */
import * as THREE from "three";
import { BENCH, BENCHES, BONE_MONUMENT, COURT_TREES, DIRECTORIES, FOUNTAIN, GARDEN_BEDS, GIFTS, INNER_BLOCKS, MALL, MALL_ROOM, OUTER_ROW, PARK, PAW_MONUMENT, TREE_RINGS, type Avenue, type Court } from "../env/mall";
import { Foliage, type Leaf } from "./foliage";
import { Kit, Quads, type Surf } from "./kit";
import type { PictureId } from "./lettering";
import { rng } from "./textures";

export interface Picture {
  id: PictureId;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  yaw: number;
}

export interface ZoneParts {
  /** Structure: receives shadows only. */
  kit: Kit;
  /** Props: cast shadows too. */
  props: Kit;
  glass: Kit;
  floor: Quads;
  boards: Quads;
  lawn: Quads;
  /** Twigs, ivy, flowers. */
  leaf: Foliage;
  /** Palm fronds. */
  frond: Foliage;
  /** Soft dark edges where surfaces meet. */
  edge: Quads;
  /** Soft dark spots under things (alpha). */
  shade: Quads;
  /** Soft additive light on the floor. */
  glow: Quads;
  /** Never drawn, only throws shadows: ceilings and shop roofs, so the sun comes in through the glass alone. */
  roof: Kit;
  /** Arched glass roof (sky seen through it). */
  sky: THREE.BufferGeometry[];
  pictures: Picture[];
}

export const newZone = (): ZoneParts => ({
  kit: new Kit(), props: new Kit(), glass: new Kit(), roof: new Kit(), floor: new Quads(), boards: new Quads(), lawn: new Quads(), leaf: new Foliage(), frond: new Foliage(true), edge: new Quads(), shade: new Quads(), glow: new Quads(), sky: [], pictures: [],
});

export const STONE: Surf = { c: "#e4d6bf", m: "stone", rough: 0.55, glow: 0.05, edge: 0.018 };
export const PLASTER: Surf = { c: "#efe6d6", m: "plaster", rough: 0.9, glow: 0.06 };
export const CEILING: Surf = { c: "#f7f2e8", m: "plaster", rough: 0.95, glow: 0.22 };
export const GOLD: Surf = { c: "#e0ad5c", m: "metal", rough: 0.3, metal: 0.72, glow: 0.1, edge: 0.008 };
export const GREEN: Surf = { c: "#1f5241", m: "stone", rough: 0.24, glow: 0.05, edge: 0.012 };
export const BRONZE: Surf = { c: "#4a3a2c", m: "metal", rough: 0.42, metal: 0.85 };
export const RIB: Surf = { c: "#f4f3ef", m: "metal", rough: 0.45, glow: 0.3 };
export const LAMP: Surf = { c: "#fff0d2", glow: 2.6 };
export const COVE: Surf = { c: "#ffd99a", glow: 1.7 };
const WINDOW: Surf = { c: "#ffd9a0", m: "plaster", glow: 0.72, rough: 0.3 };
export const PANE: Surf = { c: "#e9f4f4", rough: 0.04 };
export const OAK: Surf = { c: "#c08a50", m: "wood", rough: 0.5, edge: 0.014 };
export const WHITE: Surf = { c: "#f3eee3", m: "terrazzo", rough: 0.35, glow: 0.04, edge: 0.02 };
export const SOIL: Surf = { c: "#5a4532", m: "soil", rough: 1 };
const BARK: Surf = { c: "#a58a6c", m: "bark", rough: 0.95 };

const H = MALL.ceiling;
const ST = MALL.storey;
const SLAB = 0.35;
/** Gallery depth over the shop fronts. */
const GALLERY = 1.75;

// ───────────────────────────── pieces ─────────────────────────────

/** Sky seen through an arched glass roof running along x (or z), plus its white ribs and purlins. */
export function vault(p: ZoneParts, axis: "x" | "z", a0: number, a1: number, centre: number, half: number, rise: number, ends: boolean) {
  const at = (a: number, t: number, k = 1): [number, number, number] => {
    const o = centre - Math.cos(t) * half * k;
    const y = H + Math.sin(t) * rise * k;
    return axis === "x" ? [a, y, o] : [o, y, a];
  };
  const N = 16;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (const a of [a0, a1])
    for (let i = 0; i <= N; i++) {
      pos.push(...at(a, (i / N) * Math.PI));
      uv.push(a / 26, i / N);
    }
  for (let i = 0; i < N; i++) idx.push(i, i + N + 1, i + 1, i + 1, i + N + 1, i + N + 2);
  if (ends)
    for (const a of [a0, a1]) {
      const base = pos.length / 3;
      pos.push(...at(a, Math.PI / 2, 0));
      uv.push(0.3, 0.5);
      for (let i = 0; i <= N; i++) {
        pos.push(...at(a, (i / N) * Math.PI));
        uv.push(0.3 + (i / N) * 0.3, 0.2);
      }
      for (let i = 0; i < N; i++) idx.push(base, base + 1 + i, base + 2 + i);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  p.sky.push(g);

  const bar = (from: [number, number, number], to: [number, number, number], t: number) => {
    const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]] as const;
    const len = Math.hypot(...d);
    const across = axis === "x" ? d[2] : d[0];
    const tilt = Math.atan2(d[1], across);
    const [mx, my, mz] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2];
    if (axis === "x") p.props.add("box", mx, my, mz, t, t, len + 0.03, RIB, -tilt);
    else p.props.add("box", mx, my, mz, len + 0.03, t, t, RIB, 0, 0, tilt);
  };
  const ribs = Math.max(2, Math.round((a1 - a0) / 4));
  const M = 9;
  for (let r = 0; r <= ribs; r++) {
    const a = a0 + ((a1 - a0) * r) / ribs;
    for (let i = 0; i < M; i++) bar(at(a, (i / M) * Math.PI, 0.985), at(a, ((i + 1) / M) * Math.PI, 0.985), 0.16);
  }
  for (const t of [0.2, 0.4, 0.6, 0.8]) {
    const [x, y, z] = at((a0 + a1) / 2, t * Math.PI, 0.99);
    if (axis === "x") p.props.add("box", x, y, z, a1 - a0, 0.07, 0.07, RIB);
    else p.props.add("box", x, y, z, 0.07, 0.07, a1 - a0, RIB);
  }
  // Warm light line and a gilt edge along both sides of the opening.
  for (const s of [-1, 1]) {
    const o = centre + s * half;
    if (axis === "x") {
      p.kit.add("box", (a0 + a1) / 2, H - 0.05, o + s * 0.12, a1 - a0, 0.06, 0.16, COVE);
      p.kit.add("box", (a0 + a1) / 2, H - 0.02, o - s * 0.02, a1 - a0, 0.24, 0.12, GOLD);
    } else {
      p.kit.add("box", o + s * 0.12, H - 0.05, (a0 + a1) / 2, 0.16, 0.06, a1 - a0, COVE);
      p.kit.add("box", o - s * 0.02, H - 0.02, (a0 + a1) / 2, 0.12, 0.24, a1 - a0, GOLD);
    }
  }
}

/** Arched, lit window on a wall. `yaw` = direction it faces. */
function archWindow(p: ZoneParts, x: number, y: number, z: number, yaw: number, w = 1.9, h = 1.35) {
  const f = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
  const { kit } = p;
  const keep = kit.frame;
  kit.frame = f;
  kit.add("box", 0, h / 2, 0.03, w + 0.34, h + 0.1, 0.08, STONE);
  kit.add("cyl", 0, h, 0.03, w + 0.34, 0.08, w + 0.34, STONE, Math.PI / 2);
  kit.add("box", 0, h / 2, 0.06, w, h, 0.06, WINDOW);
  kit.add("cyl", 0, h, 0.06, w, 0.06, w, WINDOW, Math.PI / 2);
  kit.add("box", 0, (h + w / 2) / 2, 0.1, 0.06, h + w / 2, 0.05, BRONZE);
  kit.add("box", 0, h, 0.1, w, 0.06, 0.05, BRONZE);
  kit.add("box", 0, -0.05, 0.12, w + 0.5, 0.12, 0.26, GOLD);
  kit.frame = keep;
}

/** Stone column on a wall, from the floor to the gallery. */
export function pilaster(p: ZoneParts, x: number, z: number, dx: number, dz: number, w = 0.94, d = 0.3, top: number = ST) {
  const { kit } = p;
  const box = (y0: number, y1: number, ww: number, dd: number, s: Surf) =>
    kit.add("box", x + (dx * dd) / 2, (y0 + y1) / 2, z + (dz * dd) / 2, dx ? dd : ww, y1 - y0, dx ? ww : dd, s);
  box(0, 0.5, w + 0.14, d + 0.09, GREEN);
  box(0.5, 0.58, w + 0.16, d + 0.11, GOLD);
  box(0.58, top, w, d, STONE);
  for (const o of [-0.27, 0, 0.27]) kit.add("box", x + (dx ? (dx * (d + 0.02)) / 2 : o * w), (0.9 + top - 0.8) / 2, z + (dz ? (dz * (d + 0.02)) / 2 : o * w), dx ? d + 0.02 : w * 0.17, top - 1.7, dx ? w * 0.17 : d + 0.02, { ...STONE, c: "#ece0cb", edge: 0.03 });
  box(top - 0.56, top - 0.5, w + 0.06, d + 0.05, STONE);
  box(top - 0.5, top - 0.42, w + 0.1, d + 0.08, GOLD);
  box(top - 0.42, top - 0.2, w + 0.12, d + 0.09, STONE);
  box(top - 0.2, top, w + 0.24, d + 0.16, STONE);
}

/** Wall lantern: brass arm + glowing globe. */
export function lantern(p: ZoneParts, x: number, y: number, z: number, dx: number, dz: number) {
  p.kit.add("box", x + dx * 0.12, y, z + dz * 0.12, dx ? 0.3 : 0.05, 0.05, dz ? 0.3 : 0.05, GOLD);
  p.kit.add("sph", x + dx * 0.3, y + 0.2, z + dz * 0.3, 0.3, 0.36, 0.3, { c: "#ffedcb", glow: 1.5 });
  p.kit.add("cyl", x + dx * 0.3, y + 0.02, z + dz * 0.3, 0.16, 0.06, 0.16, GOLD);
  p.glow.wall(x + dx * 0.02, y + 0.35, z + dz * 0.02, 2.6, 3.0, dx ? (dx * Math.PI) / 2 : dz > 0 ? 0 : Math.PI, undefined, "#ffcf8a", 0.3);
}

/** Greens the leaf pictures are tinted with (multipliers around white, so every plant differs a little). */
const TINTS = ["#ffffff", "#e9f5d8", "#f6ffe6", "#dcebd2", "#fff6d8"];
export const tint = (r: () => number) => TINTS[Math.floor(r() * TINTS.length)]!;
const BLOOM = ["#f4a7c3", "#fff3e0", "#f4c04a", "#e9785f", "#b89ae0"];

/** Tapered limb from one point to another. */
export function limb(k: Kit, a: readonly [number, number, number], b: readonly [number, number, number], r: number, s: Surf) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = d.length();
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), "YXZ");
  k.add("taper", (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, r * 2, len * 1.06, r * 2, s, e.x, e.y, e.z);
}

export function tree(p: ZoneParts, r: () => number, x: number, y: number, z: number, h: number, spread: number, leaf: Leaf = "oak") {
  const { props } = p;
  const lean = (r() - 0.5) * 0.24;
  const fork: [number, number, number] = [x + lean, y + h * 0.46, z + (r() - 0.5) * 0.2];
  limb(props, [x, y - 0.05, z], fork, 0.17, BARK);
  const cy = y + h * 0.75;
  const [rx, ry] = [spread * 0.62, h * 0.21];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + r() * 0.7;
    const up = 0.35 + r() * 0.6;
    limb(props, [fork[0], fork[1] - 0.06, fork[2]], [x + Math.cos(a) * rx * 0.95, cy + (up - 0.6) * ry, z + Math.sin(a) * rx * 0.95], 0.07, BARK);
  }
  const n = Math.round(74 * spread);
  for (let i = 0; i < n; i++) {
    // Even points on a ball (golden angle), pulled in at random; lower ones hang, upper ones stand.
    const v = 1 - (2 * (i + 0.5)) / n;
    const a = i * 2.39996 + r() * 0.5;
    const q = Math.sqrt(1 - v * v);
    const d: [number, number, number] = [Math.cos(a) * q, v, Math.sin(a) * q];
    const depth = 0.42 + r() * 0.62;
    const size = spread * (0.36 + r() * 0.16);
    p.leaf.add(leaf, x + d[0] * rx * depth, cy + d[1] * ry * depth, z + d[2] * rx * depth, size, [d[0] + (r() - 0.5) * 0.7, d[1] * 0.8 + 0.25 + (r() - 0.5) * 0.5, d[2] + (r() - 0.5) * 0.7], [d[0], d[1] + 0.25, d[2]], (r() - 0.5) * 1.5, tint(r), 0.5 + depth * 0.36 + v * 0.13);
  }
}

function palm(p: ZoneParts, r: () => number, x: number, y: number, z: number, h: number) {
  const N = 7;
  const at = (t: number): [number, number, number] => [x + Math.sin(t * 1.5) * 0.22, y + t * h, z + Math.sin(t * 2.2) * 0.08];
  for (let i = 0; i < N; i++) limb(p.props, at((i + 1) / N), at(i / N), 0.2 - i * 0.009, BARK);
  const [tx, ty, tz] = at(1);
  p.props.add("sph", tx, ty, tz, 0.34, 0.5, 0.34, BARK);
  for (let k = 0; k < 26; k++) {
    const a = k * 2.39996;
    const lift = 1.25 - (k / 26) * 1.5; // young fronds stand, old ones hang
    const d: [number, number, number] = [Math.cos(a) * Math.cos(lift), Math.sin(lift), Math.sin(a) * Math.cos(lift)];
    p.frond.add("oak", tx + d[0] * 0.1, ty + 0.1 + d[1] * 0.1, tz + d[2] * 0.1, 2.3 + r() * 0.5, d, [-d[0] * d[1], Math.cos(lift) + 0.05, -d[2] * d[1]], (r() - 0.5) * 0.5, tint(r), 0.72 + (1 - k / 26) * 0.3);
  }
}

/** Bushes and flowers filling a planter. */
export function bedding(p: ZoneParts, r: () => number, x: number, y: number, z: number, hx: number, hz: number, n: number, round = false) {
  for (let i = 0; i < n * 5; i++) {
    const a = r() * Math.PI * 2;
    const k = Math.sqrt(r());
    const dx = round ? Math.cos(a) * hx * k : (r() * 2 - 1) * hx;
    const dz = round ? Math.sin(a) * hz * k : (r() * 2 - 1) * hz;
    const [ox, oz] = [dx / Math.max(0.3, hx), dz / Math.max(0.3, hz)];
    const kind: Leaf = i % 3 === 0 ? "flower" : i % 3 === 1 ? "ficus" : "ivy";
    p.leaf.add(kind, x + dx, y - 0.06, z + dz, 0.36 + r() * 0.26, [ox * 0.6 + (r() - 0.5) * 0.5, 1, oz * 0.6 + (r() - 0.5) * 0.5], [ox * 0.5, 1, oz * 0.5], r() * 6.28, tint(r), 0.78 + r() * 0.24);
  }
}

/** Ficus tree in a fluted stone pot. */
export function pottedTree(p: ZoneParts, r: () => number, x: number, z: number, h: number) {
  p.props.add("taper", x, 0.36, z, 0.92, 0.72, 0.92, STONE, Math.PI);
  p.props.add("cyl", x, 0.71, z, 1.0, 0.09, 1.0, STONE);
  p.props.add("cyl", x, 0.64, z, 0.98, 0.025, 0.98, GOLD);
  p.props.add("cyl", x, 0.755, z, 0.84, 0.03, 0.84, { c: "#ffffff", m: "soil", rough: 1 });
  tree(p, r, x, 0.75, z, h - 0.75, 0.95, "ficus");
  bedding(p, r, x, 0.76, z, 0.36, 0.36, 5, true);
  shade(p, x, z, 0.8, 0.8, 0.7);
}

export const shade = (p: ZoneParts, x: number, z: number, hx: number, hz: number, k = 0.62) => p.shade.floor(x - hx, x + hx, z - hz, z + hz, 0.012, null, "#ffffff", k);

function bench(p: ZoneParts, x: number, z: number, along: "x" | "z") {
  const L = BENCH.length;
  const D = BENCH.depth;
  const { props } = p;
  const keep = props.frame;
  props.frame = new THREE.Matrix4().makeRotationY(along === "x" ? 0 : Math.PI / 2).setPosition(x, 0, z);
  for (let i = 0; i < 4; i++) props.add("box", 0, 0.46, -D / 2 + 0.09 + i * ((D - 0.18) / 3), L, 0.05, 0.12, OAK);
  for (const s of [-1, 1]) {
    props.add("box", s * (L / 2 - 0.25), 0.22, 0, 0.09, 0.44, D - 0.08, GOLD);
    props.add("box", s * (L / 2 - 0.25), 0.03, 0, 0.14, 0.06, D, BRONZE);
  }
  props.frame = keep;
  shade(p, x, z, (along === "x" ? L : D) * 0.75, (along === "x" ? D : L) * 0.75);
}

/** Planted wall or framed picture in a wall bay, centred at height y. */
export function wallFeature(p: ZoneParts, kind: "leaves" | PictureId, x: number, y: number, z: number, yaw: number, w: number, h: number) {
  const { kit } = p;
  const keep = kit.frame;
  kit.frame = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
  kit.add("box", 0, 0, 0.05, w + 0.34, h + 0.34, 0.1, kind === "leaves" ? OAK : GOLD);
  kit.add("box", 0, 0, 0.09, w + 0.1, h + 0.1, 0.1, BRONZE);
  if (kind !== "leaves") {
    kit.add("box", 0, h / 2 + 0.42, 0.3, w * 0.7, 0.07, 0.1, GOLD);
    kit.add("box", 0, h / 2 + 0.38, 0.3, w * 0.68, 0.02, 0.07, LAMP);
  }
  kit.frame = keep;
  const n = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  if (kind === "leaves") {
    const r = rng(Math.round(x * 13 + z * 7));
    const t = new THREE.Vector3(n.z, 0, -n.x);
    p.kit.add("box", x + n.x * 0.13, y, z + n.z * 0.13, Math.abs(t.x) * w + Math.abs(n.x) * 0.06, h, Math.abs(t.z) * w + Math.abs(n.z) * 0.06, { c: "#5d8248", m: "soil", rough: 1, glow: 0.06 });
    const cols = Math.round(w * 3);
    const rows = Math.round(h * 3);
    for (let i = 0; i < cols * rows; i++) {
      const u = (((i % cols) + 0.5 + (r() - 0.5) * 0.9) / cols - 0.5) * (w - 0.3);
      const v = ((Math.floor(i / cols) + 0.4 + (r() - 0.5) * 0.9) / rows - 0.5) * (h - 0.3);
      // Swathes of one plant next to another, like a real green wall.
      const patch = Math.sin(u * 1.7 + v * 1.1) + Math.sin(v * 1.9 - u * 0.8);
      const kind2: Leaf = patch > 1.1 ? "flower" : patch > 0.2 ? "ivy" : patch > -0.8 ? "ficus" : "oak";
      const up: [number, number, number] = [n.x * 0.75 + t.x * (r() - 0.5) * 1.2, 0.55 - r() * 0.9, n.z * 0.75 + t.z * (r() - 0.5) * 1.2];
      p.leaf.add(kind2, x + n.x * 0.14 + t.x * u, y + v, z + n.z * 0.14 + t.z * u, 0.42 + r() * 0.24, up, [n.x, 0.35, n.z], (r() - 0.5) * 1.4, tint(r), 0.62 + r() * 0.34);
    }
  } else p.pictures.push({ id: kind, x: x + n.x * 0.15, y, z: z + n.z * 0.15, w, h, yaw });
}

/** Two-sided sign hanging from the ceiling (its faces look along ±yaw). */
function hangingSign(p: ZoneParts, id: PictureId, x: number, y: number, z: number, yaw: number, w: number, h: number) {
  const { kit } = p;
  const keep = kit.frame;
  kit.frame = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
  kit.add("box", 0, 0, 0, w + 0.24, h + 0.24, 0.16, GOLD);
  kit.add("box", 0, 0, 0, w + 0.08, h + 0.08, 0.2, GREEN);
  for (const s of [-1, 1]) kit.add("cyl", s * w * 0.4, (H - y) / 2 + h / 2, 0, 0.035, H - y - h / 2, 0.035, GOLD);
  kit.frame = keep;
  for (const s of [0, Math.PI]) p.pictures.push({ id, x: x + Math.sin(yaw + s) * 0.108, y, z: z + Math.cos(yaw + s) * 0.108, w, h, yaw: yaw + s });
}

// ───────────────────────────── avenues ─────────────────────────────

export function buildAvenue(p: ZoneParts, av: Avenue) {
  const { kit, glass } = p;
  const golden = av.id === "golden";
  const X0 = MALL.x0;
  const X1 = MALL.x1;
  const r = rng(golden ? 41 : 77);
  const v = MALL.vault;

  p.floor.floor(X0, X1, av.z0, av.z1, 0, [18, 18], "#ffffff", 1, [X0, av.z1]);

  const blocks = INNER_BLOCKS.map((a): [number, number] => [a, a + 4 * MALL_ROOM.width]);
  const row = (outer: boolean): { ranges: [number, number][]; pilasters: number[] } =>
    outer
      ? { ranges: [[X0, X1]], pilasters: Array.from({ length: OUTER_ROW.shops + 1 }, (_, i) => OUTER_ROW.x0 + i * MALL_ROOM.width).filter((x) => x < X1 - 0.5) }
      : { ranges: blocks, pilasters: blocks.flatMap(([a]) => Array.from({ length: 5 }, (_, i) => a + i * MALL_ROOM.width)) };

  for (const side of ["S", "N"] as const) {
    const wall = side === "S" ? av.z0 : av.z1;
    const d = side === "S" ? 1 : -1; // into the avenue
    const yaw = side === "S" ? 0 : Math.PI;
    const outer = golden === (side === "S");
    const { ranges, pilasters } = row(outer);
    const at = (o: number) => wall + d * o;
    for (const [a, b] of ranges) {
      const len = b - a;
      const mx = (a + b) / 2;
      // Upper storey: plaster, arched windows, cornice.
      kit.span(a, b, ST, H, wall, at(-MALL.wallT), PLASTER);
      kit.span(a, b, H - 0.45, H - 0.3, wall, at(0.22), GOLD);
      kit.span(a, b, H - 0.3, H, wall, at(0.32), STONE);
      const n = Math.round(len / 5);
      for (let i = 0; i < n; i++) {
        const x = a + ((i + 0.5) * len) / n;
        archWindow(p, x, 6.95, wall, yaw);
        if (i < n - 1) lantern(p, x + len / n / 2, 7.5, wall, 0, d);
      }
      // Gallery: slab, gilt edge, light under it, glass balustrade with a brass rail, trailing plants.
      kit.span(a, b, ST, ST + SLAB, wall, at(GALLERY), STONE);
      kit.span(a, b, ST + 0.1, ST + 0.22, at(GALLERY), at(GALLERY + 0.03), GOLD);
      kit.span(a, b, ST - 0.02, ST, at(0.85), at(1.05), LAMP);
      kit.span(a, b, ST - 0.03, ST, at(1.5), at(1.58), COVE);
      glass.add("box", mx, ST + SLAB + 0.48, at(GALLERY - 0.12), len, 0.86, 0.015, PANE);
      kit.add("cyl", mx, ST + SLAB + 0.95, at(GALLERY - 0.12), 0.075, len, 0.075, GOLD, 0, 0, Math.PI / 2);
      for (let i = 0; i <= Math.round(len / 2.5); i++) kit.add("box", a + (i * len) / Math.round(len / 2.5), ST + SLAB + 0.47, at(GALLERY - 0.12), 0.05, 0.94, 0.05, GOLD);
    }
    for (const x of pilasters) {
      pilaster(p, x, wall, 0, d);
      // Planter on the gallery above each pilaster, spilling over the edge.
      kit.add("box", x, ST + SLAB + 0.2, at(GALLERY - 0.45), 2.0, 0.42, 0.42, WHITE);
      for (let i = 0; i < 20; i++) {
        const u = -0.9 + (i % 10) * 0.2;
        const spill = i >= 10;
        const o = spill ? GALLERY - 0.26 : GALLERY - 0.45;
        p.leaf.add(spill ? "ivy" : i % 3 ? "ficus" : "flower", x + u, ST + SLAB + (spill ? 0.42 - (i % 3) * 0.24 : 0.36), at(o + (spill ? (i % 3) * 0.12 : 0)), 0.46 + r() * 0.2, [(r() - 0.5) * 0.6, spill ? -0.5 : 1, d * (spill ? 0.8 : 0.35)], [0, 0.6, d], (r() - 0.5) * 1.6, tint(r), 0.8 + r() * 0.24);
      }
    }
    // Solid stretch between the end of the hall and the first shop of the outer row.
    if (outer) {
      kit.span(X0, OUTER_ROW.x0, 0, ST, wall, at(-MALL.wallT), PLASTER);
      kit.span(X0, OUTER_ROW.x0, 0, 0.5, wall, at(0.06), GREEN);
      kit.span(X0, OUTER_ROW.x0, 0.5, 0.56, wall, at(0.08), GOLD);
    }
    // Header over the openings to the courts.
    if (!outer) for (const [a, b] of [[X0, 51.5], [91.5, 107.5], [147.5, X1]] as const) {
      kit.span(a, b, H - 0.8, H, wall, at(-MALL.wallT), STONE);
      kit.span(a, b, H - 0.86, H - 0.78, at(0.05), at(-MALL.wallT - 0.05), GOLD);
    }
    // Flat ceiling between wall and vault, with downlights.
    kit.span(X0, X1, H, H + 0.2, wall, av.zc - d * v.halfWidth, CEILING);
    p.roof.span(X0, X1, H, H + 0.2, wall - d * 0.4, av.zc - d * v.halfWidth, CEILING);
    for (const [a, b] of ranges) p.roof.span(a, b, ST, ST + 0.2, wall - d * (MALL_ROOM.depth + 1), wall + d * 0.2, CEILING);
    for (let x = X0 + 3; x < X1 - 1; x += 5) {
      kit.add("cyl", x, H - 0.015, at(3.1), 0.42, 0.04, 0.42, GOLD);
      kit.add("cyl", x, H - 0.03, at(3.1), 0.32, 0.03, 0.32, LAMP);
    }
  }

  for (const side of ["S", "N"] as const) {
    const wall = side === "S" ? av.z0 : av.z1;
    const d = side === "S" ? 1 : -1;
    const spans: [number, number][] = golden === (side === "S") ? [[X0, X1]] : blocks;
    for (const [a, b] of spans) {
      p.edge.edge([a, H - 0.46, wall + d * 0.012], [b, H - 0.46, wall + d * 0.012], [0, -1.3, 0], 0.5);
      p.edge.edge([a, ST + SLAB + 0.01, wall], [b, ST + SLAB + 0.01, wall], [0, 0, d * 0.9], 0.7);
      p.edge.edge([a, ST + SLAB, wall + d * 0.012], [b, ST + SLAB, wall + d * 0.012], [0, 0.8, 0], 0.5);
      p.edge.edge([a, ST - 0.03, wall], [b, ST - 0.03, wall], [0, 0, d * 0.7], 0.6);
      p.edge.edge([a, 0.011, wall], [b, 0.011, wall], [0, 0, d * 0.7], 0.5);
      p.edge.edge([a, H - 0.004, wall + d * 0.32], [b, H - 0.004, wall + d * 0.32], [0, 0, d * 1.2], 0.35);
    }
  }
  vault(p, "x", X0, X1, av.zc, v.halfWidth, v.rise, true);

  // End walls.
  const ends: [number, number][] = golden ? [[X1, -1]] : [[X0, 1], [X1, -1]];
  for (const [x, dir] of ends) {
    kit.span(x, x - dir * 0.3, 0, H, av.z0, av.z1, PLASTER);
    kit.span(x, x + dir * 0.06, 0, 0.5, av.z0, av.z1, GREEN);
    kit.span(x, x + dir * 0.08, 0.5, 0.56, av.z0, av.z1, GOLD);
    const yaw = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    wallFeature(p, golden ? "pets" : dir > 0 ? "rent" : "pets", x, 4.0, av.zc, yaw, 8, 5);
    for (const s of [-1, 1]) {
      wallFeature(p, "leaves", x, 4.0, av.zc + s * 6.6, yaw, 2.6, 5.6);
      pilaster(p, x, av.zc + s * 4.85, dir, 0, 0.7, 0.3, H - 0.8);
    }
  }
  if (golden) buildGateFacade(p, av);

  // Name signs at the crossings, and bunting-like banners between them.
  for (const x of [54.5, 89.2, 109.8, 144.5]) hangingSign(p, golden ? "golden" : "garden", x, 7.7, av.zc, Math.PI / 2, 5.4, 1.08);
  const flags = golden ? ["#7f2a22", "#b07a24", "#1f5241"] : ["#1f5241", "#a4552f", "#6f8a55"];
  for (let i = 0; i < 9; i++) {
    const x = 60.5 + i * 10 + (i > 2 ? 0 : 0);
    if (Math.abs(x - 99.5) < 9 || x > 143) continue;
    for (const s of [-1, 1]) {
      kit.add("box", x, 8.1, av.zc + s * 3.4, 0.03, 2.2, 0.9, { c: flags[i % 3]!, m: "fabric", rough: 0.9, glow: 0.05 });
      kit.add("box", x, 9.22, av.zc + s * 3.4, 0.06, 0.05, 1.05, GOLD);
      kit.add("box", x, 7.0, av.zc + s * 3.4, 0.035, 0.12, 0.9, GOLD);
      kit.add("sph", x, 8.2, av.zc + s * 3.4, 0.05, 0.4, 0.4, { c: "#fff3d1", glow: 0.4 });
    }
  }

  // Things down the middle.
  if (golden) {
    TREE_RINGS.forEach((t) => {
      const { props } = p;
      props.post(t.x, 0.02, t.z, t.r - 0.08, 0.1, BRONZE);
      props.post(t.x, 0.1, t.z, t.r, 0.32, WHITE);
      slatRing(props, t.x, 0.46, t.z, t.r + 0.04, 0.56, 44);
      props.add("ring", t.x, 0.42, t.z, (t.r - 0.5) * 2, 0.34, (t.r - 0.5) * 2, STONE);
      props.post(t.x, 0.6, t.z, t.r - 0.72, 0.1, SOIL);
      bedding(p, r, t.x, 0.72, t.z, t.r - 0.75, t.r - 0.75, 7, true);
      tree(p, r, t.x, 0.6, t.z, 4.6, 2.0);
      shade(p, t.x, t.z, t.r * 1.75, t.r * 1.75);
    });
    monument(p, PAW_MONUMENT.x, PAW_MONUMENT.z);
  } else {
    GARDEN_BEDS.forEach((b) => {
      const { props } = p;
      props.add("box", b.x, 0.32, b.z, b.hx * 2, 0.64, b.hz * 2, WHITE);
      props.add("box", b.x, 0.05, b.z, b.hx * 2 + 0.06, 0.1, b.hz * 2 + 0.06, GOLD);
      props.add("box", b.x, 0.66, b.z, b.hx * 2 + 0.1, 0.07, b.hz * 2 + 0.1, OAK);
      props.add("box", b.x, 0.68, b.z, b.hx * 2 - 0.3, 0.06, b.hz * 2 - 0.3, SOIL);
      bedding(p, r, b.x, 0.74, b.z, b.hx - 0.4, b.hz - 0.4, 15);
      for (const s of [-1, 1]) tree(p, r, b.x + s * 1.75, 0.7, b.z, 3.9, 1.5, "ficus");
      shade(p, b.x, b.z, b.hx * 1.3, b.hz * 1.7);
    });
    monument(p, BONE_MONUMENT.x, BONE_MONUMENT.z);
  }
  for (const b of BENCHES) if (b.z === av.zc) bench(p, b.x, b.z, b.along);
  for (const d of DIRECTORIES) if (d.z < av.z1 && d.z > av.z0) directory(p, d.x, d.z, d.yaw);
}

/** Pedestal of the turning paw / bone (the statue itself moves, see Mall.tsx). */
function monument(p: ZoneParts, x: number, z: number) {
  const { props } = p;
  props.post(x, 0, z, 2.05, 0.16, STONE);
  props.post(x, 0.16, z, 1.95, 0.05, GOLD);
  props.post(x, 0.21, z, 1.55, 0.75, GREEN);
  props.post(x, 0.96, z, 1.65, 0.1, GOLD);
  props.post(x, 1.06, z, 1.2, 0.14, STONE);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    props.add("sph", x + Math.cos(a) * 1.76, 0.26, z + Math.sin(a) * 1.76, 0.12, 0.12, 0.12, { c: "#fff0c8", glow: 2.2 });
  }
  shade(p, x, z, 3.2, 3.2);
  p.glow.floor(x - 3.6, x + 3.6, z - 3.6, z + 3.6, 0.018, null, "#ffcf6a", 0.14);
}

/** Free-standing directory: leaning screen on a stone foot. */
function directory(p: ZoneParts, x: number, z: number, yaw: number) {
  const { props } = p;
  const keep = props.frame;
  props.frame = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
  props.add("box", 0, 0.06, 0, 1.15, 0.12, 0.7, GREEN);
  props.add("box", 0, 1.32, 0, 1.12, 2.4, 0.2, { c: "#22282a", m: "metal", rough: 0.35, metal: 0.8, edge: 0.03 });
  props.add("box", 0, 2.56, 0, 1.2, 0.1, 0.28, GOLD);
  props.add("box", 0, 0.16, 0, 1.2, 0.08, 0.28, GOLD);
  for (const s of [-1, 1]) props.add("box", s * 0.575, 1.32, 0, 0.03, 2.36, 0.22, { c: "#ffd34f", glow: 1.1 });
  props.frame = keep;
  for (const s of [0, Math.PI]) p.pictures.push({ id: "directory", x: x + Math.sin(yaw + s) * 0.106, y: 1.42, z: z + Math.cos(yaw + s) * 0.106, w: 1.0, h: 2.0, yaw: yaw + s });
  shade(p, x, z, 1.1, 1.1);
}

/** West end of Golden Avenue: the gate back to the entrance hall, in a big arched portal. */
function buildGateFacade(p: ZoneParts, av: Avenue) {
  const { kit } = p;
  const g = MALL.gate;
  const x = MALL.x0;
  const zc = (g.z0 + g.z1) / 2;
  kit.span(x - 0.3, x, 0, H, av.z0, g.z0, PLASTER);
  kit.span(x - 0.3, x, 0, H, g.z1, av.z1, PLASTER);
  kit.span(x - 0.3, x, g.height, H, g.z0, g.z1, PLASTER);
  for (const z of [g.z0, g.z1]) {
    const s = z === g.z0 ? -1 : 1;
    kit.span(x, x + 0.45, 0, g.height + 0.1, z, z + s * 0.75, STONE);
    kit.span(x, x + 0.52, 0, 0.5, z - s * 0.02, z + s * 0.82, GREEN);
    kit.span(x, x + 0.54, 0.5, 0.57, z - s * 0.03, z + s * 0.84, GOLD);
    kit.span(x, x + 0.52, g.height - 0.2, g.height + 0.1, z - s * 0.03, z + s * 0.84, GOLD);
    wallFeature(p, "leaves", x, 3.1, z + s * 2.4, Math.PI / 2, 2.1, 4.4);
  }
  kit.span(x, x + 0.5, g.height + 0.1, g.height + 1.75, g.z0 - 0.75, g.z1 + 0.75, GREEN);
  kit.span(x, x + 0.56, g.height + 0.1, g.height + 0.2, g.z0 - 0.8, g.z1 + 0.8, GOLD);
  kit.span(x, x + 0.56, g.height + 1.7, g.height + 1.82, g.z0 - 0.8, g.z1 + 0.8, GOLD);
  kit.span(x + 0.02, x + 0.3, g.height - 0.03, g.height, g.z0 + 0.2, g.z1 - 0.2, LAMP);
  p.pictures.push({ id: "store", x: x + 0.52, y: g.height + 0.94, z: zc, w: 6.4, h: 1.28, yaw: Math.PI / 2 });
  for (const s of [-1, 1]) archWindow(p, x, 7.0, zc + s * 6.4, Math.PI / 2);
}

// ───────────────────────────── courts ─────────────────────────────

export function buildCourt(p: ZoneParts, c: Court) {
  const { kit } = p;
  const r = rng(c.x0 * 10);
  const T = 0.12;
  const x0 = c.x0 === MALL.x0 ? c.x0 : c.x0 + T;
  const x1 = c.x1 === MALL.x1 ? c.x1 : c.x1 - T;
  const cx = (c.x0 + c.x1) / 2;
  const cz = (c.z0 + c.z1) / 2;
  const len = c.z1 - c.z0;
  const half = Math.min(5, (c.x1 - c.x0) / 2 - 2);
  p.floor.floor(c.x0, c.x1, c.z0, c.z1, 0, [6, 6], "#ffffff", 1, [cx, cz]);
  for (const s of [-1, 1]) {
    const wall = s < 0 ? x0 : x1;
    kit.span(wall, wall + s * T * 2, 0, H, c.z0, c.z1, PLASTER);
    kit.span(wall, wall - s * 0.06, 0, 0.5, c.z0, c.z1, GREEN);
    kit.span(wall, wall - s * 0.08, 0.5, 0.56, c.z0, c.z1, GOLD);
    kit.span(wall, wall - s * 0.2, ST, ST + 0.22, c.z0, c.z1, STONE);
    kit.span(wall, wall - s * 0.22, ST + 0.22, ST + 0.28, c.z0, c.z1, GOLD);
    kit.span(wall, wall - s * 0.22, H - 0.45, H - 0.3, c.z0, c.z1, GOLD);
    kit.span(wall, wall - s * 0.32, H - 0.3, H, c.z0, c.z1, STONE);
    const yaw = s < 0 ? Math.PI / 2 : -Math.PI / 2;
    const bays = 5;
    const bw = len / bays;
    const what: ("leaves" | PictureId)[] = c.id === "fountain" ? ["leaves", "rent", "leaves", "loop", "leaves"] : c.id === "park" ? ["pets", "leaves", "rent", "leaves", "pets"] : s < 0 ? ["leaves", "pets", "leaves", "rent", "leaves"] : ["loop", "leaves", "rent", "leaves", "loop"];
    for (let i = 0; i < bays; i++) {
      const z = c.z0 + (i + 0.5) * bw;
      const k = what[i]!;
      wallFeature(p, k, wall, 3.1, z, yaw, k === "leaves" ? 4.2 : 4.8, k === "leaves" ? 4.0 : 3.0);
      archWindow(p, wall, 7.05, z, yaw);
      if (i) {
        pilaster(p, wall, c.z0 + i * bw, -s, 0, 0.7, 0.26);
        lantern(p, wall, 7.4, c.z0 + i * bw, -s, 0);
      }
    }
    kit.span(s < 0 ? c.x0 : cx + half, s < 0 ? cx - half : c.x1, H, H + 0.2, c.z0, c.z1, CEILING);
    p.roof.span(s < 0 ? c.x0 : cx + half, s < 0 ? cx - half : c.x1, H, H + 0.2, c.z0, c.z1, CEILING);
    for (let z = c.z0 + 3.3; z < c.z1; z += bw) {
      const x = (wall + cx + s * half) / 2;
      kit.add("cyl", x, H - 0.015, z, 0.42, 0.04, 0.42, GOLD);
      kit.add("cyl", x, H - 0.03, z, 0.32, 0.03, 0.32, LAMP);
    }
  }
  for (const s of [-1, 1]) {
    const w = s < 0 ? x0 : x1;
    const q = w - s * 0.012;
    p.edge.edge([w, 0.011, c.z0], [w, 0.011, c.z1], [-s * 0.9, 0, 0], 0.6);
    p.edge.edge([q, 0.57, c.z0], [q, 0.57, c.z1], [0, 0.9, 0], 0.35);
    p.edge.edge([q, ST - 0.01, c.z0], [q, ST - 0.01, c.z1], [0, -0.7, 0], 0.5);
    p.edge.edge([q, H - 0.46, c.z0], [q, H - 0.46, c.z1], [0, -1.3, 0], 0.5);
    p.edge.edge([w - s * 0.32, H - 0.004, c.z0], [w - s * 0.32, H - 0.004, c.z1], [-s * 1.1, 0, 0], 0.35);
  }
  vault(p, "z", c.z0, c.z1, cx, half, 3.4, true);
  hangingSign(p, c.id, cx, 7.9, c.z0 + 1.6, 0, 5.0, 1.0);
  hangingSign(p, c.id, cx, 7.9, c.z1 - 1.6, 0, 5.0, 1.0);

  for (const t of COURT_TREES) {
    if (t.court !== c.id) continue;
    const { props } = p;
    props.add("box", t.x, 0.38, t.z, 1.6, 0.76, 1.6, WHITE);
    props.add("box", t.x, 0.05, t.z, 1.66, 0.1, 1.66, GOLD);
    props.add("box", t.x, 0.78, t.z, 1.68, 0.07, 1.68, OAK);
    props.add("box", t.x, 0.8, t.z, 1.3, 0.06, 1.3, SOIL);
    bedding(p, r, t.x, 0.84, t.z, 0.5, 0.5, 6);
    if (c.id === "fountain") palm(p, r, t.x, 0.8, t.z, 4.9);
    else tree(p, r, t.x, 0.8, t.z, 4.3, 1.8);
    shade(p, t.x, t.z, 1.6, 1.6);
  }
  for (const b of BENCHES) if (b.x > c.x0 && b.x < c.x1 && b.z > c.z0 && b.z < c.z1) bench(p, b.x, b.z, b.along);
  for (const d of DIRECTORIES) if (d.x > c.x0 && d.x < c.x1 && d.z > c.z0 && d.z < c.z1) directory(p, d.x, d.z, d.yaw);
  if (c.id === "fountain") fountain(p);
  if (c.id === "welcome") gifts(p);
  if (c.id === "park") petPark(p, r);
}

/** Curved bench of oak slats on a round base. */
function slatRing(k: Kit, x: number, y: number, z: number, r: number, depth: number, n: number) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const m = r - depth / 2;
    k.add("box", x + Math.cos(a) * m, y, z + Math.sin(a) * m, depth, 0.05, ((2 * Math.PI * r) / n) * 0.86, OAK, 0, -a);
  }
}

function fountain(p: ZoneParts) {
  const { x, z } = FOUNTAIN;
  const R = FOUNTAIN.r;
  const { props } = p;
  props.post(x, 0, z, R + 0.15, 0.12, GREEN);
  props.post(x, 0.1, z, R, 0.06, GOLD);
  // Turned stone basin with a slatted oak seat on top.
  props.add("ring", x, 0.1, z, R * 2, 0.44, R * 2, STONE);
  slatRing(props, x, 0.56, z, R + 0.03, 0.5, 72);
  props.post(x, 0.12, z, R - 0.35, 0.05, { c: "#4f9fae", m: "terrazzo", rough: 0.3, glow: 0.12 });
  props.post(x, 0.15, z, 0.55, 1.5, STONE);
  props.post(x, 0.15, z, 0.8, 0.35, STONE);
  props.post(x, 0.5, z, 0.66, 0.1, STONE);
  props.add("bowl", x, 1.15, z, 3.8, 0.72, 3.8, STONE);
  props.post(x, 1.5, z, 0.26, 1.2, STONE);
  props.post(x, 1.62, z, 0.36, 0.1, STONE);
  props.add("bowl", x, 2.58, z, 2.0, 0.5, 2.0, STONE);
  props.post(x, 3.0, z, 0.2, 0.6, GOLD);
  props.add("sph", x, 3.95, z, 0.75, 0.75, 0.75, { ...GOLD, glow: 0.3 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    props.add("sph", x + Math.cos(a) * (R - 0.9), 0.36, z + Math.sin(a) * (R - 0.9), 0.24, 0.16, 0.24, { c: "#dff6ff", glow: 2.4 });
  }
  shade(p, x, z, R * 1.35, R * 1.35);
  p.glow.floor(x - R * 1.7, x + R * 1.7, z - R * 1.7, z + R * 1.7, 0.018, null, "#8fdcff", 0.1);
}

/** Giant present stack with balloons, the photo spot of the welcome court. */
function gifts(p: ZoneParts) {
  const { x, z } = GIFTS;
  const { props } = p;
  props.post(x, 0, z, 2.3, 0.2, STONE);
  props.post(x, 0.2, z, 2.2, 0.05, GOLD);
  const boxes: [number, number, number, number, string, string, number][] = [
    [-0.55, 0, 0.35, 1.9, "#8f2a22", "#f1dfb8", 0.25],
    [1.05, 0, -0.55, 1.35, "#1f5a45", "#d9a75a", -0.3],
    [0.85, 0, 1.15, 0.95, "#2f4f86", "#f1dfb8", 0.6],
    [-1.2, 0, -1.1, 1.0, "#c98f2e", "#8f2a22", 0.1],
    [-0.45, 1.9, 0.3, 1.25, "#efe2c8", "#8f2a22", -0.2],
    [-0.4, 3.15, 0.3, 0.75, "#b8527c", "#f1dfb8", 0.4],
  ];
  for (const [dx, y, dz, s, c, rib, a] of boxes) {
    const f = props.frame;
    props.frame = new THREE.Matrix4().makeRotationY(a).setPosition(x + dx, 0.25 + y, z + dz);
    props.add("box", 0, s / 2, 0, s, s, s, { c, m: "fabric", rough: 0.62, edge: 0.015 });
    props.add("box", 0, s - 0.1, 0, s * 1.06, 0.22, s * 1.06, { c, m: "fabric", rough: 0.6, edge: 0.015 });
    const ribbon: Surf = { c: rib, m: "metal", rough: 0.35, glow: 0.04 };
    props.add("box", 0, s / 2 + 0.005, 0, s * 1.075, s * 1.02, s * 0.16, ribbon);
    props.add("box", 0, s / 2 + 0.005, 0, s * 0.16, s * 1.02, s * 1.075, ribbon);
    for (const t of [-1, 1]) props.add("torus", t * s * 0.13, s + s * 0.12, 0, s * 0.3, s * 0.22, s * 0.7, ribbon, 0, 0.3, t * 0.5);
    props.frame = f;
  }
  shade(p, x, z, 3.3, 3.3);
  p.glow.floor(x - 3.8, x + 3.8, z - 3.8, z + 3.8, 0.018, null, "#ffcf6a", 0.1);
}

function petPark(p: ZoneParts, r: () => number) {
  const { props } = p;
  const k = PARK;
  const cx = (k.x0 + k.x1) / 2;
  const picket: Surf = { c: "#f6f4ee", m: "wood", rough: 0.6, glow: 0.04 };
  p.lawn.floor(k.x0, k.x1, k.z0, k.z1, 0.03, [2.4, 2.4]);
  const fence = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.round(len / 0.32);
    const along = x0 === x1;
    for (const y of [0.32, 0.72]) props.add("box", (x0 + x1) / 2, y, (z0 + z1) / 2, along ? 0.05 : len, 0.07, along ? len : 0.05, picket);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      props.add("box", x0 + (x1 - x0) * t, 0.47, z0 + (z1 - z0) * t, along ? 0.035 : 0.13, 0.94, along ? 0.13 : 0.035, picket);
    }
  };
  fence(k.x0, k.z0, k.x0, k.z1);
  fence(k.x1, k.z0, k.x1, k.z1);
  for (const z of [k.z0, k.z1]) {
    fence(k.x0, z, cx - k.gate, z);
    fence(cx + k.gate, z, k.x1, z);
    for (const s of [-1, 1]) {
      props.add("box", cx + s * k.gate, 0.65, z, 0.16, 1.3, 0.16, GOLD);
      props.add("sph", cx + s * k.gate, 1.38, z, 0.24, 0.24, 0.24, { c: "#fff0c8", glow: 1.8 });
    }
  }
  for (const t of k.trees) tree(p, r, t.x, 0, t.z, 4.2, 1.7, "oak");
  for (const t of k.trees) shade(p, t.x, t.z, 1.6, 1.6, 0.5);
  // Kennels.
  k.houses.forEach((h, i) => {
    const c = i ? "#2fa79a" : "#e4572e";
    const f = props.frame;
    props.frame = new THREE.Matrix4().makeRotationY(h.yaw).setPosition(h.x, 0.03, h.z);
    props.add("box", 0, 0.45, 0, 1.15, 0.9, 1.3, { c: "#ead9b8", m: "wood", rough: 0.6 });
    props.add("box", 0, 0.36, 0.655, 0.5, 0.6, 0.03, { c: "#3a2a1c", rough: 1 });
    props.add("cyl", 0, 0.66, 0.655, 0.5, 0.03, 0.5, { c: "#3a2a1c", rough: 1 }, Math.PI / 2);
    for (const s of [-1, 1]) props.add("box", s * 0.36, 1.1, 0, 0.92, 0.08, 1.5, { c, rough: 0.6, glow: 0.12 }, 0, 0, -s * 0.62);
    props.frame = f;
    shade(p, h.x, h.z, 1.2, 1.2, 0.5);
  });
  // Agility course: jumps, tunnel, A-frame, hydrant, stepping stones.
  k.hoops.forEach((z, i) => {
    const c = ["#ff5b2e", "#ffc52e", "#4a86e8"][i % 3]!;
    props.add("torus", 153.4, 0.85, z, 1.2, 1.2, 1.6, { c, rough: 0.4, glow: 0.05 });
    for (const s of [-1, 1]) props.add("box", 153.4 + s * 0.68, 0.7, z, 0.08, 1.4, 0.08, WHITE);
    props.add("box", 153.4, 0.05, z, 1.6, 0.05, 0.4, WHITE);
  });
  for (let i = 0; i < 9; i++) props.add("torus", 153.4, 0.5, 32.4 + i * 0.3, 1.0, 1.0, 3.2, { c: i % 2 ? "#ffc52e" : "#4a86e8", rough: 0.6, glow: 0.2 });
  for (const s of [-1, 1]) props.add("box", k.frame.x, 0.46, k.frame.z + s * 0.6, 0.95, 0.07, 1.5, { c: s < 0 ? "#ffc52e" : "#ff5b2e", rough: 0.6, glow: 0.14 }, s * 0.68);
  props.post(k.hydrant.x, 0.03, k.hydrant.z, 0.18, 0.6, { c: "#d42a2a", rough: 0.35, glow: 0.12 });
  props.add("sph", k.hydrant.x, 0.66, k.hydrant.z, 0.38, 0.34, 0.38, { c: "#d42a2a", rough: 0.35, glow: 0.12 });
  props.add("cyl", k.hydrant.x, 0.42, k.hydrant.z, 0.16, 0.56, 0.16, GOLD, 0, 0, Math.PI / 2);
  for (let i = 0; i < 16; i++) props.add("cyl", 155.0 + Math.sin(i * 0.7) * 0.25, 0.04, 14.4 + i * 1.55, 0.75, 0.05, 0.62, STONE, 0, r());
  for (let i = 0; i < 26; i++) {
    const x = k.x0 + 0.4 + r() * (k.x1 - k.x0 - 0.8);
    const z = k.z0 + 0.4 + r() * (k.z1 - k.z0 - 0.8);
    p.leaf.add("flower", x, 0.02, z, 0.26 + r() * 0.12, [(r() - 0.5) * 0.4, 1, (r() - 0.5) * 0.4], [0, 1, 0], r() * 6.28);
    if (i % 4 === 0) props.add("sph", x + 0.5, 0.11, z + 0.3, 0.16, 0.16, 0.16, { c: BLOOM[i % 5]!, m: "fabric", rough: 0.8 });
  }
}

// ───────────────────────────── gate passage (between the entrance hall and the avenue) ─────────────────────────────

export function buildGate(p: ZoneParts) {
  const g = MALL.gate;
  const { kit } = p;
  const zc = (g.z0 + g.z1) / 2;
  const x1 = g.x1 - 0.3;
  p.floor.floor(g.x0, g.x1, g.z0, g.z1, 0, [6, 6], "#ffffff", 1, [g.x0, zc]);
  kit.span(g.x0, x1, 0, g.height, g.z0 - 0.2, g.z0, GREEN);
  kit.span(g.x0, x1, 0, g.height, g.z1, g.z1 + 0.2, GREEN);
  kit.span(g.x0, g.x1, g.height, g.height + 0.2, g.z0 - 0.2, g.z1 + 0.2, CEILING);
  // Three rings of light to walk through.
  for (let i = 0; i < 3; i++) {
    const x = g.x0 + 0.55 + i * 0.95;
    for (const s of [-1, 1]) {
      const z = s < 0 ? g.z0 : g.z1;
      kit.span(x - 0.14, x + 0.14, 0, g.height, z, z - s * 0.16, GOLD);
      kit.span(x - 0.05, x + 0.05, 0.1, g.height - 0.06, z - s * 0.16, z - s * 0.18, { c: "#ffd98a", glow: 2.4 });
    }
    kit.span(x - 0.14, x + 0.14, g.height - 0.16, g.height, g.z0, g.z1, GOLD);
    kit.span(x - 0.05, x + 0.05, g.height - 0.18, g.height - 0.16, g.z0 + 0.1, g.z1 - 0.1, { c: "#ffd98a", glow: 2.4 });
  }
  for (const s of [-1, 1]) p.glow.floor(g.x0 - 1, g.x1 + 2, zc + s * 2.2 - 2.4, zc + s * 2.2 + 2.4, 0.016, null, "#ffcf6a", 0.14);
}
