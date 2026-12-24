/** The person under the clothes: proportions, head and face, haircuts, hands and shoes. */
import * as THREE from "three";
import { HAIRS, SKINS, type Look } from "@/lib/club/wardrobe";
import { J, LEG_X, SHOULDER_X, Y, type Build } from "./rig";
import { clamp01, dice, mix, place, Shell, smooth, Sculpt, through, type Follow, type Paint, type Ring, type V3 } from "./sculpt";

const { PI, sin, cos, abs, exp, sqrt } = Math;
export type Side = -1 | 1;
export const SIDES: readonly Side[] = [-1, 1];

// ───────────────────────── what follows which joint ─────────────────────────

export const TORSO: Follow = (_x, y) => {
  if (y > 1.27) {
    const k = smooth(1.27, 1.33, y);
    return [J.chest, 1 - k, J.head, k];
  }
  const k = smooth(0.9, 1.08, y);
  return [J.hips, 1 - k, J.chest, k];
};
export const ARM = (side: Side): Follow => {
  const [a, f] = side < 0 ? [J.armL, J.foreL] : [J.armR, J.foreR];
  return (_x, y) => {
    const k = smooth(Y.elbow + 0.045, Y.elbow - 0.045, y);
    return [a, 1 - k, f, k];
  };
};
export const LEG = (side: Side): Follow => {
  const [l, s] = side < 0 ? [J.legL, J.shinL] : [J.legR, J.shinR];
  return (_x, y) => {
    const [h, k] = [smooth(0.87, 0.76, y), smooth(Y.knee + 0.05, Y.knee - 0.05, y)];
    return [J.hips, 1 - h, l, h * (1 - k), s, h * k];
  };
};
/** Coats and skirts: hang from the hips and are pushed by the legs, the more the lower they get. */
export const SKIRT = (much: number): Follow => (x, y, z) => {
  if (y > 0.88) return (TORSO as (x: number, y: number, z: number) => readonly number[])(x, y, z);
  const t = smooth(0.88, 0.42, y) * much;
  const r = smooth(-0.13, 0.13, x);
  return [J.hips, 1 - t, J.legL, t * (1 - r), J.legR, t * r];
};
export const HEAD: Follow = J.head;

// ───────────────────────── proportions ─────────────────────────

const TORSO_RINGS: Record<Build, readonly Ring[]> = {
  man: [
    { y: 0.768, rx: 0.1, rz: 0.084 }, { y: 0.8, rx: 0.14, rz: 0.103 }, { y: 0.86, rx: 0.154, rz: 0.117 }, { y: 0.92, rx: 0.151, rz: 0.117 }, { y: 1.0, rx: 0.153, rz: 0.114 },
    { y: 1.08, rx: 0.17, rz: 0.122 }, { y: 1.16, rx: 0.186, rz: 0.124 }, { y: 1.205, rx: 0.185, rz: 0.115 }, { y: 1.236, rx: 0.158, rz: 0.1 }, { y: 1.258, rx: 0.112, rz: 0.086 },
    { y: 1.28, rx: 0.074, rz: 0.074 }, { y: 1.32, rx: 0.062, rz: 0.064 },
  ],
  woman: [
    { y: 0.768, rx: 0.1, rz: 0.086 }, { y: 0.8, rx: 0.145, rz: 0.106 }, { y: 0.85, rx: 0.159, rz: 0.121 }, { y: 0.9, rx: 0.154, rz: 0.121 }, { y: 0.985, rx: 0.121, rz: 0.1 },
    { y: 1.05, rx: 0.127, rz: 0.107, z: -0.004 }, { y: 1.12, rx: 0.147, rz: 0.126, z: -0.012 }, { y: 1.18, rx: 0.155, rz: 0.112, z: -0.005 }, { y: 1.215, rx: 0.148, rz: 0.094 }, { y: 1.24, rx: 0.108, rz: 0.08 },
    { y: 1.264, rx: 0.066, rz: 0.066 }, { y: 1.32, rx: 0.051, rz: 0.054 },
  ],
};
const ARM_RINGS: Record<Build, readonly Ring[]> = {
  man: [{ y: 0.735, rx: 0.03, rz: 0.034 }, { y: 0.78, rx: 0.035, rz: 0.039 }, { y: 0.88, rx: 0.045, rz: 0.047 }, { y: 0.965, rx: 0.045, rz: 0.047 }, { y: 1.08, rx: 0.053, rz: 0.055 }, { y: 1.18, rx: 0.061, rz: 0.062 }],
  woman: [{ y: 0.735, rx: 0.025, rz: 0.028 }, { y: 0.78, rx: 0.028, rz: 0.031 }, { y: 0.88, rx: 0.036, rz: 0.038 }, { y: 0.965, rx: 0.036, rz: 0.038 }, { y: 1.08, rx: 0.042, rz: 0.044 }, { y: 1.18, rx: 0.05, rz: 0.052 }],
};
const LEG_RINGS: Record<Build, readonly Ring[]> = {
  man: [{ y: 0.07, rx: 0.046, rz: 0.05 }, { y: 0.14, rx: 0.045, rz: 0.049 }, { y: 0.31, rx: 0.06, rz: 0.066, z: 0.008 }, { y: 0.445, rx: 0.06, rz: 0.064 }, { y: 0.62, rx: 0.075, rz: 0.082 }, { y: 0.79, rx: 0.086, rz: 0.102 }, { y: 0.87, rx: 0.07, rz: 0.1 }],
  woman: [{ y: 0.07, rx: 0.038, rz: 0.042 }, { y: 0.14, rx: 0.037, rz: 0.042 }, { y: 0.31, rx: 0.054, rz: 0.06, z: 0.008 }, { y: 0.445, rx: 0.054, rz: 0.058 }, { y: 0.62, rx: 0.074, rz: 0.08 }, { y: 0.79, rx: 0.087, rz: 0.105 }, { y: 0.87, rx: 0.074, rz: 0.104 }],
};

type Grow = number | ((y: number) => number);
const wider = (rings: readonly Ring[], g: Grow, x = 0): Ring[] => rings.map((r) => {
  const k = typeof g === "number" ? g : g(r.y);
  return { ...r, x: (r.x ?? 0) + x, rx: r.rx + k, rz: r.rz + k };
});

/** The upper body, or a garment `grow` metres away from it; `more` adds levels (a coat's skirt, a stand-up collar). */
export const torso = (b: Build, grow: Grow = 0, o: { from?: number; to?: number; more?: readonly Ring[]; follow?: Follow; ripple?: (a: number, y: number) => number } = {}): Shell =>
  new Shell([...wider(TORSO_RINGS[b], grow).filter((r) => r.y >= (o.from ?? 0) && r.y <= (o.to ?? 9)), ...(o.more ?? [])], o.follow ?? TORSO, o.ripple);

/** An arm or a sleeve, closed over the shoulder. */
export function armShell(b: Build, side: Side, grow: Grow = 0, o: { from?: number; more?: readonly Ring[]; ripple?: (a: number, y: number) => number } = {}): Shell {
  const x = side * SHOULDER_X[b];
  const rings = wider(ARM_RINGS[b], grow).filter((r) => r.y >= (o.from ?? 0));
  const top = rings.at(-1)!;
  const cap = [0.35, 0.65, 0.88, 1].map((t): Ring => ({ y: Y.shoulder - 0.014 + sin((t * PI) / 2) * top.rx * 0.82, rx: top.rx * cos((t * PI) / 2) + 0.0005, rz: top.rz * cos((t * PI) / 2) + 0.0005 }));
  // Shoulders sit a little inside the line of the arm, so sleeve and chest flow into each other.
  return new Shell([...rings, ...cap, ...(o.more ?? [])].map((r) => ({ ...r, x: x + (r.x ?? 0) * side - side * 0.022 * smooth(1.1, 1.24, r.y) })), ARM(side), o.ripple);
}
export const legShell = (b: Build, side: Side, grow: Grow = 0, o: { from?: number; more?: readonly Ring[]; ripple?: (a: number, y: number) => number } = {}): Shell =>
  new Shell([...wider(LEG_RINGS[b], grow).filter((r) => r.y >= (o.from ?? 0)), ...(o.more ?? [])].map((r) => ({ ...r, x: side * LEG_X + (r.x ?? 0) * side })), LEG(side), o.ripple);

// ───────────────────────── head ─────────────────────────

export const HEAD_Y = 1.505;
const HEAD_R: Record<Build, V3> = { man: [0.182, 0.202, 0.186], woman: [0.178, 0.2, 0.184] };

export class Head {
  readonly shell: Shell;
  readonly r: V3;
  constructor(readonly build: Build) {
    this.r = HEAD_R[build];
    const [rx, ry, rz] = this.r;
    const jaw = build === "man" ? 0.1 : 0.2;
    const n = 22;
    this.shell = new Shell(Array.from({ length: n + 1 }, (_, i): Ring => {
      const t = -cos((i / n) * PI);
      const low = t < 0 ? 1 - jaw * t * t : 1;
      const r = sqrt(Math.max(0, 1 - t * t)) + 0.0005;
      return { y: HEAD_Y + t * ry, rx: rx * r * low, rz: rz * r * (t < 0 ? 1 - jaw * 0.5 * t * t : 1), z: t < 0 ? -0.012 * t * t : 0 };
    }), HEAD);
  }
  /** A place on the head by angle around (0 = face, + = their right) and angle from the top (0 = crown), `off` metres out. */
  at(a: number, down: number, off = 0): V3 {
    const [rx, ry, rz] = this.r;
    const p = this.shell.at(a, HEAD_Y + cos(down) * ry);
    const [nx, ny, nz] = [p[0] / rx ** 2, (p[1] - HEAD_Y) / ry ** 2, p[2] / rz ** 2];
    const l = Math.hypot(nx, ny, nz) || 1;
    return [p[0] + (nx / l) * off, p[1] + (ny / l) * off, p[2] + (nz / l) * off];
  }
}

const EYE: Paint = { c: "#1a1210", rough: 0.12 };
const SHINE: Paint = { c: "#ffffff", rough: 0.3, glow: 0.55 };

export function face(s: Sculpt, h: Head, look: Look): void {
  const b = h.build;
  const skin: Paint = { c: SKINS[look.skin]!, rough: 0.62 };
  const dark = new THREE.Color(SKINS[look.skin]!);
  const deep = look.skin > 3;
  s.grid(s.seg(36, 16), s.seg(26, 12), (u, v) => h.shell.at(u * PI * 2 - PI, HEAD_Y - cos(v * PI) * h.r[1]), {
    paint: skin, follow: HEAD, ring: true,
    dye: (x, y, z, c) => {
      // Warm cheeks and nose, a soft shadow under the chin.
      const front = z < 0 ? 1 : 0;
      const cheek = front * exp(-(((abs(x) - 0.098) / 0.036) ** 2) - ((y - 1.448) / 0.027) ** 2) * (deep ? 0.2 : 0.34);
      c[0] *= 1 - cheek * 0.02;
      c[1] *= 1 - cheek * 0.62;
      c[2] *= 1 - cheek * 0.55;
      const under = 1 - 0.3 * smooth(1.36, 1.31, y);
      for (const i of [0, 1, 2] as const) c[i] *= under;
    },
  });
  // Neck
  const neck = torso(b, 0, { from: 1.2 });
  neck.skin(s, skin, { y0: 1.21, y1: 1.32, nv: 4, nu: 20 });
  // Ears
  for (const side of SIDES) {
    s.ball(h.shell.at(side * 1.62, 1.488, 0.004), [0.018, 0.034, 0.026], skin, HEAD, { nu: 10, nv: 8, m: place(0, 0, 0, 0.1, side * 0.35, side * -0.14) });
    s.ball(h.shell.at(side * 1.56, 1.488, 0.014), [0.008, 0.021, 0.014], { c: `#${dark.clone().multiplyScalar(0.72).getHexString()}`, rough: 0.7 }, HEAD, { nu: 8, nv: 6, m: place(0, 0, 0, 0.1, side * 0.35, side * -0.14) });
  }
  s.ball(h.shell.at(0, 1.468, 0.004), [0.018, 0.0155, 0.018], { c: `#${dark.clone().lerp(new THREE.Color(deep ? "#7a4028" : "#e58c74"), 0.16).getHexString()}`, rough: 0.55 }, HEAD, { nu: 10, nv: 8 });
  const tall = b === "woman" ? 0.0315 : 0.029;
  for (const side of SIDES) {
    const [a, y] = [side * 0.4, 1.508];
    const turn = h.shell.facing(a, y);
    s.ball(h.shell.at(a, y, 0.0015), [0.0215, tall, 0.0085], EYE, J.eyes, { nu: 14, nv: 10, m: turn });
    s.ball(h.shell.at(a - 0.035, y + 0.0115, 0.0092), [0.0068, 0.0075, 0.003], SHINE, J.eyes, { nu: 8, nv: 6, m: turn });
    s.ball(h.shell.at(a + 0.045, y - 0.012, 0.0084), [0.0034, 0.0036, 0.002], SHINE, J.eyes, { nu: 6, nv: 5, m: turn });
    if (b === "woman") {
      h.shell.strip(s, [[side * 0.27, y + 0.021], [side * 0.4, y + 0.0335], [side * 0.52, y + 0.026], [side * 0.6, y + 0.031]], (t) => mix(0.004, 0.0085, t) * (t > 0.85 ? (1 - t) / 0.15 + 0.15 : 1), 0.0065, { c: "#1a1210", rough: 0.4 }, { nv: 10 });
    }
    // Brows
    const hair = new THREE.Color(HAIRS[look.hair]!).multiplyScalar(look.hair === 6 ? 0.75 : 0.8);
    h.shell.strip(s, b === "woman" ? [[side * 0.24, 1.5745], [side * 0.42, 1.581], [side * 0.6, 1.571]] : [[side * 0.21, 1.567], [side * 0.42, 1.572], [side * 0.62, 1.5625]], (t) => (b === "woman" ? 0.0095 : 0.0145) * (1 - 0.55 * t * t), 0.005, { c: `#${hair.getHexString()}`, rough: 0.8 }, { nv: 8 });
  }
  // A friendly smile
  const lips: Paint = { c: b === "woman" ? (deep ? "#8c3434" : "#c24a4a") : deep ? "#4c231a" : "#a04a3a", rough: 0.45 };
  h.shell.strip(s, [[-0.235, 1.4265], [-0.12, 1.415], [0, 1.4115], [0.12, 1.415], [0.235, 1.4265]], (t) => (b === "woman" ? 0.0125 : 0.0085) * (1 - (abs(t - 0.5) * 1.75) ** 2) + 0.0026, 0.0035, lips, { nv: 14 });
}

/** The smooth head of a shop-window figure: a hint of a nose, no face. */
export function mannequinHead(s: Sculpt, h: Head, paint: Paint): void {
  s.grid(s.seg(36, 16), s.seg(26, 12), (u, v) => {
    const [a, y] = [u * PI * 2 - PI, HEAD_Y - cos(v * PI) * h.r[1]];
    return h.shell.at(a, y, 0.013 * exp(-((a / 0.16) ** 2) - ((y - 1.475) / 0.035) ** 2) - 0.006 * exp(-(((abs(a) - 0.42) / 0.2) ** 2) - ((y - 1.515) / 0.03) ** 2));
  }, { paint, follow: HEAD, ring: true });
  torso(h.build, 0, { from: 1.2 }).skin(s, paint, { y0: 1.21, y1: 1.32, nv: 4, nu: 20 });
}

/** How far down the hair reaches (angle from the top), by angle around the head. */
const HAIRLINE = through([0, 0.5, 0.95, 1.3, 1.5, 1.78, 2.1, PI], [0.88, 0.94, 1.12, 1.3, 1.62, 1.62, 2.02, 2.16]);
const around = (a: number) => abs(Math.atan2(sin(a), cos(a)));

/** `under`: a hat sits on it, so the top stays flat. */
export function hair(s: Sculpt, h: Head, look: Look, under: boolean): void {
  const base = HAIRS[look.hair]!;
  const paint: Paint = { c: base, rough: look.hair === 6 ? 0.55 : 0.42 };
  const lighter: Paint = { c: `#${new THREE.Color(base).offsetHSL(0, 0, 0.035).getHexString()}`, rough: 0.38 };
  const cut = look.cut;
  /** Cap of hair grown from the head: `thick(angle around, 0 top … 1 edge)`. */
  const cap = (thick: (a: number, v: number) => number, line = HAIRLINE, move?: (a: number, v: number) => V3) =>
    s.grid(s.seg(56, 24), s.seg(18, 9), (u, v) => {
      const a = u * PI * 2 - PI;
      const down = 0.001 + v * line(around(a));
      const edge = v >= 1 ? -0.004 : 1;
      const p = h.at(a, down, edge < 0 ? edge : thick(a, v) * sqrt(1 - v ** 7));
      const d = move?.(a, v);
      return d && v < 1 ? [p[0] + d[0], p[1] + d[1], p[2] + d[2]] : p;
    }, { paint, follow: HEAD, ring: true, dye: (x, y, z, c) => {
      const a = Math.atan2(x, -z);
      const k = mix(0.7, 1.1, smooth(1.4, 1.7, y)) * (1 + 0.11 * sin(a * 31 + y * 40) + 0.07 * sin(a * 57 - y * 70));
      c[0] *= k; c[1] *= k; c[2] *= k;
    } });
  const strands = (a: number, v: number, n: number, d: number) => d * (sin(a * n + sin(v * 5 + a * 2) * 1.6) + 0.5 * sin(a * n * 2.3 + v * 9)) * smooth(0, 0.3, v);

  if (under && cut !== 3) {
    cap((a, v) => 0.009 + (v > 0.6 ? 0.009 * smooth(1.2, 2.2, around(a)) : 0) + strands(a, v, 26, 0.0016));
  } else if (cut === 0) {
    // Short sides, a swept-up front.
    cap(
      (a, v) => {
        // Flush with the forehead, rising to a wave, flat again on top.
        const side = smooth(0.75, 1.35, around(a));
        const wave = 0.012 + 0.052 * sin(clamp01((1 - v) / 0.82) * PI) ** 0.8 + 0.012 * smooth(0.5, 0, v);
        return mix(wave, mix(0.03, 0.011, smooth(0.35, 0.7, v)), side) + strands(a, v, 15, 0.0042) * (1 - 0.5 * side);
      },
      HAIRLINE,
      (a, v) => {
        const lift = exp(-((around(a) / 0.85) ** 2)) * sin(clamp01(v * 1.1) * PI);
        return [0.02 * lift, 0.022 * lift, 0.004 * lift];
      },
    );
  } else if (cut === 1) {
    cap((a, v) => 0.014 + 0.014 * smooth(0.85, 0.2, v) + strands(a, v, 24, 0.0028));
  } else if (cut === 2) {
    cap((a, v) => mix(0.024 + 0.01 * smooth(0.6, 0, v) + 0.01 * smooth(0.5, 0.9, v), 0.014, smooth(1.15, 1.5, around(a)) * smooth(0.25, 0.5, v)) + strands(a, v, 20, 0.003), through([0, 0.35, 0.8, 1.2, 1.5, PI], [0.86, 0.96, 1.26, 1.5, 1.7, 2.1]));
  } else {
    cap(() => (under ? 0.009 : 0.02));
    const rnd = dice(7);
    const n = s.q > 0.7 ? 66 : 40;
    for (let i = 0; i < n; i++) {
      const down = Math.acos(1 - (i + 0.5) * (1.62 / n));
      const a = i * 2.39996;
      if (down > HAIRLINE(around(a)) * 0.98) continue;
      const r = (s.q > 0.7 ? 0.038 : 0.046) + rnd() * 0.012;
      if (under && down < 1.32) continue;
      s.ball(h.at(a, down, 0.026 + rnd() * 0.012), [r, r * 0.94, r], rnd() > 0.6 ? lighter : paint, HEAD, { nu: s.seg(11, 6), nv: s.seg(8, 5) });
    }
  }
  if (cut === 1) {
    const [y, z] = under ? [1.42, 0.2] : [1.742, 0.058];
    s.ball([0, y, z], [0.071, 0.066, 0.064], paint, HEAD, { nu: 26, nv: 14, warp: (p) => {
      const q = under ? 1 : 2;
      const a = Math.atan2(p[0], p[q]);
      const k = 1 + 0.04 * sin(a * 5 + Math.hypot(p[0], p[q]) * 90);
      p[0] *= k; p[q] *= k;
    } });
    s.cord(Array.from({ length: 10 }, (_, i): V3 => (under ? [sin((i / 10) * PI * 2) * 0.043, y + cos((i / 10) * PI * 2) * 0.043, z - 0.036] : [sin((i / 10) * PI * 2) * 0.049, y - 0.034 + cos((i / 10) * PI * 2) * 0.012, z + cos((i / 10) * PI * 2) * 0.047])), 0.009, { c: look.color, rough: 0.6 }, HEAD, { loop: true, nv: 20 });
  }
  if (cut === 2) {
    // Long hair down the back, over the shoulders.
    const wave = (a: number, v: number) => 0.008 * sin(v * 9 + a * 3) + 0.0045 * sin(a * 26 + v * 4);
    const fall: Follow = (_x, y) => {
      const k = smooth(1.36, 1.16, y) * 0.75;
      return [J.head, 1 - k, J.chest, k];
    };
    for (const [out, len, side] of [[0.029, 0, 1.42], [0.01, 0.02, 1.62]] as const) {
      s.grid(s.seg(40, 16), s.seg(16, 8), (u, v) => {
        const a = mix(side, PI * 2 - side, u);
        const back = 1 - abs(u - 0.5) * 2;
        const y = mix(1.665, 1.075 + 0.05 * (1 - smooth(0, 0.35, back)) + len, v);
        const ends = sin(clamp01(v) * PI * 0.5);
        const round = y > HEAD_Y ? sqrt(1 - ((y - HEAD_Y) / h.r[1]) ** 2) : 1;
        const [rx, rz] = [h.r[0] * mix(round, 0.8, smooth(0.35, 1, ends)) + out, h.r[2] * mix(round, 0.62, smooth(0.35, 1, ends)) + out];
        const w = wave(a, v) - 0.03 * smooth(0.82, 1, v) - (u < 0.03 || u > 0.97 ? 0.012 : 0) - 0.03 * smooth(0.1, 0, v);
        return [sin(a) * (rx + w), y, -cos(a) * (rz + w) + 0.032 * smooth(0.35, 1, ends)];
      }, { paint: out > 0.01 ? paint : lighter, follow: fall, dye: (_x, y, _z, c) => {
        const k = mix(0.8, 1.08, smooth(1.05, 1.6, y));
        c[0] *= k; c[1] *= k; c[2] *= k;
      } });
    }
  }
}

// ───────────────────────── hands and shoes ─────────────────────────

export function hand(s: Sculpt, b: Build, side: Side, paint: Paint, fat = 0): void {
  const x = side * SHOULDER_X[b];
  const j = side < 0 ? J.foreL : J.foreR;
  const k = b === "woman" ? 0.88 : 1;
  s.ball([x, 0.722, -0.002], [(0.0175 + fat) * k, 0.036, (0.032 + fat) * k], paint, j, { nu: 12, nv: 8, square: 0.8 });
  if (s.q > 0.7) {
    for (let i = 0; i < 4; i++) {
      const z = (-0.0225 + i * 0.0148) * k;
      const long = [0.043, 0.049, 0.046, 0.036][i]!;
      s.cord([[x, 0.708, z], [x - side * 0.002, 0.69, z * 1.04], [x - side * 0.007, 0.69 - long * 0.55, z * 1.02], [x - side * 0.018, 0.69 - long * 0.95, z]], (t) => (0.0086 + fat * 0.6) * k * (t > 0.86 ? sqrt(1 - ((t - 0.86) / 0.145) ** 2) : 1), paint, j, { nu: 7, nv: 8 });
    }
  } else s.ball([x - side * 0.006, 0.682, 0], [(0.013 + fat) * k, 0.036, (0.029 + fat) * k], paint, j, { nu: 8, nv: 6, square: 0.8 });
  s.cord([[x - side * 0.004, 0.735, -0.02 * k], [x - side * 0.008, 0.716, -0.039 * k], [x - side * 0.013, 0.694, -0.046 * k]], (t) => (0.0098 + fat * 0.6) * k * (t > 0.8 ? sqrt(1 - ((t - 0.8) / 0.205) ** 2) : 1), paint, j, { nu: 7, nv: 6 });
}

export interface ShoeStyle {
  upper: Paint;
  sole: Paint;
  /** Height of the shaft above the ankle (m): 0 = low shoe. */
  shaft?: number;
  shaftWide?: number;
  /** Sole thickness. */
  thick?: number;
  laces?: Paint;
  toe?: Paint;
  /** Round, broad toe (1) or a slim pointed one (0). */
  broad?: number;
  /** High heel (m). */
  heel?: number;
  trim?: Paint;
  /** Low cut that shows the foot (pumps, sandals): skin colour. */
  open?: Paint;
}

/** One shoe around the ankle joint, pointing forward. */
export function shoe(s: Sculpt, b: Build, side: Side, o: ShoeStyle): void {
  const j = side < 0 ? J.footL : J.footR;
  const x0 = side * LEG_X;
  const broad = o.broad ?? 0.6;
  const k = b === "woman" ? 0.88 : 1;
  const [back, front] = [0.084 * k, -(0.176 + 0.02 * (1 - broad)) * k];
  const thick = o.thick ?? 0.022;
  const [w0, w1] = [0.043 * k, mix(0.047, 0.061, broad) * k];
  // Half width along the shoe (t: heel 0 → toe 1), and how high the upper is there.
  const wide = (t: number) => {
    const body = mix(w0, w1, smooth(0.15, 0.68, t)) * mix(1, 0.88, smooth(0.35, 0.45, t) * smooth(0.6, 0.5, t));
    return body * sqrt(1 - clamp01((0.16 - t) / 0.16) ** 2) * pow01(1 - clamp01((t - 0.62) / 0.38) ** (1.8 + broad * 0.5), mix(0.72, 0.5, smooth(0, 0.5, broad)));
  };
  const lift = o.heel ?? 0;
  const arch = (t: number) => lift * (1 - smooth(0.15, 0.72, t));
  const high = (t: number) => mix(o.open ? 0.045 : 0.088, 0.04 + 0.014 * broad, smooth(0.22, 0.8, t));
  // Closer together at heel and toe, where the shape turns.
  const along = (v: number) => 0.5 - 0.5 * cos(PI * v);
  // Sole: down one side of the outline and back up the other; raised at the back for heels.
  const rim = [[0, 0], [0.96, 0], [1, 0.005], [1, thick - 0.004], [0.97, thick], [0, thick]] as const;
  s.grid(s.seg(40, 18), rim.length - 1, (u, v) => {
    const t = along(u < 0.5 ? u * 2 : 2 - u * 2);
    const [k, y] = rim[Math.round(v * (rim.length - 1))]!;
    const middle = (back + front) / 2;
    return [x0 + (u < 0.5 ? 1 : -1) * (wide(t) + 0.004) * k, y + arch(t), middle + (mix(back + 0.004, front - 0.004, t) - middle) * k];
  }, { paint: o.sole, follow: j, ring: true });
  if (lift) s.lathe([[0.008, 0], [0.007, lift * 0.5], [0.017, lift + 0.006]], o.sole, j, { m: place(x0, 0, back - 0.02), nu: 10 });
  s.grid(s.seg(18, 10), s.seg(16, 9), (u, v) => {
    const [a, t] = [u * PI * 2, 0.001 + along(v) * 0.998];
    const [ca, sa] = [cos(a), sin(a)];
    const w = Math.max(0.0008, wide(t));
    // Full width where it meets the sole, rounded over the foot, rolling down at toe and heel.
    const roll = sqrt(1 - clamp01((t - 0.78) / 0.22) ** 2) * (1 - clamp01((0.1 - t) / 0.1) ** 3);
    return [x0 + w * Math.sign(sa) * abs(sa) ** (ca > 0 ? 0.62 : 0.4), thick - 0.003 + arch(t) + (ca > 0 ? high(t) * ca ** 0.8 * roll : 0), mix(back, front, t)];
  }, {
    paint: o.upper, follow: j, ring: true,
    cell: o.toe || o.open ? (iu, iv, nu, nv) => {
      const [t, up] = [along((iv + 0.5) / nv), cos(((iu + 0.5) / nu) * PI * 2)];
      if (o.toe && t > 0.74) return o.toe;
      if (o.open && up > 0.25 && t > 0.1 && t < 0.66) return o.open;
      return null;
    } : undefined,
  });
  if (o.shaft) {
    const w = o.shaftWide ?? 0;
    const top = Y.ankle + o.shaft;
    const leg = new Shell([
      { y: 0.045, rx: 0.04 * k, rz: 0.056 * k, x: x0, z: 0.012 }, { y: Y.ankle, rx: 0.048 * k + w, rz: 0.062 * k + w, x: x0, z: 0.004 },
      { y: Math.min(top, Y.ankle + 0.07), rx: 0.051 * k + w, rz: 0.057 * k + w, x: x0 }, { y: Math.max(top, Y.ankle + 0.0701), rx: (0.05 + 0.055 * o.shaft) * k + w, rz: (0.054 + 0.06 * o.shaft) * k + w, x: x0, z: 0.006 },
    ], (_x, y) => {
      // The shaft bends with the ankle.
      const t = smooth(0.08, 0.13, y);
      return [j, 1 - t, side < 0 ? J.shinL : J.shinR, t];
    });
    leg.skin(s, o.upper, { nu: 20, nv: 8, y1: top });
    leg.band(s, top - 0.022, top + 0.002, 0.005, o.trim ?? o.upper, { nu: 20 });
    // The inside, so nobody sees through the rim.
    leg.skin(s, { c: "#1b1614", rough: 0.95 }, { nu: 16, nv: 2, y0: top - 0.05, y1: top, off: -0.004 });
  }
  if (o.laces) for (let i = 0; i < 4; i++) {
    const t = 0.36 + i * 0.075;
    const [w, y, z] = [wide(t) * 0.4, thick + high(t) - 0.0025, mix(back, front, t)];
    s.cord([[x0 - w, y - 0.0025, z], [x0, y + 0.0015, z - 0.003], [x0 + w, y - 0.0025, z]], 0.0042, o.laces, j, { nu: 6, nv: 5 });
  }
}
const pow01 = (x: number, e: number) => Math.max(0, x) ** e;
