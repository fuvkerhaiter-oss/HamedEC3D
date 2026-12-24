/** Hats and things worn on the back (ids in lib/club/wardrobe.ts). */
import * as THREE from "three";
import { J } from "./rig";
import { SIDES, torso, type Side } from "./body";
import { GOLD, SILVER, tone, type Fitting } from "./outfits";
import { clamp01, mix, place, smooth, type Follow, type Paint, type Sculpt, type V3 } from "./sculpt";

const { PI, sin, cos, abs } = Math;
const H = J.head;

/** Hats that sit over the hair: the hair under them stays flat. */
export const COVERS = new Set(["cap", "explorer", "topper", "crown", "diamond"]);

/** Cut stone with flat faces. */
function gem(s: Sculpt, at: V3, r: number, paint: Paint, follow: Follow, m?: THREE.Matrix4): void {
  const t = new THREE.Matrix4().makeTranslation(at[0], at[1], at[2]);
  if (m) t.multiply(m);
  s.lathe([[0.0004, -r], [r * 0.86, r * 0.12], [r * 0.52, r * 0.5], [0.0004, r * 0.54]], paint, follow, { m: t, nu: 6, sharp: true });
}
const pearl: Paint = { c: "#fff8ec", rough: 0.12, glow: 0.12 };
const circle = (n: number, r: number, y: number, k = 1): V3[] => Array.from({ length: n }, (_, i) => [sin((i / n) * PI * 2) * r, y, -cos((i / n) * PI * 2) * r * k] as const);

const HATS: Record<string, (f: Fitting) => void> = {
  none() {},

  cap(f) {
    const { s, h, tint } = f;
    const cloth: Paint = { c: tint, rough: 0.8 };
    const dark: Paint = { c: tone(tint, 0.65), rough: 0.8 };
    const edge = 1.2;
    s.grid(s.seg(42, 18), s.seg(14, 8), (u, v) => {
      const a = u * PI * 2 - PI;
      const seam = 0.0016 * abs(sin(a * 3)) ** 0.3;
      return h.at(a, 0.001 + v * edge, 0.0255 + seam + 0.01 * smooth(0.4, 0.9, v) * smooth(1.2, 0, abs(a)));
    }, { paint: cloth, follow: H, ring: true });
    s.ball(h.at(0, 0, 0.03), [0.013, 0.007, 0.013], dark, H, { nu: 12, nv: 6 });
    // Sweatband, then the peak: top and underside, curved like a real one.
    s.cord(Array.from({ length: 16 }, (_, i): V3 => h.at((i / 16) * PI * 2, edge - 0.012, 0.0255)), 0.0055, dark, H, { loop: true, nv: 40, nu: 6, flat: 1.6 });
    const peak = (out: number, a: number, low: number): V3 => {
      const p = h.at(a, edge - 0.03, 0.022);
      const reach = 0.102 * out * (1 - (a / 1.12) ** 2 * 0.82);
      return [p[0] * (1 + out * 0.1), p[1] - 0.012 * out - (a / 1.1) ** 2 * 0.032 * out - low, p[2] - reach];
    };
    s.grid(s.seg(22, 10), 9, (u, v) => {
      const a = mix(-1.1, 1.1, u);
      const k = Math.round(v * 9);
      return k <= 4 ? peak(k / 4, a, 0) : peak((9 - k) / 4, a, 0.006);
    }, { paint: dark, follow: H });
    const front = h.shell;
    const y = 1.642;
    const z = h.at(0, 0.82, 0.0375);
    for (const [x, dy, r] of [[0, -0.0085, 0.0135], [-0.0185, 0.0045, 0.0062], [-0.0072, 0.0155, 0.0068], [0.0072, 0.0155, 0.0068], [0.0185, 0.0045, 0.0062]] as const) {
      const p = front.at(x / 0.13, y + dy, 0);
      s.ball([p[0] * 1.02, p[1], z[2] + (y + dy - z[1]) * 0.78 + abs(x) * 0.35], [r, r, 0.004], { c: "#fff6e6", rough: 0.6 }, H, { nu: 10, nv: 6, m: place(0, 0, 0, 0.62) });
    }
  },

  ears(f) {
    const { s, h, look } = f;
    const fur: Paint = { c: "#8a5a34", rough: 0.95 };
    const inner: Paint = { c: "#e9a79a", rough: 0.9 };
    const top = look.cut === 3 ? 0.055 : 0.032;
    s.cord([1.36, 1.0, 0.6, 0.2].flatMap((d) => [h.at(-PI / 2, d, top)]).concat([0.2, 0.6, 1.0, 1.36].map((d) => h.at(PI / 2, d, top))), 0.0075, { c: "#3a2416", rough: 0.6 }, H, { nv: 34, flat: 1.7 });
    for (const side of SIDES) {
      const at = h.at(side * PI / 2, 0.72, top + 0.012);
      const ear = (k: number, off: number, paint: Paint) => s.grid(s.seg(16, 8), s.seg(16, 8), (u, v) => {
        const a = u * PI * 2;
        const w = 0.05 * k * sin(PI * clamp01(0.05 + v * 0.95)) ** 0.6 * mix(0.6, 1.05, v);
        // Up a little, over, and down beside the head, broad side to the front.
        const len = v * 0.2 * mix(1, k, 0.5);
        const over = smooth(0, 0.08, len);
        const across = sin(a) * w * mix(0.45, 1, over);
        return [
          at[0] + side * (0.06 * over + len * 0.16 + across * 0.92),
          at[1] + 0.036 * sin(clamp01(len / 0.085) * PI * 0.62) - Math.max(0, len - 0.04) * 0.92 - (1 - k) * 0.016 + across * 0.3,
          at[2] + cos(a) * 0.0085 * k - off + 0.03 * sin(v * PI) * -0.5 - abs(across) * 0.12,
        ];
      }, { paint, follow: H, ring: true });
      ear(1, 0, fur);
      ear(0.66, 0.0062, inner);
    }
  },

  shades(f) {
    const { s, h } = f;
    const frame: Paint = { c: "#f2b632", rough: 0.2, metal: 0.8 };
    const glass: Paint = { c: "#20140f", rough: 0.04 };
    const star = (r: number) => {
      const sh = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const [a, q] = [(i / 10) * PI * 2 + PI / 2, i % 2 ? r * 0.56 : r];
        if (i) sh.lineTo(cos(a) * q, sin(a) * q);
        else sh.moveTo(cos(a) * q, sin(a) * q);
      }
      sh.closePath();
      return sh;
    };
    for (const side of SIDES) {
      const a = side * 0.41;
      s.cut(star(0.062), 0.008, frame, H, { m: h.shell.pin(a, 1.508, 0.0135), bevel: 0.0022, curve: 2 });
      s.cut(star(0.047), 0.005, glass, H, { m: h.shell.pin(a, 1.508, 0.0195), bevel: 0.0015, curve: 2 });
      s.cord([h.shell.at(side * 0.72, 1.525, 0.016), h.shell.at(side * 1.05, 1.525, 0.02), h.shell.at(side * 1.55, 1.515, 0.022), h.shell.at(side * 1.75, 1.49, 0.02)], 0.0045, frame, H, { nv: 16, nu: 6 });
    }
    s.cord([h.shell.at(-0.13, 1.515, 0.014), h.shell.at(0, 1.524, 0.02), h.shell.at(0.13, 1.515, 0.014)], 0.0045, frame, H, { nv: 8, nu: 6 });
  },

  explorer(f) {
    const { s } = f;
    const felt: Paint = { c: "#a5804d", rough: 0.92 };
    const band: Paint = { c: "#4e2f1a", rough: 0.5 };
    const m = place(0, 1.592, 0.006, 0.07);
    s.lathe([[0.183, -0.004], [0.186, 0.03], [0.18, 0.075], [0.163, 0.118], [0.13, 0.146], [0.085, 0.148], [0.04, 0.136], [0.0004, 0.132]], felt, H, { m: m.clone().multiply(new THREE.Matrix4().makeScale(1, 1, 1.06)), nu: 34 });
    s.lathe([[0.187, 0.0], [0.1905, 0.006], [0.1905, 0.03], [0.187, 0.036]], band, H, { m: m.clone().multiply(new THREE.Matrix4().makeScale(1, 1, 1.06)), nu: 34 });
    s.grid(s.seg(44, 20), 9, (u, v) => {
      const a = u * PI * 2;
      const k = Math.round(v * 9);
      const t = k <= 4 ? k / 4 : (9 - k) / 4;
      const r = mix(0.178, 0.305, t);
      const y = 1.597 - 0.012 * t + 0.052 * t * t * sin(a) ** 2 - 0.03 * t * t * cos(a) ** 2 - (k > 4 ? 0.006 : 0);
      return [sin(a) * r, y - cos(a) * -0.012, -cos(a) * r * 1.08 + 0.006];
    }, { paint: felt, follow: H, ring: true });
    // A feather in the band
    s.ball([0.196, 1.655, -0.02], [0.006, 0.062, 0.017], { c: "#d8432e", rough: 0.7 }, H, { nu: 10, nv: 10, m: place(0, 0, 0, 0.5, 0, -0.18), warp: (p) => { p[2] *= 1 - 0.6 * smooth(0, 0.062, p[1]); } });
  },

  headphones(f) {
    const { s, h, tint, look } = f;
    const shell: Paint = { c: "#1f2227", rough: 0.35 };
    const soft: Paint = { c: "#3a3e45", rough: 0.9 };
    const top = look.cut === 3 ? 0.064 : look.cut === 0 ? 0.044 : 0.036;
    const arc = [1.3, 1.0, 0.65, 0.3].map((d) => h.at(-PI / 2, d, top)).concat([[0, h.at(0, 0, top)[1], 0]], [0.3, 0.65, 1.0, 1.3].map((d) => h.at(PI / 2, d, top)));
    s.cord(arc, 0.0085, shell, H, { nv: 40, flat: 2.4, nu: 8 });
    s.cord(arc.slice(2, 7).map((p): V3 => [p[0] * 0.95, p[1] - 0.011, p[2]]), 0.0085, soft, H, { nv: 24, flat: 2.6, nu: 8 });
    for (const side of SIDES) {
      const out = look.cut === 2 ? 0.036 : 0.022;
      const m = place(...(h.shell.at(side * 1.6, 1.492, out) as [number, number, number]), 0, 0, side * (-PI / 2 + 0.06));
      s.lathe([[0.03, -0.012], [0.05, -0.012], [0.058, -0.002], [0.055, 0.01], [0.05, 0.013]], soft, H, { m, nu: 26 });
      s.lathe([[0.053, 0.01], [0.055, 0.022], [0.046, 0.036], [0.026, 0.041], [0.0004, 0.041]], shell, H, { m, nu: 26 });
      s.lathe([[0.034, 0.0385], [0.0385, 0.0425], [0.043, 0.0375]], { c: tint, rough: 0.3, glow: 1.5 }, H, { m, nu: 26 });
      s.lathe([[0.02, 0.041], [0.018, 0.044], [0.0004, 0.045]], { c: tint, rough: 0.35 }, H, { m, nu: 18 });
    }
  },

  topper(f) {
    const { s, tint } = f;
    const silk: Paint = { c: "#15151a", rough: 0.22 };
    const m = place(0, 1.6, 0.004, -0.02, 0, -0.07);
    s.lathe([[0.172, -0.004], [0.166, 0.05], [0.162, 0.13], [0.168, 0.22], [0.182, 0.292], [0.18, 0.299], [0.17, 0.301], [0.09, 0.2985], [0.0004, 0.2985]], silk, H, { m, nu: 40 });
    s.lathe([[0.1735, 0.0], [0.1755, 0.004], [0.17, 0.052], [0.1665, 0.055]], { c: tone(tint, 0.9), rough: 0.25 }, H, { m, nu: 40 });
    s.ball([0.168, 1.62, 0.008], [0.006, 0.02, 0.02], GOLD, H, { square: 0.4, nu: 14, nv: 8, m: place(0, 0, 0, 0, 0, -0.07) });
    s.grid(s.seg(46, 20), 9, (u, v) => {
      const a = u * PI * 2;
      const k = Math.round(v * 9);
      const t = k <= 4 ? k / 4 : (9 - k) / 4;
      const r = mix(0.166, 0.252, t);
      return [sin(a) * r, 0.002 + 0.044 * t ** 2.4 * sin(a) ** 2 - 0.012 * t * cos(a) ** 2 - (k > 4 ? 0.007 : 0), -cos(a) * r * 1.08];
    }, { paint: silk, follow: H, ring: true, m });
  },

  crown(f) {
    const { s } = f;
    const [R, y0] = [0.158, 1.622];
    const m = place(0, y0, 0.012, -0.06);
    const at = (a: number, r: number, y: number): V3 => {
      const p = new THREE.Vector3(sin(a) * r, y, -cos(a) * r * 1.03).applyMatrix4(m);
      return [p.x, p.y, p.z];
    };
    const ring = (r: number, y: number) => circle(24, r, y, 1.03);
    // Velvet cap
    s.lathe([[R - 0.008, 0.01], [R + 0.004, 0.05], [R - 0.012, 0.088], [R * 0.62, 0.112], [R * 0.2, 0.1], [0.0004, 0.094]], { c: "#9c1324", rough: 0.96 }, H, { m, nu: 34, oval: 1.03 });
    // Band
    s.lathe([[R, 0], [R + 0.006, 0.0], [R + 0.0075, 0.004], [R + 0.0085, 0.036], [R + 0.006, 0.04], [R, 0.04]], GOLD, H, { m, nu: 48, oval: 1.03, sharp: true });
    for (const y of [0.002, 0.038]) s.cord(ring(R + 0.0085, y), 0.0046, GOLD, H, { loop: true, nv: 60, nu: 6, m });
    const stones: Paint[] = [{ c: "#e0173a", rough: 0.06, glow: 0.6 }, { c: "#1d7df0", rough: 0.06, glow: 0.6 }, { c: "#12b36e", rough: 0.06, glow: 0.6 }];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * PI * 2;
      const big = i % 3 === 0;
      const face = m.clone().setPosition(0, 0, 0).multiply(place(0, 0, 0, -PI / 2, -a, 0));
      s.ball(at(a, R + 0.009, 0.02), big ? [0.0115, 0.0135, 0.007] : [0.0075, 0.0085, 0.005], big ? stones[(i / 3) % 3]! : pearl, H, { nu: big ? 8 : 10, nv: big ? 5 : 8, m: place(0, 0, 0, 0, -a, 0) });
      if (big) s.lathe([[0.0125, 0], [0.0148, 0.0025], [0.0138, 0.005]], GOLD, H, { m: new THREE.Matrix4().makeTranslation(...(at(a, R + 0.0055, 0.02) as [number, number, number])).multiply(face), nu: 14 });
    }
    // Eight lilies and points with pearls
    const lily = new THREE.Shape();
    lily.moveTo(-0.013, 0);
    lily.bezierCurveTo(-0.01, 0.02, -0.034, 0.016, -0.031, 0.036);
    lily.bezierCurveTo(-0.028, 0.049, -0.013, 0.043, -0.012, 0.034);
    lily.bezierCurveTo(-0.018, 0.052, -0.008, 0.068, 0, 0.08);
    lily.bezierCurveTo(0.008, 0.068, 0.018, 0.052, 0.012, 0.034);
    lily.bezierCurveTo(0.013, 0.043, 0.028, 0.049, 0.031, 0.036);
    lily.bezierCurveTo(0.034, 0.016, 0.01, 0.02, 0.013, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * PI * 2;
      const lean = m.clone().multiply(place(sin(a) * (R + 0.002), 0.036, -cos(a) * (R + 0.002) * 1.03, 0, -a, 0)).multiply(place(0, 0, 0, -0.16, PI, 0));
      const on = (z: number, y: number): V3 => { const p = new THREE.Vector3(0, y, z).applyMatrix4(lean); return [p.x, p.y, p.z]; };
      if (i % 2 === 0) {
        s.cut(lily, 0.008, GOLD, H, { m: lean, bevel: 0.002, curve: 5 });
        s.ball(on(0.0085, 0.036), [0.006, 0.008, 0.005], stones[(i / 2) % 3]!, H, { nu: 8, nv: 5 });
        s.ball(on(0, 0.0835), [0.0072, 0.0072, 0.0072], pearl, H, { nu: 10, nv: 8 });
      } else {
        s.cut(new THREE.Shape([new THREE.Vector2(-0.02, 0), new THREE.Vector2(0.02, 0), new THREE.Vector2(0.004, 0.036), new THREE.Vector2(-0.004, 0.036)]), 0.007, GOLD, H, { m: lean, bevel: 0.002 });
        s.ball(on(0.0035, 0.043), [0.0095, 0.0095, 0.0095], pearl, H, { nu: 12, nv: 8 });
      }
    }
    // Two arches that meet under a star
    for (const turn of [0, PI / 2]) {
      const arch = (t: number, up = 0): V3 => at(turn, t * (R + 0.006 + up * 0.7), 0.045 + 0.112 * (1 - abs(t) ** 2.6) - 0.012 * (1 - Math.min(1, abs(t) / 0.3)) + up * 0.7);
      const pts = [-1, -0.96, -0.85, -0.7, -0.35, 0, 0.35, 0.7, 0.85, 0.96, 1].map((t) => arch(t));
      s.cord(pts, 0.0062, GOLD, H, { nv: 44, nu: 7, flat: 1.5 });
      for (const t of [-0.86, -0.7, -0.5, 0.5, 0.7, 0.86]) s.ball(arch(t, 0.009), [0.0062, 0.0062, 0.0062], pearl, H, { nu: 8, nv: 6 });
    }
    s.ball(at(0, 0, 0.163), [0.0165, 0.0165, 0.0165], GOLD, H, { nu: 16, nv: 12 });
    const top = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const [a, q] = [(i / 10) * PI * 2 + PI / 2, i % 2 ? 0.0095 : 0.022];
      if (i) top.lineTo(cos(a) * q, sin(a) * q);
      else top.moveTo(cos(a) * q, sin(a) * q);
    }
    s.cut(top, 0.008, { ...GOLD, glow: 0.15 }, H, { m: m.clone().multiply(place(0, 0.196, 0.004, 0, PI, 0)), bevel: 0.002, curve: 2 });
  },

  laurel(f) {
    const { s, h, look } = f;
    const off = look.cut === 3 ? 0.052 : look.cut === 0 ? 0.034 : 0.03;
    const line = (t: number, side: Side): V3 => h.at(side * mix(PI - 0.18, 0.2, t), mix(1.32, 1.02, smooth(0.1, 0.8, t)), off);
    for (const side of SIDES) {
      s.cord(Array.from({ length: 9 }, (_, i) => line(i / 8, side)), 0.0042, GOLD, H, { nv: 34, nu: 6 });
      const n = 11;
      for (let i = 0; i < n; i++) {
        const t = 0.05 + (i / n) * 0.93;
        const [p, q] = [new THREE.Vector3(...line(t, side)), new THREE.Vector3(...line(Math.min(1, t + 0.04), side))];
        const dir = q.sub(p).normalize();
        const out = new THREE.Vector3(p.x, (p.y - 1.5) * 0.6, p.z).normalize();
        for (const k of [-1, 1]) {
          const across = new THREE.Vector3().crossVectors(dir, out).multiplyScalar(k);
          const y = dir.clone().multiplyScalar(0.78).addScaledVector(across, 0.62).addScaledVector(out, 0.2).normalize();
          const z = out.clone().addScaledVector(y, -out.dot(y)).normalize();
          const m = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z);
          const at = p.clone().addScaledVector(y, 0.026);
          s.ball([at.x, at.y, at.z], [0.0125, 0.03, 0.0036], i % 3 ? GOLD : { ...GOLD, c: "#f7d37c" }, H, { nu: 8, nv: 9, m, warp: (v) => { v[0] *= 1 - 0.55 * smooth(0, 0.03, v[1]); v[2] += v[0] * v[0] * 6; } });
        }
      }
    }
    s.ball(h.at(PI, 1.32, off), [0.016, 0.012, 0.01], GOLD, H, { nu: 10, nv: 8 });
  },

  diamond(f) {
    const { s } = f;
    const metal: Paint = { c: "#eef2f6", rough: 0.12, metal: 1 };
    const ice: Paint = { c: "#e6f6ff", rough: 0.02, glow: 0.75 };
    const blue: Paint = { c: "#7fc8ff", rough: 0.02, glow: 1.1 };
    const [R, y0] = [0.158, 1.622];
    const m = place(0, y0, 0.012, -0.07);
    const at = (a: number, r: number, y: number): V3 => {
      const p = new THREE.Vector3(sin(a) * r, y, -cos(a) * r * 1.03).applyMatrix4(m);
      return [p.x, p.y, p.z];
    };
    s.lathe([[R - 0.002, 0], [R + 0.006, 0], [R + 0.007, 0.024], [R - 0.002, 0.024]], metal, H, { m, nu: 48, oval: 1.03, sharp: true });
    const n = 16;
    const high = (a: number) => 0.062 + 0.088 * Math.max(0, cos(a)) ** 1.6 + 0.016 * Math.max(0, -cos(a));
    for (let i = 0; i < n * 2; i++) gem(s, at((i / (n * 2)) * PI * 2, R + 0.0085, 0.012), 0.0072, ice, H, place(0, 0, 0, -PI / 2, -(i / (n * 2)) * PI * 2, 0));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2;
      const tall = i % 2 === 0;
      const y = high(a) * (tall ? 1 : 0.62);
      const d = (PI * 2) / n;
      // Two slim stems lean together under a stone
      for (const k of [-0.5, 0.5]) s.cord([at(a + d * k, R + 0.004, 0.022), at(a + d * k * 0.75, R + 0.008, 0.022 + y * 0.45), at(a, R + 0.013, 0.022 + y * 0.86)], 0.0029, metal, H, { nv: 8, nu: 5 });
      gem(s, at(a, R + 0.0125, 0.03 + y), tall ? 0.0165 : 0.0105, tall ? ice : blue, H);
      if (tall && cos(a) > 0.3) gem(s, at(a, R + 0.011, 0.022 + y * 0.4), 0.0098, blue, H, place(0, 0, 0, -PI / 2, -a, 0));
    }
    gem(s, at(0, R + 0.013, 0.082), 0.021, { c: "#4aa8ff", rough: 0.02, glow: 1.2 }, H, place(0, 0, 0, -PI / 2, 0, 0));
  },
};

// ───────────────────────── on the back ─────────────────────────

/** Two shoulder straps over whatever is worn, joined behind. */
function straps(f: Fitting, paint: Paint, buckle: Paint): void {
  const sh = torso(f.b, 0.034);
  for (const side of SIDES) {
    sh.strip(f.s, [[side * 1.75, 0.96], [side * 1.2, 0.985], [side * 0.86, 1.06], [side * 0.86, 1.16], [side * 1.1, 1.215], [side * 1.6, 1.236], [side * 2.2, 1.205], [side * 2.5, 1.15]], 0.03, 0.007, paint, { nv: 40 });
    f.s.ball(sh.at(side * 0.87, 1.075, 0.012), [0.019, 0.011, 0.005], buckle, J.chest, { square: 0.4, nu: 12, nv: 6, m: sh.facing(side * 0.87, 1.075) });
  }
}

/** Hanging cloth, tied to the chest at the top and to the two swinging joints below. */
const HANG: Follow = (_x, y) => {
  const a = smooth(1.235, 1.1, y);
  const b = smooth(0.98, 0.68, y);
  return [J.chest, 1 - a, J.backA, a * (1 - b), J.backB, a * b];
};

/** Cape around the shoulders. `len`: height of the hem, `train`: how far it lies behind. */
function cloak(f: Fitting, o: { hem: number; train: number; cloth: Paint; lining: Paint; wide: number }): (side: Side, t: number, off?: number) => V3 {
  const { s, b } = f;
  const k = b === "man" ? 1 : 0.88;
  const rows = [
    // height, opening angle, half width, half depth
    [1.27, 0.62, 0.1, 0.1], [1.252, 0.95, 0.135, 0.118], [1.228, 1.42, 0.205, 0.142], [1.17, 1.8, 0.248, 0.165], [1.05, 1.86, 0.262, 0.182], [0.75, 1.82, 0.285 * o.wide, 0.215],
    [mix(0.75, o.hem, 0.6), 1.79, 0.32 * o.wide, 0.24 + o.train * 0.25], [o.hem, 1.77, 0.345 * o.wide, 0.265 + o.train],
  ] as const;
  const n = rows.length - 1;
  const pick = (v: number, i: 0 | 1 | 2 | 3) => {
    const x = clamp01(v) * n;
    const j = Math.min(n - 1, Math.floor(x));
    const t = x - j;
    // Smooth between rows
    const [p0, p1, p2, p3] = [rows[Math.max(0, j - 1)]![i], rows[j]![i], rows[j + 1]![i], rows[Math.min(n, j + 2)]![i]];
    return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  };
  const at = (a01: number, v: number, off = 0): V3 => {
    const gap = pick(v, 1);
    const a = mix(gap, PI * 2 - gap, a01);
    const fold = smooth(0.3, 0.75, v) * (0.02 * sin(a01 * PI * 11) + 0.009 * sin(a01 * PI * 23 + v * 4));
    const [rx, rz] = [pick(v, 2) * k + fold + off, pick(v, 3) * k + fold + off];
    return [sin(a) * rx, pick(v, 0), -cos(a) * rz];
  };
  // Cloth and lining share the same folds point for point, so the lining never shows through.
  const [nu, nv] = [s.seg(50, 26), s.seg(26, 14)];
  s.grid(nu, nv, (u, v) => at(u, v), { paint: o.cloth, follow: HANG });
  s.grid(nu, nv, (u, v) => at(u, v, -0.008), { paint: o.lining, follow: HANG });
  for (const side of SIDES) s.ball([side * 0.058 * k, 1.243, -0.108 * k], [0.0165, 0.0165, 0.008], GOLD, J.chest, { nu: 14, nv: 8 });
  s.cord([[-0.058 * k, 1.243, -0.113 * k], [0, 1.226, -0.13 * k], [0.058 * k, 1.243, -0.113 * k]], 0.0048, GOLD, J.chest, { nv: 14, nu: 6 });
  return (side, t, off = 0) => at(side < 0 ? 1 : 0, t, off);
}

const BACKS: Record<string, (f: Fitting) => void> = {
  none() {},

  pack(f) {
    const { s, tint } = f;
    const cloth: Paint = { c: tint, rough: 0.82 };
    const dark: Paint = { c: tone(tint, 0.55), rough: 0.8 };
    const leather: Paint = { c: "#8b5a2f", rough: 0.5 };
    straps(f, dark, SILVER);
    s.ball([0, 1.07, 0.208], [0.13, 0.168, 0.07], cloth, J.chest, { square: 0.42, nu: 30, nv: 20 });
    s.ball([0, 1.0, 0.272], [0.095, 0.075, 0.028], cloth, J.chest, { square: 0.38, nu: 24, nv: 14 });
    s.ball([0, 1.052, 0.279], [0.097, 0.03, 0.027], dark, J.chest, { square: 0.4, nu: 24, nv: 10 });
    s.ball([0, 1.17, 0.215], [0.133, 0.072, 0.077], dark, J.chest, { square: 0.5, nu: 28, nv: 14 });
    for (const side of SIDES) {
      s.ball([side * 0.055, 1.125, 0.288], [0.011, 0.05, 0.005], leather, J.chest, { square: 0.4, nu: 10, nv: 8 });
      s.ball([side * 0.055, 1.092, 0.293], [0.0135, 0.0095, 0.005], GOLD, J.chest, { square: 0.4, nu: 10, nv: 6 });
      s.ball([side * 0.137, 1.0, 0.205], [0.02, 0.06, 0.042], dark, J.chest, { square: 0.5, nu: 14, nv: 10 });
    }
    s.cord([[-0.03, 1.235, 0.175], [-0.022, 1.272, 0.172], [0.022, 1.272, 0.172], [0.03, 1.235, 0.175]], 0.007, leather, J.chest, { nv: 14 });
    for (const [x, y, r] of [[0, 0.988, 0.0165], [-0.021, 1.006, 0.0075], [-0.008, 1.018, 0.0082], [0.008, 1.018, 0.0082], [0.021, 1.006, 0.0075]] as const) s.ball([x, y, 0.299], [r, r * 0.9, 0.004], { c: "#fff4e0", rough: 0.6 }, J.chest, { nu: 10, nv: 6 });
  },

  jetpack(f) {
    const { s } = f;
    const white: Paint = { c: "#eef1f3", rough: 0.28 };
    const red: Paint = { c: "#e2472f", rough: 0.26 };
    const steel: Paint = { c: "#8f99a3", rough: 0.24, metal: 1 };
    straps(f, { c: "#2b3037", rough: 0.7 }, SILVER);
    s.ball([0, 1.09, 0.178], [0.055, 0.13, 0.04], { c: "#4a525b", rough: 0.45 }, J.chest, { square: 0.35, nu: 18, nv: 12 });
    for (const side of SIDES) {
      const m = place(side * 0.074, 0.93, 0.212);
      s.lathe([[0.03, 0], [0.056, 0.022], [0.06, 0.06], [0.06, 0.22]], white, J.chest, { m, nu: 24 });
      s.lathe([[0.0605, 0.22], [0.057, 0.262], [0.04, 0.312], [0.018, 0.342], [0.0004, 0.35]], red, J.chest, { m, nu: 24 });
      s.lathe([[0.061, 0.085], [0.0635, 0.088], [0.0635, 0.112], [0.061, 0.115]], red, J.chest, { m, nu: 24 });
      s.lathe([[0.061, 0.21], [0.0635, 0.213], [0.0635, 0.222], [0.061, 0.225]], steel, J.chest, { m, nu: 24 });
      s.lathe([[0.046, -0.052], [0.043, -0.05], [0.026, -0.012], [0.03, 0.006]], steel, J.chest, { m, nu: 20 });
      s.lathe([[0.0004, -0.05], [0.036, -0.042], [0.024, -0.012]], { c: "#ffb347", glow: 3 }, J.chest, { m, nu: 16 });
      s.lathe([[0.0004, -0.15], [0.012, -0.1], [0.026, -0.06], [0.03, -0.046]], { c: "#ff8a2a", glow: 2.2 }, J.chest, { m, nu: 14 });
      s.cut(new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.062 * side, -0.045), new THREE.Vector2(0.062 * side, -0.005), new THREE.Vector2(0, 0.085)]), 0.009, red, J.chest, { m: place(side * 0.13, 0.985, 0.207), bevel: 0.002 });
      s.cord([[side * 0.03, 1.2, 0.216], [side * 0.012, 1.17, 0.24], [side * 0.02, 1.12, 0.228]], 0.0062, steel, J.chest, { nv: 10 });
    }
    s.ball([0, 1.125, 0.219], [0.0145, 0.0145, 0.006], { c: "#54e0c0", glow: 2.2 }, J.chest, { nu: 12, nv: 8 });
  },

  guitar(f) {
    const { s, tint } = f;
    const lacquer: Paint = { c: tint, rough: 0.12 };
    const wood: Paint = { c: "#5b3219", rough: 0.4 };
    const m = place(0.03, 1.0, 0.212, -0.1, 0, 0.66);
    const body = new THREE.Shape();
    body.moveTo(0.03, 0.135);
    body.bezierCurveTo(0.075, 0.2, 0.125, 0.155, 0.098, 0.09);
    body.bezierCurveTo(0.08, 0.045, 0.095, 0.02, 0.12, -0.035);
    body.bezierCurveTo(0.15, -0.115, 0.075, -0.165, 0, -0.165);
    body.bezierCurveTo(-0.08, -0.165, -0.15, -0.12, -0.122, -0.035);
    body.bezierCurveTo(-0.1, 0.02, -0.085, 0.05, -0.102, 0.105);
    body.bezierCurveTo(-0.13, 0.19, -0.07, 0.2, -0.03, 0.135);
    body.closePath();
    s.cut(body, 0.042, lacquer, J.chest, { m, bevel: 0.008, curve: 12 });
    const guard = new THREE.Shape();
    guard.moveTo(0.028, 0.11);
    guard.bezierCurveTo(0.09, 0.13, 0.06, 0.05, 0.07, 0.0);
    guard.bezierCurveTo(0.1, -0.07, 0.05, -0.1, 0.005, -0.06);
    guard.lineTo(-0.034, -0.05);
    guard.lineTo(-0.034, 0.09);
    s.cut(guard, 0.004, { c: "#fbf5e8", rough: 0.3 }, J.chest, { m: m.clone().multiply(place(0, 0, 0.042)), bevel: 0.001, curve: 8 });
    const on = (x: number, y: number, z: number) => m.clone().multiply(place(x, y, z));
    s.ball([0, 0, 0], [0.018, 0.235, 0.0115], wood, J.chest, { square: 0.4, nu: 12, nv: 14, m: on(0, 0.27, 0.044) });
    for (let i = 0; i < 11; i++) s.ball([0, 0, 0], [0.0175, 0.0013, 0.002], SILVER, J.chest, { square: 0.5, nu: 6, nv: 4, m: on(0, 0.13 + 0.36 * (1 - 0.86 ** i) * 1.22, 0.0552) });
    s.ball([0, 0, 0], [0.028, 0.055, 0.009], lacquer, J.chest, { square: 0.5, nu: 14, nv: 10, m: on(0.005, 0.54, 0.04) });
    for (let i = 0; i < 3; i++) for (const side of SIDES) s.ball([0, 0, 0], [0.0085, 0.006, 0.006], SILVER, J.chest, { nu: 8, nv: 6, m: on(0.005 + side * 0.034, 0.515 + i * 0.026, 0.04) });
    for (const y of [0.075, 0.02, -0.03]) s.ball([0, 0, 0], [0.03, 0.0085, 0.006], { c: "#1b1b1f", rough: 0.35 }, J.chest, { square: 0.4, nu: 14, nv: 8, m: on(0, y, 0.049) });
    s.ball([0, 0, 0], [0.034, 0.011, 0.008], SILVER, J.chest, { square: 0.4, nu: 14, nv: 8, m: on(0, -0.082, 0.047) });
    for (const x of [-0.0105, -0.0035, 0.0035, 0.0105]) s.cord([[x, -0.08, 0.058], [x, 0.2, 0.0605], [x, 0.5, 0.0535]], 0.0009, SILVER, J.chest, { m, nu: 4, nv: 4 });
    for (const [x, y] of [[0.066, -0.075], [0.082, -0.045]] as const) s.ball([0, 0, 0], [0.0105, 0.0105, 0.009], { c: "#f4efe2", rough: 0.3 }, J.chest, { nu: 12, nv: 8, m: on(x, y, 0.05) });
    // Strap across the chest
    const sh = torso(f.b, 0.033);
    sh.strip(s, [[-1.7, 1.232], [-1.1, 1.215], [-0.6, 1.14], [0, 1.04], [0.7, 0.95], [1.5, 0.905], [2.2, 0.91]], 0.032, 0.007, { c: "#26211e", rough: 0.6 }, { nv: 40 });
    sh.strip(s, [[-1.7, 1.232], [-2.3, 1.2], [-2.7, 1.14]], 0.032, 0.007, { c: "#26211e", rough: 0.6 }, { nv: 14 });
  },

  cape(f) {
    const cloth: Paint = { c: f.tint, rough: 0.6 };
    cloak(f, { hem: 0.24, train: 0.02, cloth, lining: { c: tone(f.tint, 0.45), rough: 0.7 }, wide: 1 });
  },

  mantle(f) {
    const { s, b, tint } = f;
    const k = b === "man" ? 1 : 0.88;
    const velvet: Paint = { c: tone(tint, 0.66), rough: 0.96 };
    const fur: Paint = { c: "#fbf6ec", rough: 0.98 };
    const edge = cloak(f, { hem: 0.045, train: 0.2, cloth: velvet, lining: { c: "#f3e6c8", rough: 0.55 }, wide: 1.12 });
    for (const side of SIDES) {
      // White fur down both edges
      s.cord(Array.from({ length: 14 }, (_, i) => edge(side, mix(0.36, 1, i / 13), 0.004)), (t) => 0.026 * Math.min(1, 6 * t + 0.4), fur, HANG, { nv: 40, nu: 9, flat: 1 });
      for (let i = 0; i < 9; i++) {
        const p = edge(side, mix(0.45, 0.98, i / 8), 0.026);
        s.ball([p[0], p[1], p[2] - 0.012], [0.0055, 0.014, 0.005], { c: "#1a1614", rough: 0.9 }, HANG, { nu: 6, nv: 6 });
      }
    }
    // Shoulder cape of white fur with black tails
    const follow: Follow = (x) => {
      const t = 0.42 * smooth(0.13, 0.25, abs(x));
      return [J.chest, 1 - t, x < 0 ? J.armL : J.armR, t];
    };
    const collar = (u: number, v: number, off = 0): V3 => {
      const a = mix(0.34, PI * 2 - 0.34, u);
      const t = sin(v * PI * 0.5);
      const [rx, rz] = [mix(0.088, 0.283, t) * k, mix(0.088, 0.178, t) * k];
      const puff = 0.026 * sin(clamp01(v) * PI) ** 0.6 + off;
      return [sin(a) * (rx + puff * 0.4), 1.278 - 0.105 * (1 - cos(v * PI * 0.5)) + puff * 0.75, -cos(a) * (rz + puff * 0.4)];
    };
    s.grid(s.seg(46, 22), 9, (u, v) => collar(u, v), { paint: fur, follow });
    s.grid(s.seg(40, 20), 3, (u, v) => { const p = collar(u, 1 - v * 0.4); return [p[0] * 0.985, p[1] - 0.024 * sin(v * PI) - 0.006, p[2] * 0.985]; }, { paint: fur, follow });
    for (const [row, n, shift] of [[0.42, 11, 0], [0.76, 15, 0.5]] as const) for (let i = 0; i < n; i++) {
      const p = collar((i + 0.5 + shift * 0.5) / (n + 0.5), row, 0.003);
      s.ball(p, [0.0062, 0.0135, 0.0062], { c: "#1a1614", rough: 0.9 }, follow, { nu: 6, nv: 6 });
    }
    s.cord([[-0.06 * k, 1.245, -0.13 * k], [0, 1.222, -0.152 * k], [0.06 * k, 1.245, -0.13 * k]], 0.0075, GOLD, J.chest, { nv: 14, nu: 7 });
    for (const side of SIDES) {
      s.ball([side * 0.066 * k, 1.244, -0.13 * k], [0.021, 0.021, 0.0095], GOLD, J.chest, { nu: 16, nv: 8 });
      s.ball([side * 0.066 * k, 1.244, -0.139 * k], [0.0115, 0.0115, 0.0065], { c: "#e0173a", rough: 0.06, glow: 0.6 }, J.chest, { nu: 8, nv: 5 });
    }
  },

  wings(f) {
    const { s } = f;
    for (const side of SIDES) {
      const follow = side < 0 ? J.backA : J.backB;
      const root = [side * 0.05, 1.12, 0.165] as const;
      // The leading edge: up and out, then level
      const lead = (t: number): V3 => [root[0] + side * (0.02 + 0.42 * t), root[1] + 0.2 * sin(t * PI * 0.62) + 0.02 * t, root[2] + 0.02 + 0.03 * sin(t * PI)];
      s.cord(Array.from({ length: 8 }, (_, i) => lead(i / 7)), (t) => mix(0.021, 0.008, t), GOLD, follow, { nv: 24, nu: 8 });
      const layers = [
        { n: 11, from: 0.06, to: 1, long: [0.27, 0.5], wide: 0.036, z: 0.0, c: "#d99a2e", glow: 0.06 },
        { n: 9, from: 0.05, to: 0.93, long: [0.18, 0.3], wide: 0.034, z: 0.012, c: "#eebb4f", glow: 0.1 },
        { n: 8, from: 0.04, to: 0.88, long: [0.1, 0.16], wide: 0.031, z: 0.023, c: "#f7cf74", glow: 0.12 },
      ];
      for (const l of layers) for (let i = 0; i < l.n; i++) {
        const t = mix(l.from, l.to, i / (l.n - 1));
        const p = lead(t);
        const long = mix(l.long[0]!, l.long[1]!, smooth(0, 0.85, t));
        const angle = mix(-0.08, 0.95, t ** 1.3); // 0 = straight down, more = outwards
        const m = place(p[0], p[1], p[2] + l.z, 0.05, 0, side * angle);
        s.ball([0, 0, 0], [l.wide, long / 2, 0.0065], { c: l.c, rough: 0.27, metal: 0.95, glow: l.glow }, follow, {
          nu: 8, nv: 12, m, warp: (v) => {
            const q = v[1] / long + 0.5; // 1 at the quill, 0 at the tip
            v[0] *= mix(0.55, 1, smooth(1, 0.6, q)) * mix(0.75, 1, smooth(0, 0.22, q));
            v[0] += side * 0.02 * (1 - q) ** 2;
            v[2] += abs(v[0]) * -0.12 + 0.05 * (1 - q) ** 2;
            v[1] -= long / 2;
          },
        });
      }
    }
    // Harness: a gold plate with a green stone
    s.ball([0, 1.115, 0.155], [0.055, 0.07, 0.022], GOLD, J.chest, { nu: 18, nv: 12 });
    s.ball([0, 1.125, 0.178], [0.021, 0.027, 0.01], { c: "#19d08a", rough: 0.06, glow: 0.8 }, J.chest, { nu: 12, nv: 8 });
  },
};

export function accessorise(f: Fitting): void {
  (HATS[f.look.hat] ?? HATS.none!)(f);
  (BACKS[f.look.back] ?? BACKS.none!)(f);
}
