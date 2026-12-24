/** The twelve outfits of the wardrobe (lib/club/wardrobe.ts), each cut for a woman and for a man. */
import * as THREE from "three";
import type { Look } from "@/lib/club/wardrobe";
import { armShell, hand, Head, legShell, shoe, SIDES, SKIRT, torso, type ShoeStyle, type Side } from "./body";
import { J, LEG_X, SHOULDER_X, type Build } from "./rig";
import { clamp01, dice, mix, place, Shell, smooth, type Follow, type Paint, type Ring, type Sculpt, type V3 } from "./sculpt";

const { PI, sin, cos, abs, exp, max, min } = Math;

export interface Fitting {
  s: Sculpt;
  b: Build;
  h: Head;
  look: Look;
  tint: string;
  /** Skin, or the surface of a shop-window figure. */
  skin: Paint;
}

/** The same colour darker (< 1) or lighter (> 1). */
export const tone = (c: string, k: number): string => {
  const x = new THREE.Color(c);
  if (k <= 1) x.multiplyScalar(k);
  else x.lerp(new THREE.Color("#ffffff"), k - 1);
  return `#${x.getHexString()}`;
};
const isRed = (c: string) => {
  const hsl = { h: 0, s: 0, l: 0 };
  new THREE.Color(c).getHSL(hsl);
  return hsl.s > 0.25 && (hsl.h < 0.09 || hsl.h > 0.86);
};
export const GOLD: Paint = { c: "#e8b550", rough: 0.24, metal: 1 };
export const SILVER: Paint = { c: "#d6dade", rough: 0.22, metal: 1 };
const WHITE: Paint = { c: "#f6f2ea", rough: 0.7 };
const RUBBER: Paint = { c: "#f1ece2", rough: 0.6 };

// ───────────────────────── parts most outfits share ─────────────────────────

const skinOf = (f: Fitting): Paint => f.skin;

/** Bare forearms or whole arms, and the hands. `from`/`to`: what the sleeve leaves free. */
function arms(f: Fitting, bareTo: number, glove?: Paint, fat = 0): void {
  for (const side of SIDES) {
    armShell(f.b, side, 0).skin(f.s, skinOf(f), { y0: 0.738, y1: bareTo, nu: 16, nv: bareTo > 0.95 ? 14 : 5 });
    hand(f.s, f.b, side, glove ?? skinOf(f), fat);
    if (glove) armShell(f.b, side, 0.0025).skin(f.s, glove, { y0: 0.735, y1: 0.8, nu: 16, nv: 3 });
  }
}
const folds = (at: number, wide: number, n: number, deep: number) => (_a: number, y: number) => deep * sin(y * n + _a * 1.5) * exp(-(((y - at) / wide) ** 2));

function sleeves(f: Fitting, paint: Paint, grow: number | ((y: number) => number), to: number, o: { cell?: (iu: number, iv: number, nu: number, nv: number) => Paint | null; ripple?: (a: number, y: number) => number; nu?: number; nv?: number } = {}): Record<Side, Shell> {
  const make = (side: Side) => {
    const sh = armShell(f.b, side, grow, { ripple: o.ripple ?? folds(0.95, 0.05, 110, 0.0024) });
    sh.skin(f.s, paint, { y0: to, nu: o.nu ?? 20, nv: o.nv ?? 26, cell: o.cell });
    // The dark inside of the cuff.
    sh.skin(f.s, { c: tone(paint.c, 0.35), rough: 0.95 }, { y0: to, y1: to + 0.03, off: -0.005, nu: 14, nv: 1 });
    return sh;
  };
  return { [-1]: make(-1), 1: make(1) } as Record<Side, Shell>;
}

function trousers(f: Fitting, paint: Paint, grow: number | ((y: number) => number), to: number, o: { ripple?: (a: number, y: number) => number; more?: readonly Ring[] } = {}): Record<Side, Shell> {
  const g = typeof grow === "number" ? grow : grow(0.84);
  const w = f.b === "woman" ? 0.003 : 0;
  // Hips as one piece that divides into the legs, tucked in at the top so nothing shows through a jacket.
  new Shell([
    { y: 0.758, rx: 0.166 + g, rz: 0.103 + g + w }, { y: 0.8, rx: 0.17 + g, rz: 0.1145 + g + w }, { y: 0.85, rx: 0.16 + g + w, rz: 0.12 + g + w }, { y: 0.9, rx: 0.153 + g, rz: 0.118 + g }, { y: 0.945, rx: 0.13 + g * 0.6, rz: 0.1 + g * 0.6 },
  ], J.hips, (a, y) => -0.012 * smooth(0.8, 0.76, y) * exp(-((sin(a) / 0.24) ** 2))).skin(f.s, paint, {
    nv: 14,
    nu: 48,
    // Towards the bottom it is lit like the two legs it lies on, so no edge is seen between them.
    face(x, y, z, n) {
      const k = smooth(0.875, 0.8, y);
      const leg = ((x - Math.sign(x) * LEG_X) / 0.085) * smooth(0, 0.035, abs(x));
      n[0] = mix(n[0], leg, k);
      n[1] *= 1 - k;
      n[2] = mix(n[2], Math.sign(z) * Math.sqrt(max(0.05, 1 - min(1, leg * leg))), k);
    },
  });
  f.s.ball([0, 0.776, 0], [0.05 + g, 0.016, 0.072 + g], paint, J.hips, { nu: 14, nv: 6 });
  const make = (side: Side) => {
    const sh = legShell(f.b, side, grow, { ripple: o.ripple ?? folds(to + 0.03, 0.035, 170, 0.0028), more: o.more });
    sh.skin(f.s, paint, { y0: to, y1: 0.868, nu: 22, nv: 28 });
    sh.skin(f.s, { c: tone(paint.c, 0.35), rough: 0.95 }, { y0: to, y1: to + 0.03, off: -0.005, nu: 14, nv: 1 });
    return sh;
  };
  return { [-1]: make(-1), 1: make(1) } as Record<Side, Shell>;
}
const shins = (f: Fitting, paint: Paint, to: number, off = 0) => SIDES.forEach((side) => legShell(f.b, side, off).skin(f.s, paint, { y0: 0.1, y1: to, nu: 16, nv: to > 0.3 ? 12 : 4 }));
const shoes = (f: Fitting, o: ShoeStyle) => SIDES.forEach((side) => shoe(f.s, f.b, side, o));

/** Knitted hem or cuff: thin ribs in two shades. */
const ribs = (c: string) => (iu: number): Paint => ({ c: iu % 2 ? c : tone(c, 0.72), rough: 0.9 });

const NECK_Y = 1.243;
/** Collar around the neck, open at the front by `open` (angle). fold = turned down, stand = upright. */
function collar(f: Fitting, paint: Paint, o: { open: number; kind: "fold" | "stand"; high?: number; wide?: number; trim?: Paint }): void {
  const r = (f.b === "man" ? 0.092 : 0.077) + (o.wide ?? 0);
  const high = o.high ?? 0.04;
  const profile: [number, number][] = o.kind === "stand"
    ? [[-0.004, 0], [0, high * 0.5], [0.001, high], [0.007, high + 0.002], [0.009, high * 0.5], [0.012, 0]]
    : [[0, 0], [-0.002, high], [0.005, high + 0.005], [0.014, high * 0.62], [0.031, 0.0], [0.029, -0.004]];
  const at = (a: number, k: number, add = 0): V3 => {
    const [dr, dy] = profile[k]!;
    const front = smooth(1.5, 0.2, abs(a));
    // Points of a turned-down collar reach down at the front.
    const drop = o.kind === "fold" && k >= 3 ? front * (k === 3 ? 0.004 : 0.014) : 0;
    const q = r + dr + add;
    return [sin(a) * q, NECK_Y + dy - drop - front * 0.01, -cos(a) * q * 0.95 + 0.002 - (k >= 4 ? front * 0.014 : 0)];
  };
  f.s.grid(f.s.seg(30, 12), profile.length - 1, (u, v) => at(mix(o.open, PI * 2 - o.open, u) - (u > 0.5 ? PI * 2 : 0), Math.round(v * (profile.length - 1))), { paint, follow: J.chest });
  if (o.trim) {
    const line = (k: number): V3[] => Array.from({ length: 17 }, (_, i) => at(mix(o.open, PI * 2 - o.open, i / 16) - (i > 8 ? PI * 2 : 0), k, 0.002));
    f.s.cord(line(o.kind === "stand" ? 3 : 4), 0.0035, o.trim, J.chest, { nv: 30, nu: 5 });
  }
}

/** Our paw: one pad and four toes, laid on a surface. */
export function paw(s: Sculpt, sh: Shell, a: number, y: number, k: number, paint: Paint, off = 0.003): void {
  const r = 0.17;
  sh.stud(s, a, y - k * 0.22, k * 0.36, paint, { off, high: 0.22, nu: 14 });
  sh.stud(s, a - (k * 0.24) / r, y - k * 0.36, k * 0.21, paint, { off, high: 0.3, nu: 10 });
  sh.stud(s, a + (k * 0.24) / r, y - k * 0.36, k * 0.21, paint, { off, high: 0.3, nu: 10 });
  for (const [x, dy, q] of [[-0.52, 0.12, 0.17], [-0.2, 0.42, 0.19], [0.2, 0.42, 0.19], [0.52, 0.12, 0.17]] as const) sh.stud(s, a + (x * k) / r, y + dy * k, q * k, paint, { off, high: 0.4, nu: 10 });
}

/** The paw on a flat (or slightly curved) plate; `m` as given by Shell.pin. */
function pawOn(s: Sculpt, m: THREE.Matrix4, k: number, paint: Paint, curve = 0): void {
  for (const [x, y, rx, ry] of [[0, -0.2, 0.36, 0.3], [-0.24, -0.34, 0.2, 0.18], [0.24, -0.34, 0.2, 0.18], [-0.54, 0.12, 0.15, 0.2], [-0.2, 0.42, 0.17, 0.22], [0.2, 0.42, 0.17, 0.22], [0.54, 0.12, 0.15, 0.2]] as const) {
    s.ball([0, 0, 0], [rx * k, ry * k, 0.0035], paint, J.chest, { nu: 12, nv: 7, m: m.clone().multiply(place(x * k, y * k, 0.001 - curve * (x * k) ** 2)) });
  }
}

/** Jacket or coat that opens at the front by `gap` (angle, by height); returns its surface for pockets and buttons. */
function coat(f: Fitting, paint: Paint, grow: (y: number) => number, hem: number, gap: (y: number) => number, o: { edge?: Paint; more?: readonly Ring[]; follow?: Follow; nv?: number; top?: number; cell?: (iu: number, iv: number, nu: number, nv: number) => Paint | null; ripple?: (a: number, y: number) => number } = {}): Shell {
  const sh = torso(f.b, grow, { from: o.more ? 0.845 : 0, more: o.more, follow: o.follow, ripple: o.ripple });
  const top = o.top ?? 1.262;
  sh.skin(f.s, paint, { y0: hem, y1: top, from: gap, to: (y) => PI * 2 - gap(y), nu: 40, nv: o.nv ?? 24, cell: o.cell });
  sh.skin(f.s, { c: tone(paint.c, 0.4), rough: 0.95 }, { y0: hem, y1: top, off: -0.0045, from: gap, to: (y) => PI * 2 - gap(y), nu: 28, nv: 12 });
  if (o.edge) for (const side of SIDES) {
    const line = Array.from({ length: 9 }, (_, i): [number, number] => {
      const y = mix(hem + 0.002, top - 0.012, i / 8);
      return [side * gap(y), y];
    });
    sh.strip(f.s, line, 0.012, 0.0045, o.edge, { nv: 26 });
  }
  return sh;
}

/** A hood lying on the shoulders. */
function hood(f: Fitting, paint: Paint, k = 1): void {
  const r = f.b === "man" ? 1 : 0.86;
  const pts: V3[] = [[0, 1.195, -0.15 * r], [0.066 * r, 1.236, -0.118 * r], [0.122 * r, 1.272, -0.02], [0.098 * r, 1.296, 0.085], [0, 1.302, 0.122], [-0.098 * r, 1.296, 0.085], [-0.122 * r, 1.272, -0.02], [-0.066 * r, 1.236, -0.118 * r]];
  f.s.cord(pts, (t) => 0.0085 + 0.0195 * k * (0.5 - 0.5 * cos(t * PI * 2)) ** 1.4, paint, J.chest, { loop: true, nv: 40, nu: 10 });
  f.s.ball([0, 1.215, 0.138], [0.118 * r, 0.092, 0.052], paint, J.chest, { nu: 20, nv: 12, warp: (p) => {
    p[0] *= 1 - 0.45 * smooth(0.02, -0.09, p[1]);
    p[2] += 0.02 * smooth(0.02, 0.08, p[1]) + 0.006 * sin(p[0] * 60) * smooth(-0.05, 0.05, p[1]);
  } });
  f.s.ball([0, 1.292, 0.088], [0.07 * r, 0.022, 0.026], { c: tone(paint.c, 0.35), rough: 0.95 }, J.chest, { nu: 12, nv: 6 });
}

function belt(f: Fitting, y: number, grow: number, paint: Paint, buckle: Paint, high = 0.034): Shell {
  const sh = torso(f.b, grow);
  sh.band(f.s, y - high / 2, y + high / 2, 0.006, paint);
  const p = sh.at(0, y, 0.008);
  f.s.ball(p, [0.024, 0.02, 0.006], buckle, J.hips, { square: 0.35, nu: 16, nv: 8 });
  f.s.ball([p[0], p[1], p[2] - 0.004], [0.014, 0.011, 0.004], paint, J.hips, { square: 0.35, nu: 12, nv: 6 });
  return sh;
}
const spread = (n: number, a: number, b: number) => Array.from({ length: n }, (_, i) => mix(a, b, n === 1 ? 0.5 : i / (n - 1)));

/** Sequins: every little plate catches the light its own way. */
const sequins = (c: string, seed: number, k = 1) => {
  const rnd = dice(seed);
  return (): Paint => {
    const t = rnd();
    return { c: tone(c, 0.9 + 0.16 * rnd() * k), metal: 0.85, rough: 0.2 + 0.24 * rnd(), glow: t > 0.95 ? 0.35 : 0 };
  };
};

// ───────────────────────── evening wear ─────────────────────────

interface Evening {
  cloth: Paint;
  satin: Paint;
  shirt: Paint;
  accent: Paint;
  metal: Paint;
  leg: Paint;
  shoe: Paint;
  sparkle?: () => () => Paint;
}

/** Tailcoat with satin lapels, waistcoat, white cuffs and a bow tie. */
function tailcoat(f: Fitting, o: Evening): Shell {
  const { s, b } = f;
  const legs = trousers(f, o.leg, (y) => 0.008 + 0.006 * smooth(0.5, 0.1, y), 0.088);
  for (const side of SIDES) legs[side].strip(s, [[side * 1.57, 0.1], [side * 1.57, 0.45], [side * 1.57, 0.85]], 0.014, 0.002, o.satin, { nv: 16 });
  shoes(f, { upper: o.shoe, sole: { c: "#141210", rough: 0.5 }, thick: 0.014, broad: 0.15, laces: { c: tone(o.shoe.c, 0.7), rough: 0.6 } });
  const shirt = torso(b, 0.006);
  shirt.skin(s, o.shirt, { y0: 0.95, y1: 1.262, nv: 18, nu: 48, cell: (iu, _iv, nu) => (abs(iu / nu - 0.5) < 0.12 && iu % 2 ? { ...o.shirt, c: tone(o.shirt.c, 0.86) } : null) });
  for (const y of [1.13, 1.18]) shirt.stud(s, 0, y, 0.0065, o.metal);
  // Waistcoat
  const vest = torso(b, 0.011);
  vest.skin(s, o.accent, { y0: 0.93, y1: (a) => 1.075 + 0.16 * smooth(0.02, 0.75, abs(a)), nv: 12, nu: 44 });
  for (const y of [0.97, 1.01, 1.05]) vest.stud(s, 0.02, y, 0.0068, o.metal);
  collar(f, o.shirt, { kind: "stand", open: 0.14, high: 0.042, wide: -0.003 });
  bow(f, o.accent, 1);
  const gap = (y: number) => 0.09 + 0.34 * smooth(1.0, 1.2, y) + 0.4 * smooth(1.0, 0.9, y);
  const sh = coat(f, o.cloth, (y) => 0.019 + 0.004 * smooth(1.05, 1.2, y), 0.905, gap, { cell: o.sparkle?.(), nv: o.sparkle ? 40 : 24 });
  // Lapels: broad at the chest, thin at the button.
  for (const side of SIDES) {
    sh.patch(s, (u, v) => {
      const y = mix(1.0, 1.262, v);
      const w = 0.05 + 0.4 * sin(clamp01(v * 1.12) * PI * 0.62) * (1 - 0.35 * smooth(0.8, 1, v));
      return [side * (gap(y) - 0.02 + u * w), y];
    }, 0.0065, o.satin, { nu: 5, nv: 18, lift: (u) => 0.003 * sin(u * PI) });
    sh.stud(s, side * (gap(0.99) + 0.12), 0.985, 0.009, o.metal);
  }
  collar(f, o.satin, { kind: "fold", open: 0.86, high: 0.034, wide: 0.007 });
  // Pocket square
  sh.patch(s, (u, v) => [-0.82 + u * 0.24, 1.12 + v * (0.026 + 0.01 * sin(u * PI * 3))], 0.007, o.accent, { nu: 8, nv: 2 });
  // Tails
  const waist = torso(b, 0.019).at(PI, 0.93);
  for (const side of SIDES) {
    const tail = new Shell([
      { y: 0.96, rx: 0.172, rz: waist[2] }, { y: 0.84, rx: 0.176, rz: 0.142 }, { y: 0.66, rx: 0.17, rz: 0.158 }, { y: 0.47, rx: 0.15, rz: 0.17 },
    ], SKIRT(0.55), (a, y) => 0.004 * sin(a * 9) * smooth(0.9, 0.6, y));
    const cut = (y: number) => mix(0.62, 1.25, smooth(0.47, 0.93, y));
    tail.skin(s, o.cloth, { from: (y) => side * (PI - cut(y)), to: side * (PI - 0.03), nu: 12, nv: 16, cell: o.sparkle?.() });
    tail.skin(s, o.satin, { from: (y) => side * (PI - cut(y)), to: side * (PI - 0.03), nu: 8, nv: 10, off: -0.005 });
    tail.stud(s, side * (PI - 0.2), 0.925, 0.009, o.metal);
  }
  const arm = sleeves(f, o.cloth, 0.012, 0.785, { cell: o.sparkle?.(), nu: o.sparkle ? 26 : 20 });
  for (const side of SIDES) {
    arm[side].band(s, 0.758, 0.792, -0.0035, o.shirt, { nu: 20 });
    arm[side].stud(s, side * 1.9, 0.774, 0.007, o.metal);
  }
  arms(f, 0.79);
  return sh;
}

function bow(f: Fitting, paint: Paint, k: number): void {
  const z = f.b === "man" ? -0.108 : -0.09;
  for (const side of SIDES) f.s.ball([side * 0.03 * k, 1.238, z], [0.028 * k, 0.0185 * k, 0.0105], paint, J.chest, { nu: 14, nv: 10, square: 0.7, warp: (p) => {
    const t = clamp01((p[0] * side) / (0.028 * k) * 0.5 + 0.5);
    p[1] *= 0.42 + 0.72 * t;
    p[2] += 0.003 * sin(p[1] * 260) * t;
  } });
  f.s.ball([0, 1.238, z - 0.005], [0.0095 * k, 0.0115 * k, 0.01], paint, J.chest, { nu: 10, nv: 8, square: 0.6 });
}

function necklace(f: Fitting, metal: Paint, gem: Paint, big = 1): void {
  const sh = torso(f.b, 0.003);
  const line = (y: number): [number, number][] => [[-1.5, 1.262], [-0.8, 1.245], [-0.3, y + 0.014], [0, y], [0.3, y + 0.014], [0.8, 1.245], [1.5, 1.262]];
  sh.strip(f.s, line(1.2), 0.0055, 0.003, metal, { nv: 40 });
  for (const a of spread(big > 1 ? 9 : 5, -0.55, 0.55)) sh.stud(f.s, a, 1.2 + 0.028 * (a / 0.55) ** 2, 0.0068 * big * (1 - 0.35 * abs(a)), gem, { off: 0.006, high: 0.8 });
  sh.stud(f.s, 0, 1.184, 0.0115 * big, metal, { off: 0.003 });
  sh.stud(f.s, 0, 1.184, 0.0085 * big, gem, { off: 0.0075, high: 0.8 });
}

/** Floor-length gown. `wide`: 0 = slim evening gown, 1 = ball gown. */
function gown(f: Fitting, o: { cloth: Paint; bodice?: () => () => Paint; wide: number; hem?: Paint; gloves: Paint; metal: Paint; gem: Paint; panel?: Paint; sparkle?: number; straps?: boolean }): Shell {
  const { s, b } = f;
  const skin = skinOf(f);
  torso(b, 0).skin(s, skin, { y0: 1.08, y1: 1.3, nv: 12 });
  const w = o.wide;
  const rings: Ring[] = [
    { y: 0.985, rx: 0.126, rz: 0.105 }, { y: 0.93, rx: mix(0.146, 0.19, w), rz: mix(0.125, 0.172, w) }, { y: 0.84, rx: mix(0.167, 0.262, w), rz: mix(0.145, 0.245, w), z: 0.006 },
    { y: 0.62, rx: mix(0.172, 0.335, w), rz: mix(0.165, 0.32, w), z: 0.014 }, { y: 0.32, rx: mix(0.212, 0.378, w), rz: mix(0.212, 0.366, w), z: 0.028 }, { y: 0.02, rx: mix(0.292, 0.405, w), rz: mix(0.305, 0.4, w), z: 0.05 },
  ];
  const pleats = w > 0.5 ? 18 : 13;
  const skirt = new Shell(rings, SKIRT(mix(0.62, 0.42, w)), (a, y) => {
    const k = smooth(0.96, 0.4, y);
    return k * (0.0125 * sin(a * pleats + sin(y * 6) * 0.5) + 0.005 * sin(a * (pleats * 2 + 3) + y * 7));
  });
  const shade = (_x: number, y: number, _z: number, c: [number, number, number]) => {
    const k = 0.86 + 0.14 * smooth(0, 0.5, y);
    c[0] *= k; c[1] *= k; c[2] *= k;
  };
  skirt.skin(s, o.cloth, { nu: 84, nv: 26, dye: shade });
  // Crystals, close together at the waist and scattered further down
  const rnd = dice(11);
  for (let i = s.seg(o.sparkle ?? 0, 0); i > 0; i--) {
    const y = 0.965 - 0.86 * rnd() ** 1.7;
    skirt.stud(s, mix(-PI, PI, rnd()), y, 0.0032 + 0.0028 * rnd(), { c: tone(o.metal.c, 1.3), rough: 0.1, metal: 0.6, glow: rnd() > 0.6 ? 0.7 : 0.1 }, { off: 0.002, high: 0.8, nu: 5 });
  }
  skirt.skin(s, { c: tone(o.cloth.c, 0.45), rough: 0.9 }, { off: -0.03, nu: 36, nv: 6, y1: 0.45 });
  if (o.hem) {
    skirt.band(s, 0.025, 0.08, 0.013, o.hem, { nu: 108 });
    if (w > 0.5) skirt.band(s, 0.108, 0.124, 0.013, o.hem, { nu: 108 });
  }
  if (o.panel) {
    // Underskirt showing at the front, framed in metal.
    const edge = (y: number) => mix(0.12, 0.44, smooth(0.95, 0.1, y));
    // With fewer points the skirt's folds are rougher: the panel lies a little higher.
    const lift = 0.03 * max(0, 1 - s.q);
    skirt.patch(s, (u, v) => {
      const y = mix(0.03, 0.955, v);
      return [mix(-1, 1, u) * edge(y), y];
    }, 0.009 + lift, o.panel, { nu: 30, nv: 28 });
    for (const side of SIDES) skirt.strip(s, spread(9, 0.04, 0.96).map((y): [number, number] => [side * edge(y), y]), 0.017, 0.0135 + lift, o.metal, { nv: 40 });
    for (const y of spread(5, 0.2, 0.84)) skirt.stud(s, 0, y, 0.011, o.metal, { off: 0.011 + lift });
  }
  // Bodice with a heart-shaped neckline
  const bod = torso(b, 0.006);
  const neck = (a: number) => {
    const r = abs(a);
    return 1.15 + 0.014 * sin(clamp01(r / 0.9) * PI) - 0.02 * smooth(1, 2.6, r);
  };
  bod.skin(s, o.cloth, { y0: 0.965, y1: neck, nu: o.bodice ? 60 : 44, nv: o.bodice ? 22 : 14, cell: o.bodice?.() });
  bod.strip(s, spread(33, -PI, PI).map((a): [number, number] => [a, neck(a) - 0.002]), 0.007, 0.004, o.metal, { nv: 60 });
  bod.band(s, 0.968, 0.996, 0.005, o.metal, { nu: 40, tilt: (a) => -0.022 * smooth(0.9, 0, abs(a)) });
  bod.stud(s, 0, 0.962, 0.013, o.gem, { off: 0.008, high: 0.7 });
  if (o.straps) for (const side of SIDES) bod.strip(s, [[side * 0.62, 1.16], [side * 0.85, 1.215], [side * 1.4, 1.238], [side * 2.3, 1.21], [side * 2.55, 1.13]], 0.014, 0.004, o.cloth, { nv: 24 });
  // Long gloves
  for (const side of SIDES) {
    const g = armShell(b, side, 0.003);
    g.skin(s, o.gloves, { y0: 0.74, y1: 1.0, nu: 16, nv: 14 });
    g.band(s, 0.99, 1.004, 0.0045, o.metal, { nu: 18 });
  }
  arms(f, 1.262, o.gloves);
  necklace(f, o.metal, o.gem);
  shoes(f, { upper: o.metal, sole: o.metal, thick: 0.01, broad: 0.1, heel: 0.03, open: skin });
  shins(f, skin, 0.3);
  return bod;
}

/** Epaulette with a fringe. */
function epaulettes(f: Fitting, metal: Paint, y = 1.25, k = 1): void {
  for (const side of SIDES) {
    const follow: Follow = () => [J.chest, 0.45, side < 0 ? J.armL : J.armR, 0.55];
    const x = side * (SHOULDER_X[f.b] + 0.002);
    f.s.ball([x, y + 0.012, 0], [0.066 * k, 0.013, 0.062 * k], metal, follow, { nu: 20, nv: 8, m: place(0, 0, 0, 0, 0, side * -0.3) });
    f.s.cord(spread(12, 0, 1).map((t): V3 => {
      const a = t * PI * 2;
      return [x + sin(a) * 0.06 * k, y + 0.013 - sin(a) * side * 0.018, cos(a) * 0.057 * k];
    }).slice(0, 11), 0.0062, metal, follow, { loop: true, nv: 26, nu: 6 });
    for (let i = 0; i < 15; i++) {
      const a = mix(-0.15, PI + 0.15, i / 14);
      const [px, pz] = [x + side * sin(a) * 0.063 * k, cos(a) * 0.06 * k];
      const top = y + 0.012 - sin(a) * 0.019;
      f.s.cord([[px, top, pz], [px + side * 0.005, top - 0.024, pz * 1.03], [px + side * 0.004, top - 0.048, pz * 1.03]], 0.0047, metal, follow, { nu: 5, nv: 4 });
    }
  }
}

function star(points: number, r: number, inner: number): THREE.Shape {
  const sh = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const [a, q] = [(i / (points * 2)) * PI * 2 + PI / 2, i % 2 ? inner : r];
    if (i) sh.lineTo(cos(a) * q, sin(a) * q);
    else sh.moveTo(cos(a) * q, sin(a) * q);
  }
  sh.closePath();
  return sh;
}

/** Sash from the right shoulder to the left hip, all the way around. */
function sash(f: Fitting, paint: Paint, trim: Paint, grow: number, low = 0.9): void {
  const sh = torso(f.b, grow);
  const front: [number, number][] = [[1.25, 1.243], [0.85, 1.2], [0.35, 1.115], [-0.25, 1.02], [-0.85, low + 0.04], [-1.45, low]];
  const rear: [number, number][] = [[1.25, 1.243], [1.7, 1.225], [2.3, 1.15], [2.95, 1.05], [3.7, low + 0.06], [4.83, low]];
  for (const line of [front, rear]) {
    sh.strip(f.s, line, 0.058, 0.006, paint, { nv: 26 });
    for (const side of SIDES) sh.strip(f.s, line.map(([a, y], i): [number, number] => {
      const [p, q] = [line[Math.max(0, i - 1)]!, line[Math.min(line.length - 1, i + 1)]!];
      const [da, dy] = [(q[0] - p[0]) * 0.15, q[1] - p[1]];
      const l = Math.hypot(da, dy) || 1;
      return [a + ((dy / l) * 0.026 * side) / 0.15, y - (da / l) * 0.026 * side];
    }), 0.007, 0.0085, trim, { nv: 26 });
  }
  const p = sh.pin(-1.3, low + 0.012, 0.012);
  f.s.cut(star(8, 0.03, 0.014), 0.008, trim, J.hips, { m: p, curve: 2 });
}

// ───────────────────────── the outfits ─────────────────────────

const OUTFITS: Record<string, (f: Fitting) => void> = {
  classic(f) {
    const { s, b, tint } = f;
    const cloth: Paint = { c: tint, rough: 0.72 };
    const dark = tone(tint, 0.62);
    trousers(f, { c: b === "man" ? "#2d3138" : "#e4dac8", rough: 0.85 }, (y) => 0.007 + 0.004 * smooth(0.5, 0.1, y), 0.1);
    shoes(f, b === "man" ? { upper: { c: "#f3efe7", rough: 0.5 }, sole: { c: "#d8a86a", rough: 0.7 }, laces: WHITE, broad: 0.7 } : { upper: { c: "#7a4326", rough: 0.32 }, sole: { c: "#3a2115", rough: 0.6 }, thick: 0.016, broad: 0.35 });
    shins(f, b === "man" ? WHITE : skinOf(f), 0.14, 0.003);
    torso(b, 0.005).skin(s, { c: "#f4eee2", rough: 0.85 }, { y0: 0.9, y1: 1.268, nv: 18 });
    torso(b, 0.0055).band(s, 1.252, 1.272, 0.004, { c: "#e9e1d2", rough: 0.9 });
    const gap = (y: number) => 0.075 + 0.36 * smooth(1.02, 1.24, y);
    const sh = coat(f, cloth, (y) => 0.017 + 0.007 * smooth(1.0, 0.92, y), 0.885, gap, { edge: { c: "#c9b27e", rough: 0.3, metal: 0.9 } });
    sh.band(s, 0.87, 0.915, 0.005, { c: dark, rough: 0.9 }, { nu: 72, cell: ribs(dark) });
    collar(f, { c: dark, rough: 0.8 }, { kind: "fold", open: 0.42, high: 0.034, wide: 0.004 });
    const arm = sleeves(f, cloth, 0.012, 0.77);
    for (const side of SIDES) {
      arm[side].band(s, 0.762, 0.798, 0.003, { c: dark, rough: 0.9 }, { nu: 40, cell: ribs(dark) });
      sh.strip(s, [[side * 0.62, 0.95], [side * 0.82, 1.03]], 0.013, 0.004, { c: dark, rough: 0.7 });
    }
    paw(s, sh, -0.72, 1.135, 0.017, { c: "#f4eee2", rough: 0.6 }, 0.0025);
    arms(f, 0.8);
  },

  hoodie(f) {
    const { s, b, tint } = f;
    const cloth: Paint = { c: tint, rough: 0.92 };
    const dark = tone(tint, 0.7);
    const jeans: Paint = { c: "#3d5b82", rough: 0.88 };
    const legs = trousers(f, jeans, (y) => 0.012 + 0.006 * smooth(0.6, 0.1, y), 0.12);
    for (const side of SIDES) {
      legs[side].band(s, 0.112, 0.152, 0.005, { c: "#86a2c4", rough: 0.9 }, { nu: 22 });
      legs[side].strip(s, [[side * 1.57, 0.15], [side * 1.57, 0.5], [side * 1.57, 0.84]], 0.004, 0.002, { c: "#c98f45", rough: 0.7 });
    }
    shins(f, WHITE, 0.16, 0.005);
    shoes(f, { upper: { c: "#23262b", rough: 0.7 }, sole: RUBBER, toe: RUBBER, laces: WHITE, shaft: 0.045, shaftWide: 0.002, thick: 0.026, broad: 0.75 });
    const sh = torso(b, (y) => 0.03 + 0.012 * smooth(1.0, 0.9, y), { ripple: (a, y) => 0.004 * sin(y * 70 + sin(a * 2) * 2) * smooth(0.98, 0.9, y) });
    sh.skin(s, cloth, { y0: 0.87, y1: 1.262, nu: 36, nv: 24 });
    sh.band(s, 0.858, 0.9, 0.003, { c: dark, rough: 0.92 }, { nu: 80, cell: ribs(dark) });
    // Kangaroo pocket
    sh.patch(s, (u, v) => [mix(-1, 1, u) * (0.82 - 0.36 * smooth(0.25, 1, v)), mix(0.915, 1.035, v)], 0.008, cloth, { nu: 14, nv: 8 });
    for (const side of SIDES) sh.strip(s, [[side * 0.79, 0.945], [side * 0.62, 0.99], [side * 0.46, 1.034]], 0.007, 0.0095, { c: dark, rough: 0.9 });
    hood(f, cloth);
    for (const side of SIDES) {
      const [x, z] = [side * 0.04, b === "man" ? -0.158 : -0.15];
      s.cord([[x, 1.222, z + 0.01], [x * 1.05, 1.17, z - 0.006], [x * 0.95, 1.115 - side * 0.008, z - 0.007]], 0.0036, WHITE, J.chest, { nu: 6, nv: 8 });
      s.cord([[x * 0.95, 1.117 - side * 0.008, z - 0.007], [x * 0.95, 1.1 - side * 0.008, z - 0.007]], 0.0046, SILVER, J.chest, { nu: 6, nv: 2 });
    }
    paw(s, sh, 0, 1.09, 0.04, { c: "#fbf5ea", rough: 0.8 });
    const arm = sleeves(f, cloth, (y) => 0.021 - 0.016 * smooth(0.82, 0.785, y), 0.782, { ripple: (a, y) => folds(0.95, 0.06, 95, 0.0036)(a, y) + 0.003 * sin(y * 150) * smooth(0.86, 0.8, y) });
    for (const side of SIDES) arm[side].band(s, 0.752, 0.795, 0.003, { c: dark, rough: 0.92 }, { nu: 40, cell: ribs(dark) });
    arms(f, 0.8);
  },

  sport(f) {
    const { s, b, tint } = f;
    const cloth: Paint = { c: tint, rough: 0.48 };
    const white: Paint = { c: "#fbf8f2", rough: 0.5 };
    const dark: Paint = { c: "#1d2128", rough: 0.5 };
    const legs = trousers(f, dark, (y) => 0.012 - 0.004 * smooth(0.5, 0.1, y), 0.1);
    const sh = torso(b, 0.018);
    sh.skin(s, cloth, { y0: 0.885, y1: 1.262, nu: 40, nv: 24 });
    // Yoke in the dark colour with two lines under it, meeting in a point at the front.
    const chevron = (a: number) => 1.135 - 0.05 * Math.max(0, cos(a)) ** 2;
    sh.skin(s, dark, { y0: (a) => chevron(a), y1: 1.262, off: 0.0022, nu: 48, nv: 12 });
    for (const d of [0.012, 0.034]) sh.strip(s, spread(41, -PI, PI).map((a): [number, number] => [a, chevron(a) - d]), 0.011, 0.0028, white, { nv: 80 });
    sh.band(s, 0.872, 0.905, 0.003, { c: dark.c, rough: 0.9 }, { nu: 64, cell: ribs(dark.c) });
    sh.strip(s, [[0, 0.905], [0, 1.08], [0, 1.262]], 0.009, 0.004, { c: "#d9dce0", rough: 0.35, metal: 0.8 }, { nv: 30 });
    sh.stud(s, 0, 1.238, 0.008, SILVER);
    collar(f, dark, { kind: "stand", open: 0.05, high: 0.044, wide: 0.006, trim: white });
    const arm = sleeves(f, cloth, 0.013, 0.775);
    for (const side of SIDES) {
      for (const d of [-0.2, 0.2]) {
        arm[side].strip(s, [[side * 1.57 + d, 0.8], [side * 1.57 + d, 1.0], [side * 1.57 + d * 0.8, 1.22]], 0.011, 0.0022, white, { nv: 26 });
        legs[side].strip(s, [[side * 1.57 + d * 0.8, 0.13], [side * 1.57 + d * 0.8, 0.45], [side * 1.57 + d * 0.7, 0.86]], 0.012, 0.0022, white, { nv: 26 });
      }
      arm[side].band(s, 0.765, 0.798, 0.001, { c: dark.c, rough: 0.9 }, { nu: 40, cell: ribs(dark.c) });
      legs[side].band(s, 0.095, 0.125, 0.002, { c: dark.c, rough: 0.9 }, { nu: 40, cell: ribs(dark.c) });
    }
    paw(s, sh, -0.62, 1.19, 0.018, white, 0.0045);
    shins(f, white, 0.13, 0.004);
    shoes(f, { upper: white, sole: cloth, toe: cloth, laces: dark, thick: 0.03, broad: 0.65 });
    arms(f, 0.8);
  },

  summer(f) {
    const { s, b, tint } = f;
    const cream: Paint = { c: "#fff6e6", rough: 0.8 };
    const cloth: Paint = { c: tint, rough: 0.78 };
    if (b === "man") {
      const beige: Paint = { c: "#d9c39a", rough: 0.88 };
      shins(f, skinOf(f), 0.56);
      trousers(f, beige, 0.02, 0.475, { ripple: folds(0.5, 0.03, 100, 0.003) });
      shoes(f, { upper: { c: "#f7f3ea", rough: 0.6 }, sole: { c: "#e9dcc0", rough: 0.7 }, laces: cloth, broad: 0.7 });
      SIDES.forEach((side) => legShell(b, side, 0.004).band(s, 0.075, 0.125, 0.002, WHITE, { nu: 18 }));
      torso(b, 0.002).skin(s, skinOf(f), { y0: 1.1, y1: 1.3, nv: 8 });
      const gap = (y: number) => 0.03 + 0.42 * smooth(1.13, 1.26, y);
      const stripes = (iu: number) => (iu % 4 < 2 ? cloth : cream);
      const sh = coat(f, cloth, (y) => 0.021 + 0.012 * smooth(1.0, 0.86, y), 0.835, gap, { cell: stripes });
      for (const y of [0.9, 0.97, 1.04, 1.11]) sh.stud(s, 0.05, y, 0.0062, { c: "#8a5a33", rough: 0.4 });
      sh.patch(s, (u, v) => [mix(-0.9, -0.52, u), mix(1.075, 1.145, v)], 0.004, cream, { nu: 5, nv: 5 });
      paw(s, sh, -0.71, 1.112, 0.02, cloth, 0.0055);
      collar(f, cream, { kind: "fold", open: 0.52, high: 0.03, wide: 0.005 });
      const arm = sleeves(f, cloth, (y) => 0.014 + 0.012 * smooth(1.14, 1.02, y), 1.02, { cell: stripes, ripple: () => 0 });
      for (const side of SIDES) arm[side].band(s, 1.016, 1.036, 0.003, cream, { nu: 20 });
      arms(f, 1.2);
    } else {
      const skin = skinOf(f);
      torso(b, 0).skin(s, skin, { y0: 1.05, y1: 1.3, nv: 14 });
      shins(f, skin, 0.7);
      const dress = new Shell([
        { y: 1.16, rx: 0.156, rz: 0.13, z: -0.008 }, { y: 1.1, rx: 0.15, rz: 0.13, z: -0.012 }, { y: 0.985, rx: 0.128, rz: 0.107 }, { y: 0.9, rx: 0.172, rz: 0.15 }, { y: 0.75, rx: 0.215, rz: 0.2 }, { y: 0.5, rx: 0.262, rz: 0.25, z: 0.008 },
      ], SKIRT(0.7), (a, y) => smooth(0.97, 0.7, y) * 0.012 * sin(a * 12));
      const neck = (a: number) => 1.155 - 0.025 * Math.max(0, cos(a)) ** 6 - 0.035 * smooth(1.6, 3, abs(a));
      dress.skin(s, cloth, { y0: 0.5, y1: neck, nu: 72, nv: 34, cell: (iu, iv, _nu, nv) => (iv / nv > 0.72 ? (iu % 2 ? cream : cloth) : iv === 1 || iv === 3 ? cream : null) });
      dress.skin(s, { c: tone(tint, 0.5), rough: 0.9 }, { y0: 0.5, y1: 0.8, off: -0.007, nu: 36, nv: 4 });
      dress.band(s, 0.975, 1.0, 0.005, cream, { nu: 36 });
      const bod = torso(b, 0.008);
      for (const side of SIDES) bod.strip(s, [[side * 0.5, 1.145], [side * 0.72, 1.2], [side * 1.2, 1.238], [side * 2.2, 1.215], [side * 2.62, 1.115]], 0.016, 0.003, cream, { nv: 24 });
      s.ball(dress.at(0.12, 0.99, 0.012), [0.03, 0.013, 0.008], cream, J.chest, { nu: 12, nv: 8, m: place(0, 0, 0, 0, 0, 0.5) });
      s.ball(dress.at(-0.12, 0.99, 0.012), [0.03, 0.013, 0.008], cream, J.chest, { nu: 12, nv: 8, m: place(0, 0, 0, 0, 0, -0.5) });
      shoes(f, { upper: { c: "#c98a4b", rough: 0.5 }, sole: { c: "#e2c08a", rough: 0.85 }, open: skin, thick: 0.026, broad: 0.5 });
      arms(f, 1.262);
    }
  },

  rain(f) {
    const { s, b } = f;
    const coatC: Paint = { c: "#ffc41f", rough: 0.24 };
    const deep: Paint = { c: "#f0a90f", rough: 0.26 };
    const snap: Paint = { c: "#23303a", rough: 0.3 };
    trousers(f, { c: "#24405c", rough: 0.85 }, 0.006, 0.2);
    const w = b === "man" ? 0 : -0.018;
    const more: Ring[] = [{ y: 0.72, rx: 0.212 + w, rz: 0.186 + w }, { y: 0.56, rx: 0.236 + w, rz: 0.214 + w, z: 0.004 }];
    const grow = (y: number) => 0.027 + 0.02 * smooth(1.05, 0.88, y);
    const sh = coat(f, coatC, grow, 0.56, () => 0.012, { more, follow: SKIRT(0.62), nv: 30, ripple: (a, y) => 0.006 * sin(a * 7) * smooth(0.9, 0.6, y) });
    sh.strip(s, spread(7, 0.565, 1.235).map((y): [number, number] => [0.03, y]), 0.044, 0.005, deep, { nv: 30 });
    for (const y of [0.68, 0.8, 0.92, 1.04, 1.16]) sh.stud(s, 0.03, y, 0.0115, snap, { off: 0.008 });
    sh.band(s, 0.556, 0.582, 0.004, deep, { nu: 44 });
    for (const side of SIDES) {
      sh.patch(s, (u, v) => [side * mix(0.46, 1.02, u), mix(0.76, 0.885, v)], 0.007, deep, { nu: 6, nv: 6 });
      sh.patch(s, (u, v) => [side * mix(0.44, 1.04, u), mix(0.868, 0.905, v)], 0.012, coatC, { nu: 6, nv: 3 });
      sh.stud(s, side * 0.74, 0.882, 0.0085, snap, { off: 0.016 });
    }
    const arm = sleeves(f, coatC, (y) => 0.021 + 0.004 * smooth(0.9, 0.78, y), 0.775);
    for (const side of SIDES) {
      arm[side].band(s, 0.77, 0.81, 0.004, deep, { nu: 22 });
      arm[side].stud(s, side * 1.57, 0.79, 0.0075, snap, { off: 0.007 });
    }
    hood(f, coatC, 1.1);
    arms(f, 0.8);
    shoes(f, { upper: { c: "#d8432e", rough: 0.2 }, sole: { c: "#3a1a14", rough: 0.6 }, shaft: 0.2, shaftWide: 0.016, thick: 0.026, broad: 0.85, trim: { c: "#fff4e0", rough: 0.35 } });
  },

  explorer(f) {
    const { s, b } = f;
    const khaki: Paint = { c: "#c5a66c", rough: 0.88 };
    const flap: Paint = { c: "#b08f55", rough: 0.88 };
    const olive: Paint = { c: "#6d6b43", rough: 0.9 };
    const leather: Paint = { c: "#6a3d20", rough: 0.42 };
    const legs = trousers(f, olive, (y) => 0.016 + 0.004 * smooth(0.5, 0.2, y), 0.17);
    for (const side of SIDES) {
      legs[side].patch(s, (u, v) => [side * mix(1.05, 2.1, u), mix(0.5, 0.62, v)], 0.01, olive, { nu: 6, nv: 5 });
      legs[side].patch(s, (u, v) => [side * mix(1.0, 2.15, u), mix(0.6, 0.635, v)], 0.014, { c: "#5b5a37", rough: 0.9 }, { nu: 6, nv: 2 });
    }
    shoes(f, { upper: leather, sole: { c: "#2a1a10", rough: 0.8 }, shaft: 0.1, shaftWide: 0.008, thick: 0.032, broad: 0.8, laces: { c: "#d8432e", rough: 0.7 }, trim: { c: "#e6d5b0", rough: 0.9 } });
    torso(b, 0.002).skin(s, skinOf(f), { y0: 1.15, y1: 1.3, nv: 6 });
    const gap = (y: number) => 0.02 + 0.34 * smooth(1.16, 1.26, y);
    const sh = coat(f, khaki, () => 0.016, 0.88, gap, { edge: flap });
    for (const y of [0.98, 1.05, 1.12]) sh.stud(s, 0.045, y, 0.0068, { c: "#5a3a20", rough: 0.4 });
    for (const side of SIDES) {
      sh.patch(s, (u, v) => [side * mix(0.42, 0.88, u), mix(1.055, 1.13, v)], 0.006, khaki, { nu: 5, nv: 5, lift: (u) => 0.004 * sin(u * PI) });
      sh.patch(s, (u, v) => [side * mix(0.4, 0.9, u), mix(1.118 - 0.012 * sin(u * PI), 1.146, v)], 0.0105, flap, { nu: 8, nv: 2 });
      sh.stud(s, side * 0.65, 1.12, 0.006, GOLD, { off: 0.0125 });
      // Shoulder straps
      sh.strip(s, [[side * 1.15, 1.215], [side * 1.57, 1.238], [side * 2.0, 1.215]], 0.022, 0.006, flap, { nv: 10 });
    }
    collar(f, khaki, { kind: "fold", open: 0.46, high: 0.036, wide: 0.004 });
    const arm = sleeves(f, khaki, 0.013, 0.94);
    for (const side of SIDES) arm[side].band(s, 0.93, 0.985, 0.005, flap, { nu: 20 });
    arms(f, 0.99);
    // Neckerchief with a knot
    const red: Paint = { c: "#d8432e", rough: 0.8 };
    const r = b === "man" ? 1 : 0.86;
    s.cord([[0, 1.222, -0.115 * r], [0.07 * r, 1.25, -0.085 * r], [0.1 * r, 1.272, 0.01], [0, 1.28, 0.1 * r], [-0.1 * r, 1.272, 0.01], [-0.07 * r, 1.25, -0.085 * r]], 0.0165, red, J.chest, { loop: true, nv: 30, nu: 8 });
    s.ball([0, 1.212, -0.13 * r], [0.018, 0.014, 0.012], red, J.chest, { nu: 10, nv: 8 });
    for (const side of SIDES) s.cut(new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.032 * side, -0.052), new THREE.Vector2(0.008 * side, -0.062)]), 0.006, red, J.chest, { m: place(0, 1.206, -0.136 * r, 0.12), bevel: 0.0015 });
    belt(f, 0.925, 0.022, leather, GOLD);
    // Strap and flask
    const strap = torso(b, 0.0185);
    const front: [number, number][] = [[-1.3, 1.242], [-0.85, 1.19], [-0.2, 1.09], [0.5, 0.99], [1.3, 0.925]];
    strap.strip(s, front, 0.02, 0.004, leather, { nv: 26 });
    strap.strip(s, [[-1.3, 1.242], [-2.0, 1.2], [-2.8, 1.09], [-3.7, 0.98], [-4.98, 0.925]], 0.02, 0.004, leather, { nv: 26 });
    const p = strap.at(1.45, 0.875, 0.03);
    s.ball(p, [0.03, 0.05, 0.05], { c: "#7f8f5a", rough: 0.7 }, J.hips, { nu: 16, nv: 12 });
    s.lathe([[0.013, 0], [0.013, 0.02], [0.016, 0.02], [0.016, 0.034], [0.001, 0.036]], GOLD, J.hips, { m: place(p[0], p[1] + 0.045, p[2]), nu: 12, sharp: true });
  },

  astronaut(f) {
    const { s, b, tint } = f;
    const suit: Paint = { c: "#f1f2f3", rough: 0.55 };
    const grey: Paint = { c: "#8c949d", rough: 0.5 };
    const stripe: Paint = { c: tint, rough: 0.5 };
    const metal: Paint = { c: "#c9d0d6", rough: 0.2, metal: 1 };
    const bellows = (at: number, k: number) => (_a: number, y: number) => k * sin((y - at) * 210) * smooth(0.07, 0.045, abs(y - at));
    const legs = trousers(f, suit, (y) => 0.027 + 0.004 * smooth(0.3, 0.1, y), 0.13, { ripple: bellows(0.445, 0.0055) });
    const sh = torso(b, (y) => 0.034 - 0.006 * smooth(1.1, 0.95, y), { ripple: (_a, y) => bellows(0.955, 0.0045)(_a, y) });
    sh.skin(s, suit, { y0: 0.82, y1: 1.262, nu: 36, nv: 44 });
    const arm = sleeves(f, suit, 0.021, 0.8, { ripple: bellows(0.965, 0.005), nv: 40 });
    for (const side of SIDES) {
      arm[side].band(s, 1.07, 1.1, 0.0035, stripe, { nu: 22 });
      arm[side].band(s, 1.115, 1.128, 0.0035, stripe, { nu: 22 });
      legs[side].band(s, 0.61, 0.645, 0.0035, stripe, { nu: 24 });
      arm[side].band(s, 0.782, 0.812, 0.008, metal, { nu: 24 });
      legs[side].band(s, 0.205, 0.232, 0.006, metal, { nu: 24 });
      paw(s, arm[side], side * 1.57, 1.165, 0.02, stripe, 0.002);
      hand(s, b, side, { c: "#4d555e", rough: 0.6 }, 0.007);
    }
    // Neck ring
    const nr = b === "man" ? 0.112 : 0.1;
    s.lathe([[nr - 0.004, 0], [nr + 0.014, 0.003], [nr + 0.016, 0.016], [nr + 0.008, 0.021], [nr + 0.008, 0.029], [nr - 0.004, 0.031]], metal, J.chest, { m: place(0, 1.236, 0), nu: 32, sharp: true });
    s.lathe([[nr + 0.0165, 0.006], [nr + 0.018, 0.0095], [nr + 0.0165, 0.013]], { c: tint, rough: 0.4, glow: 0.9 }, J.chest, { m: place(0, 1.236, 0), nu: 32 });
    // Chest computer with working lights
    const z = sh.at(0, 1.09)[2];
    s.ball([0, 1.085, z - 0.012], [0.083, 0.056, 0.026], grey, J.chest, { square: 0.28, nu: 24, nv: 14 });
    s.ball([-0.024, 1.1, z - 0.036], [0.04, 0.022, 0.004], { c: "#0d1e26", rough: 0.15 }, J.chest, { square: 0.3, nu: 16, nv: 8 });
    for (let i = 0; i < 4; i++) s.ball([-0.05 + i * 0.0165, 1.1 + 0.004 * sin(i * 2), z - 0.0395], [0.0055, 0.004 + 0.003 * (i % 3), 0.002], { c: "#54e0c0", glow: 2.4 }, J.chest, { square: 0.4, nu: 8, nv: 6 });
    ["#ff5a3c", "#ffc43d", "#5be07a"].forEach((c, i) => s.ball([0.036 + i * 0.0165, 1.108, z - 0.037], [0.0062, 0.0062, 0.005], { c, glow: 2 }, J.chest, { nu: 10, nv: 6 }));
    for (const x of [-0.045, -0.02, 0.005]) s.ball([x, 1.057, z - 0.036], [0.0085, 0.006, 0.005], suit, J.chest, { square: 0.4, nu: 8, nv: 6 });
    s.lathe([[0.013, 0], [0.013, 0.009], [0.001, 0.01]], stripe, J.chest, { m: place(0.045, 1.07, z - 0.034, -PI / 2), nu: 14, sharp: true });
    for (const side of SIDES) s.cord([[side * 0.07, 1.055, z - 0.012], [side * 0.105, 1.01, z - 0.004], [side * 0.15, 0.975, z * 0.62], [side * 0.182, 0.985, -0.01]], 0.0085, side < 0 ? stripe : grey, J.chest, { nu: 8, nv: 16 });
    if (f.look.back === "none") {
      s.ball([0, 1.09, 0.175], [0.108, 0.128, 0.05], suit, J.chest, { square: 0.32, nu: 24, nv: 16 });
      s.ball([0, 1.12, 0.222], [0.07, 0.05, 0.008], grey, J.chest, { square: 0.3, nu: 16, nv: 8 });
      s.ball([0, 1.035, 0.223], [0.05, 0.007, 0.006], stripe, J.chest, { square: 0.4, nu: 12, nv: 6 });
    }
    belt(f, 0.865, 0.037, grey, metal, 0.028);
    shoes(f, { upper: suit, sole: grey, toe: { c: "#c9ced3", rough: 0.6 }, shaft: 0.13, shaftWide: 0.026, thick: 0.04, broad: 1, trim: stripe });
  },

  rock(f) {
    const { s, b, tint } = f;
    const leather: Paint = { c: "#1b191d", rough: 0.3 };
    const soft: Paint = { c: "#2b282e", rough: 0.36 };
    const denim: Paint = { c: "#26272e", rough: 0.8 };
    const legs = trousers(f, denim, 0.004, 0.13);
    for (const [side, y] of [[-1, 0.47], [1, 0.42], [1, 0.6]] as const) {
      legs[side].patch(s, (u, v) => [mix(-0.55, 0.5, u), y + mix(-0.014, 0.014, v) * (0.35 + sin(u * PI)) + 0.004 * sin(u * 30)], 0.0015, skinOf(f), { nu: 12, nv: 2 });
      for (const d of [-0.006, 0.006]) legs[side].strip(s, [[-0.5, y + d], [0, y + d * 1.4], [0.45, y + d]], 0.0016, 0.0032, { c: "#c9c7c4", rough: 0.9 }, { nv: 8 });
    }
    shoes(f, { upper: leather, sole: { c: "#0e0d0f", rough: 0.5 }, shaft: 0.09, shaftWide: 0.006, thick: 0.034, broad: 0.7, trim: SILVER });
    for (const side of SIDES) s.cord([[side * LEG_X - 0.05, 0.115, -0.03], [side * LEG_X, 0.118, -0.062], [side * LEG_X + 0.05, 0.115, -0.03]], 0.006, SILVER, side < 0 ? J.footL : J.footR, { nu: 6, nv: 8 });
    const tee = torso(b, 0.006);
    tee.skin(s, { c: tint, rough: 0.85 }, { y0: 0.905, y1: 1.262, nv: 18 });
    tee.band(s, 1.25, 1.268, 0.004, { c: tone(tint, 0.7), rough: 0.9 });
    const bolt = new THREE.Shape([[0.01, 0.05], [-0.028, -0.004], [-0.004, -0.004], [-0.014, -0.052], [0.028, 0.01], [0.004, 0.01], [0.022, 0.05]].map(([x, y]) => new THREE.Vector2(x, y)));
    s.cut(bolt, 0.004, { c: "#ffe9b0", rough: 0.4, glow: 0.25 }, J.chest, { m: tee.pin(0, 1.12, 0.003), bevel: 0.001 });
    // Biker jacket with wide lapels
    const gap = (y: number) => 0.26 + 0.26 * smooth(0.95, 1.2, y);
    const sh = coat(f, leather, (y) => 0.02 + 0.004 * smooth(0.98, 0.9, y), 0.895, gap, { edge: SILVER });
    for (const side of SIDES) {
      sh.patch(s, (u, v) => {
        const y = mix(1.03, 1.255, v);
        return [side * (gap(y) + 0.01 + u * (0.08 + 0.42 * smooth(0, 0.62, v) - 0.12 * smooth(0.75, 1, v))), y];
      }, 0.009, soft, { nu: 5, nv: 14 });
      sh.stud(s, side * (gap(1.17) + 0.4), 1.165, 0.008, SILVER, { off: 0.011 });
      sh.strip(s, [[side * 0.72, 0.945], [side * 0.92, 1.015]], 0.009, 0.004, SILVER);
      for (const [a, y] of [[1.2, 1.228], [1.42, 1.243], [1.64, 1.243], [1.86, 1.232], [1.32, 1.205], [1.57, 1.215], [1.82, 1.208]] as const) sh.stud(s, side * a, y, 0.0072, SILVER, { off: 0.003, high: 1.25, nu: 8 });
    }
    sh.band(s, 0.886, 0.928, 0.006, soft, { nu: 40 });
    for (const a of spread(18, 0.42, PI * 2 - 0.42)) sh.stud(s, a, 0.907, 0.0058, SILVER, { off: 0.007, high: 1, nu: 7 });
    collar(f, soft, { kind: "fold", open: 0.72, high: 0.04, wide: 0.009 });
    const arm = sleeves(f, leather, 0.012, 0.775, { ripple: folds(0.95, 0.07, 120, 0.0034) });
    for (const side of SIDES) {
      arm[side].strip(s, [[side * 2.3, 0.785], [side * 2.3, 0.86]], 0.007, 0.003, SILVER);
      for (const y of [0.9, 0.914, 0.928]) arm[side].band(s, y, y + 0.009, 0.003, soft, { nu: 18 });
    }
    arms(f, 0.8);
    for (const side of SIDES) {
      const w = armShell(b, side, 0.016);
      w.band(s, 0.752, 0.776, 0.002, leather, { nu: 18 });
    }
    // Hip chain
    for (const drop of [0.05, 0.085]) {
      const n = 22;
      const base = torso(b, 0.034);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const p = base.at(mix(0.75, 2.35, t), 0.9 - drop * sin(t * PI) - 0.02);
        s.ball(p, [0.0062, 0.0062, 0.0062], SILVER, J.hips, { nu: 6, nv: 5 });
      }
    }
  },

  gala(f) {
    const { b, tint } = f;
    if (b === "man") {
      tailcoat(f, { cloth: { c: "#17181d", rough: 0.78 }, satin: { c: "#0f1014", rough: 0.16 }, shirt: { c: "#fbf8f1", rough: 0.6 }, accent: { c: tone(tint, 0.86), rough: 0.26 }, metal: GOLD, leg: { c: "#17181d", rough: 0.78 }, shoe: { c: "#0d0d10", rough: 0.08 } });
    } else {
      gown(f, { cloth: { c: tint, rough: 0.27 }, bodice: () => sequins(tone(tint, 1.12), 5), wide: 0, sparkle: 230, gloves: { c: "#f7f0e4", rough: 0.4 }, metal: SILVER, gem: { c: "#eaf6ff", rough: 0.05, glow: 0.8 }, straps: true });
    }
  },

  royal(f) {
    const { s, b, tint } = f;
    const velvet: Paint = { c: tone(tint, 0.62), rough: 0.96 };
    const ribbon: Paint = isRed(tint) ? { c: "#1f3f8f", rough: 0.3 } : { c: "#a81e2c", rough: 0.3 };
    const ivory: Paint = { c: "#f5ead4", rough: 0.6 };
    const ruby: Paint = { c: "#e0203c", rough: 0.08, glow: 0.45 };
    if (b === "man") {
      const legs = trousers(f, ivory, 0.005, 0.32, { ripple: () => 0 });
      for (const side of SIDES) legs[side].strip(s, [[side * 1.57, 0.4], [side * 1.57, 0.6], [side * 1.57, 0.84]], 0.017, 0.0025, GOLD, { nv: 14 });
      shoes(f, { upper: { c: "#15120f", rough: 0.12 }, sole: { c: "#0c0a08", rough: 0.5 }, shaft: 0.3, shaftWide: 0.007, thick: 0.02, broad: 0.35, trim: GOLD });
      const more: Ring[] = [{ y: 0.79, rx: 0.186, rz: 0.162 }];
      const sh = coat(f, velvet, (y) => 0.018 + 0.01 * smooth(1.0, 0.86, y), 0.79, (y) => 0.008 + 0.22 * smooth(0.9, 0.79, y), { more, follow: SKIRT(0.6), nv: 28 });
      sh.band(s, 0.787, 0.812, 0.005, GOLD, { nu: 44 });
      sh.strip(s, [[0, 0.9], [0, 1.08], [0, 1.25]], 0.014, 0.004, GOLD, { nv: 20 });
      // Braid across the chest, ending in loops
      [0.935, 0.985, 1.035, 1.085, 1.135, 1.185].forEach((y, i) => {
        const w = mix(0.3, 0.58, i / 5);
        sh.strip(s, [[-w, y + 0.006], [-w * 0.5, y], [0, y - 0.004], [w * 0.5, y], [w, y + 0.006]], 0.0105, 0.0052, GOLD, { nv: 22 });
        for (const side of SIDES) sh.stud(s, side * w, y + 0.006, 0.0095, GOLD, { off: 0.004 });
        sh.stud(s, 0, y - 0.004, 0.0098, GOLD, { off: 0.009, high: 0.8 });
      });
      collar(f, velvet, { kind: "stand", open: 0.1, high: 0.046, wide: 0.004, trim: GOLD });
      epaulettes(f, GOLD);
      sash(f, ribbon, GOLD, 0.027, 0.89);
      s.cut(star(8, 0.036, 0.016), 0.009, GOLD, J.chest, { m: sh.pin(-0.78, 1.125, 0.006), curve: 2 });
      sh.stud(s, -0.78, 1.125, 0.012, ruby, { off: 0.017, high: 0.7 });
      const arm = sleeves(f, velvet, 0.013, 0.79);
      for (const side of SIDES) {
        arm[side].band(s, 0.782, 0.845, 0.0055, ivory, { nu: 22 });
        arm[side].band(s, 0.838, 0.851, 0.0085, GOLD, { nu: 22 });
        arm[side].band(s, 0.779, 0.79, 0.0085, GOLD, { nu: 22 });
        for (const y of [0.803, 0.823]) arm[side].stud(s, side * 1.57, y, 0.0062, GOLD, { off: 0.0075 });
        hand(s, b, side, { c: "#fdfaf3", rough: 0.55 }, 0.002);
      }
      belt(f, 0.905, 0.03, GOLD, GOLD, 0.024);
    } else {
      const bod = gown(f, { cloth: velvet, wide: 1, hem: GOLD, gloves: ivory, metal: GOLD, gem: ruby, panel: ivory });
      for (const side of SIDES) {
        // Puffed sleeves gathered into gold
        const arm = side < 0 ? J.armL : J.armR;
        s.ball([side * (SHOULDER_X.woman + 0.004), 1.185, 0], [0.074, 0.066, 0.075], velvet, () => [J.chest, 0.3, arm, 0.7], { nu: 32, nv: 14, warp: (p) => {
          const k = 1 + 0.045 * sin(Math.atan2(p[0], p[2]) * 11);
          p[0] *= k; p[2] *= k;
        } });
        armShell(b, side, 0.013).band(s, 1.115, 1.133, 0.004, GOLD, { nu: 22 });
      }
      [1.02, 1.055, 1.09].forEach((y, i) => bod.strip(s, [[-0.36 - i * 0.08, y + 0.012], [0, y - 0.004], [0.36 + i * 0.08, y + 0.012]], 0.0085, 0.004, GOLD, { nv: 16 }));
      sash(f, ribbon, GOLD, 0.012, 0.955);
    }
  },

  hero(f) {
    const { s, b, tint } = f;
    const suit: Paint = { c: tint, rough: 0.42 };
    const dark: Paint = { c: tone(tint, 0.42), rough: 0.45 };
    const gold: Paint = { c: "#f3bd45", rough: 0.34, metal: 0.65 };
    // Strong chest and stomach under the cloth
    const muscle = (a: number, y: number) => {
      const r = abs(a);
      const chest = (b === "man" ? 0.0125 : 0.003) * exp(-(((r - 0.5) / 0.36) ** 2) - ((y - 1.135) / 0.05) ** 2);
      const abs6 = b === "man" ? 0.0042 * exp(-(((r - 0.2) / 0.15) ** 2)) * sin((y - 0.93) * 82) ** 2 * smooth(0.93, 0.96, y) * smooth(1.08, 1.05, y) : 0;
      return chest + abs6;
    };
    const sh = torso(b, 0.006, { ripple: muscle });
    sh.skin(s, suit, { y0: 0.78, y1: 1.272, nu: 52, nv: 44 });
    const legs = trousers(f, suit, 0.005, 0.13, { ripple: () => 0 });
    sleeves(f, suit, (y) => 0.006 + (b === "man" ? 0.007 : 0.002) * exp(-(((y - 1.09) / 0.05) ** 2)), 0.78, { ripple: () => 0 });
    torso(b, (y) => 0.0125 + 0.011 * smooth(0.87, 0.8, y)).skin(s, dark, { y0: 0.772, y1: 0.9, nu: 36, nv: 8 });
    for (const side of SIDES) {
      legs[side].skin(s, dark, { y0: (a) => 0.745 + 0.06 * smooth(0.6, 1.6, abs(a)), y1: 0.866, off: 0.0055, nu: 22, nv: 6 });
      sh.strip(s, [[side * 1.5, 0.9], [side * 1.35, 1.0], [side * 1.45, 1.12], [side * 1.3, 1.2]], (t) => 0.05 * (1 - 0.6 * t), 0.002, dark, { nv: 24 });
      // Boots and gauntlets with pointed tops
      const boot = legShell(b, side, 0.012);
      boot.skin(s, gold, { y0: 0.06, y1: (a) => 0.325 + 0.045 * Math.max(0, cos(a)) ** 3, nu: 26, nv: 14 });
      boot.strip(s, spread(25, -PI, PI).map((a): [number, number] => [a, 0.322 + 0.045 * Math.max(0, cos(a)) ** 3]), 0.012, 0.004, dark, { nv: 48 });
      const cuff = armShell(b, side, (y) => 0.01 + 0.012 * smooth(0.8, 0.9, y));
      cuff.skin(s, gold, { y0: 0.752, y1: (a) => 0.888 + 0.03 * Math.max(0, cos(a - side * 1.57)) ** 3, nu: 24, nv: 10 });
      cuff.skin(s, dark, { y0: 0.85, y1: 0.885, off: -0.004, nu: 18, nv: 2 });
      cuff.strip(s, spread(25, -PI, PI).map((a): [number, number] => [a, 0.886 + 0.03 * Math.max(0, cos(a - side * 1.57)) ** 3]), 0.009, 0.003, dark, { nv: 44 });
      hand(s, b, side, gold, 0.003);
    }
    shoes(f, { upper: gold, sole: dark, thick: 0.02, broad: 0.55, toe: dark });
    // Shield with our paw
    const shield = new THREE.Shape();
    shield.moveTo(0, -0.068);
    shield.bezierCurveTo(0.03, -0.05, 0.066, -0.01, 0.064, 0.036);
    shield.bezierCurveTo(0.04, 0.046, 0.02, 0.046, 0, 0.056);
    shield.bezierCurveTo(-0.02, 0.046, -0.04, 0.046, -0.064, 0.036);
    shield.bezierCurveTo(-0.066, -0.01, -0.03, -0.05, 0, -0.068);
    const curve = (p: THREE.Vector3) => { p.z -= p.x * p.x * 3.1; };
    s.cut(shield, 0.007, dark, J.chest, { m: sh.pin(0, 1.13, 0.007, 1.12), bend: curve, bevel: 0.002 });
    s.cut(shield, 0.007, gold, J.chest, { m: sh.pin(0, 1.13, 0.0115, 0.98), bend: curve, bevel: 0.002 });
    pawOn(s, sh.pin(0, 1.13, 0.0185, 1), 0.044, dark, 3.1);
    const wb = torso(b, 0.012);
    wb.band(s, 0.888, 0.925, 0.006, gold, { nu: 40, tilt: (a) => -0.012 * smooth(1, 0, abs(a)) });
    s.ball(wb.at(0, 0.893, 0.009), [0.026, 0.022, 0.007], dark, J.hips, { nu: 18, nv: 8 });
    s.ball(wb.at(0, 0.893, 0.013), [0.018, 0.0155, 0.006], { c: "#ffd873", glow: 0.7, rough: 0.2 }, J.hips, { nu: 16, nv: 8 });
    // Mask
    const mask = (a: number, up: boolean) => {
      const r = abs(a);
      return up ? 1.552 + 0.012 * smooth(0.1, 0.75, r) - 0.03 * smooth(0.85, 1.12, r) : 1.468 + 0.018 * exp(-((r / 0.13) ** 2)) + 0.012 * smooth(0.3, 0.9, r) + 0.03 * smooth(0.85, 1.12, r);
    };
    f.h.shell.patch(s, (u, v) => {
      const a = mix(-1.12, 1.12, u);
      return [a, mix(mask(a, false), mask(a, true), v)];
    }, 0.0034, dark, { nu: 34, nv: 8 });
  },

  legend(f) {
    const { s, b } = f;
    const satin: Paint = { c: "#0f5a44", rough: 0.18 };
    const emerald: Paint = { c: "#19d08a", rough: 0.06, glow: 0.75 };
    const cloth: Paint = { c: "#e2ad3f", rough: 0.36, metal: 0.92 };
    if (b === "man") {
      tailcoat(f, { cloth, satin, shirt: { c: "#14201c", rough: 0.5 }, accent: satin, metal: { ...GOLD, c: "#fff0c0" }, leg: { ...cloth, c: "#cf9a35" }, shoe: { ...GOLD, rough: 0.14 }, sparkle: () => sequins("#eab64a", 3) });
    } else {
      gown(f, { cloth, bodice: () => sequins("#eab64a", 3), wide: 0.45, sparkle: 260, hem: satin, gloves: satin, metal: GOLD, gem: emerald });
    }
    // Shoulder plates in three layers, each edged in light
    for (const side of SIDES) {
      const follow: Follow = () => [J.chest, 0.4, side < 0 ? J.armL : J.armR, 0.6];
      const x = side * SHOULDER_X[b];
      [0, 1, 2].forEach((i) => {
        const [r, y] = [0.083 - i * 0.006, 1.222 - i * 0.03];
        const m = place(x + side * i * 0.013, y, 0, 0, 0, side * -(0.32 + i * 0.12));
        const plate = [0.02, 0.3, 0.6, 0.85, 1].map((t): [number, number] => [sin((t * PI) / 2) * r, cos((t * PI) / 2) * r * 0.62]).reverse();
        s.lathe(plate, GOLD, follow, { m, nu: 26 });
        s.lathe([[r - 0.001, -0.004], [r + 0.0045, 0], [r - 0.001, 0.0045]], { c: "#ffe6a0", rough: 0.3, glow: 0.85 }, follow, { m, nu: 26 });
      });
      s.ball([x + side * 0.012, 1.278, 0], [0.0145, 0.0145, 0.0145], emerald, follow, { nu: 12, nv: 8 });
    }
    if (b === "man") {
      const sh = torso(b, 0.024);
      s.cut(star(8, 0.04, 0.018), 0.01, GOLD, J.chest, { m: sh.pin(0, 1.135, 0.005), curve: 2 });
      sh.stud(s, 0, 1.135, 0.0165, emerald, { off: 0.016, high: 0.7 });
      const chain = torso(b, 0.022);
      chain.strip(s, [[-1.3, 1.25], [-0.6, 1.215], [-0.18, 1.155], [0, 1.14], [0.18, 1.155], [0.6, 1.215], [1.3, 1.25]], 0.008, 0.006, GOLD, { nv: 40 });
    }
  },
};

/** Everything a character wears below the chin. */
export function dress(f: Fitting): void {
  (OUTFITS[f.look.outfit] ?? OUTFITS.classic!)(f);
}
