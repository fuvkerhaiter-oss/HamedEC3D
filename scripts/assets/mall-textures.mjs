/**
 * Generates the mall's surface textures (public/images/mall/*.webp) from noise and vector drawings only: no photos,
 * no third-party art, nothing to license. Run: node scripts/assets/mall-textures.mjs [surfaces|floors|plants|sky ...]
 * (no argument = all). Everything tiles seamlessly.
 */
import sharp from "sharp";
import { mkdirSync } from "node:fs";

const OUT = "public/images/mall";
mkdirSync(OUT, { recursive: true });

// ───────────── noise ─────────────
const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const perm = (() => {
  const r = rng(1234);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  return new Uint8Array([...p, ...p]);
})();
const GX = new Float32Array(256).map((_, i) => Math.cos((i / 256) * Math.PI * 2));
const GY = new Float32Array(256).map((_, i) => Math.sin((i / 256) * Math.PI * 2));
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const mod = (a, n) => ((a % n) + n) % n;
/** Periodic gradient noise, about −1..1. px/py = period in cells. */
function perlin(x, y, px, py, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const x0 = mod(xi, px), x1 = mod(xi + 1, px), y0 = mod(yi, py), y1 = mod(yi + 1, py);
  const h = (a, b) => perm[(perm[(a + s * 17) & 255] + b + s * 31) & 255];
  const d = (g, a, b) => GX[g] * a + GY[g] * b;
  const u = fade(xf), v = fade(yf);
  const a = d(h(x0, y0), xf, yf), b = d(h(x1, y0), xf - 1, yf), c = d(h(x0, y1), xf, yf - 1), e = d(h(x1, y1), xf - 1, yf - 1);
  return (a + u * (b - a) + v * (c - a + u * (a - b - c + e))) * 1.5;
}
function fbm(x, y, px, py, oct, s = 0) {
  let f = 0, a = 0.5;
  for (let i = 0; i < oct; i++) {
    f += a * perlin(x, y, px, py, s + i);
    x *= 2; y *= 2; px *= 2; py *= 2; a *= 0.5;
  }
  return f;
}
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const save = (buf, w, h, ch, name, q = 82) => sharp(Buffer.from(buf), { raw: { width: w, height: h, channels: ch } }).webp({ quality: q, effort: 5, smartSubsample: true }).toFile(`${OUT}/${name}.webp`);

// ───────────── surfaces: one square per material, stacked; colour multiplier + height ─────────────
// Order = SURFACES in src/features/store3d/mall/kit.ts.
const worley = (() => {
  const cache = new Map();
  return (x, y, n, s) => {
    const key = `${n}:${s}`;
    if (!cache.has(key)) { const r = rng(s * 991 + n); cache.set(key, Float32Array.from({ length: n * n * 2 }, () => r())); }
    const pts = cache.get(key);
    const cx = Math.floor(x), cy = Math.floor(y);
    let a = 9, b = 9, id = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const k = (mod(cy + j, n) * n + mod(cx + i, n)) * 2;
      const d = Math.hypot(cx + i + pts[k] - x, cy + j + pts[k + 1] - y);
      if (d < a) { b = a; a = d; id = k; } else if (d < b) b = d;
    }
    return [a, b, id];
  };
})();
const white = (() => { const r = rng(5); const w = Float32Array.from({ length: 512 * 512 }, () => r()); return (x, y) => w[mod(y, 512) * 512 + mod(x, 512)]; })();

const SURFACES = {
  /** Painted board: faint orange-peel. */
  paint: (u, v) => { const n = fbm(u * 24, v * 24, 24, 24, 3, 1); const l = 0.955 + n * 0.03; return [l, l, l, 0.5 + n * 0.35]; },
  /** Oak: long grain along u, cathedral waves, pores. */
  wood: (u, v, x, y) => {
    const w = fbm(u * 2, v * 4, 2, 4, 3, 7) * 0.5;
    const ring = 0.5 + 0.5 * Math.sin((v * 13 + w * 5) * Math.PI * 2);
    const grain = fbm(u * 6, v * 140, 6, 140, 3, 9);
    const pore = smooth(0.32, 0.6, perlin(u * 22, v * 170, 22, 170, 4)) * smooth(0.2, 0.9, ring);
    const l = 0.86 + ring * 0.08 + grain * 0.14 - pore * 0.26 + (white(x, y) - 0.5) * 0.03;
    return [l * 1.03, l * 0.985, l * 0.93, 0.55 + grain * 0.35 - pore * 0.5];
  },
  /** Honed limestone: clouds, small fossils, pits. */
  stone: (u, v, x, y) => {
    const c = fbm(u * 5, v * 5, 5, 5, 5, 11);
    const [d1] = worley(u * 26, v * 26, 26, 3);
    const pit = smooth(0.16, 0.05, d1) * smooth(-0.1, 0.35, perlin(u * 9, v * 9, 9, 9, 12));
    const vein = Math.pow(1 - Math.min(1, Math.abs(fbm(u * 3 + c, v * 3, 3, 3, 4, 14)) * 9), 3);
    const l = 0.93 + c * 0.1 - pit * 0.16 + (white(x, y) - 0.5) * 0.05 - vein * 0.06;
    return [l, l * 0.985, l * 0.965, 0.6 + c * 0.2 - pit * 0.7 + (white(x, y) - 0.5) * 0.12];
  },
  /** Brushed metal: hairlines along u. */
  metal: (u, v, x, y) => { const s = fbm(u * 2, v * 210, 2, 210, 3, 21); const l = 0.93 + s * 0.12 + (white(x, y) - 0.5) * 0.02; return [l, l, l, 0.5 + s * 0.5]; },
  /** Canvas weave. */
  fabric: (u, v, x, y) => {
    const a = Math.sin(u * 64 * Math.PI * 2), b = Math.sin(v * 64 * Math.PI * 2);
    const over = a * b > 0;
    const t = over ? Math.abs(a) : Math.abs(b);
    const n = fbm(u * 8, v * 8, 8, 8, 3, 23);
    const l = 0.8 + t * 0.17 + n * 0.08 + (white(x, y) - 0.5) * 0.06;
    return [l, l, l, 0.25 + t * 0.6];
  },
  /** Hand-trowelled plaster. */
  plaster: (u, v, x, y) => { const c = fbm(u * 6 + fbm(u * 3, v * 3, 3, 3, 2, 31), v * 9, 6, 9, 4, 30); const f = fbm(u * 60, v * 60, 60, 60, 2, 33); const l = 0.955 + c * 0.045 + f * 0.02 + (white(x, y) - 0.5) * 0.012; return [l, l, l * 0.995, 0.5 + c * 0.4 + f * 0.22]; },
  /** Terrazzo: marble chips in cement. */
  terrazzo: (u, v, x, y) => {
    let c = [0.93, 0.915, 0.89], h = 0.5;
    for (const [n, s, k] of [[11, 41, 0.34], [23, 42, 0.32], [43, 43, 0.3]]) {
      const [a, b, id] = worley(u * n, v * n, n, s);
      if (a < k * (0.55 + white(id, s) * 0.6) && b - a > 0.05) {
        const t = white(id + 3, s + 9);
        c = t < 0.3 ? [0.99, 0.97, 0.93] : t < 0.52 ? [0.78, 0.62, 0.45] : t < 0.7 ? [0.6, 0.6, 0.58] : t < 0.86 ? [0.86, 0.75, 0.58] : [0.42, 0.45, 0.42];
        h = 0.56;
      }
    }
    const l = 1 + (white(x, y) - 0.5) * 0.03;
    return [c[0] * l, c[1] * l, c[2] * l, h];
  },
  /** Bark: deep vertical furrows (along u). */
  bark: (u, v) => {
    const w = fbm(u * 5, v * 10, 5, 10, 3, 51);
    const f = Math.abs(perlin(u * 4 + w, v * 20 + w * 3, 4, 20, 52));
    const g = fbm(u * 20, v * 60, 20, 60, 3, 53);
    const l = 0.5 + smooth(0, 0.4, f) * 0.42 + g * 0.18;
    return [l * 1.02, l * 0.97, l * 0.92, smooth(0, 0.45, f) * 0.8 + g * 0.2];
  },
  /** Potting soil. */
  soil: (u, v, x, y) => { const [a, b] = worley(u * 26, v * 26, 26, 61); const n = fbm(u * 20, v * 20, 20, 20, 3, 62); const l = 0.6 + (b - a) * 0.4 + n * 0.3 + (white(x, y) - 0.5) * 0.16; return [l, l * 0.96, l * 0.92, (b - a) * 0.7 + n * 0.3 + 0.2]; },
  /** Shop shelving back panel: round holes on a grid. */
  peg: (u, v) => { const n = 16; const d = Math.hypot(mod(u * n, 1) - 0.5, mod(v * n, 1) - 0.5); const hole = smooth(0.17, 0.12, d); const l = 0.965 - hole * 0.62; return [l, l, l, 0.8 - hole * 0.8]; },
};

async function surfaces() {
  const S = 512;
  const list = Object.values(SURFACES);
  const col = new Uint8Array(S * S * list.length * 3);
  const hgt = new Uint8Array(S * S * list.length);
  list.forEach((f, k) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const c = f(x / S, y / S, x, y);
      const i = (k * S + y) * S + x;
      for (let j = 0; j < 3; j++) col[i * 3 + j] = clamp(c[j]) * 255;
      hgt[i] = clamp(c[3]) * 255;
    }
  });
  await save(col, S, S * list.length, 3, "surfaces", 84);
  await save(hgt, S, S * list.length, 1, "surfaces-height", 84);
}

// ───────────── floors ─────────────
/** One polished marble slab pixel: warped clouds + crossing veins. */
function marble(x, y, P, tone, veinTone, s) {
  const wx = fbm(x, y, P, P, 4, s) * 1.6, wy = fbm(x + 3, y + 7, P, P, 4, s + 5) * 1.6;
  const cloud = fbm(x * 1 + wx, y * 1 + wy, 256, 256, 4, s + 9);
  const r1 = Math.abs(perlin((x + wx) * 0.9, (y + wy) * 1.5, 256, 256, s + 13));
  const r2 = Math.abs(perlin((x + wx * 0.7) * 2.3, (y - wy) * 1.4, 256, 256, s + 17));
  const v = Math.pow(clamp(1 - r1 * 7), 2.4) * 0.75 + Math.pow(clamp(1 - r2 * 12), 3) * 0.35;
  return mix3(tone.map((c) => c * (1 + cloud * 0.12)), veinTone, clamp(v * (0.35 + cloud)) * 0.62);
}
const pawAt = (x, y) => {
  // Unit paw around 0,0 (y up = towards the toes): signed "inside" test.
  const e = (cx, cy, rx, ry, a) => { const dx = x - cx, dy = y - cy, c = Math.cos(a), s = Math.sin(a); return ((dx * c + dy * s) / rx) ** 2 + ((-dx * s + dy * c) / ry) ** 2; };
  return Math.min(e(0, 0.2, 0.37, 0.3, 0), e(-0.42, -0.1, 0.13, 0.19, -0.35), e(-0.16, -0.36, 0.14, 0.2, -0.1), e(0.16, -0.36, 0.14, 0.2, 0.1), e(0.42, -0.1, 0.13, 0.19, 0.35)) < 1;
};
const CREMA = [hex("#efe0c4"), hex("#a98455")];
const IVORY = [hex("#eeeadd"), hex("#98a08c")];
const VERDE = [hex("#234c3c"), hex("#86ab95")];
const ROSSO = [hex("#8d4a34"), hex("#e0b79c")];
const BRASS = [hex("#c99a45"), hex("#e7c67c")];
const SIENA = [hex("#d9b273"), hex("#9a6a33")];
const SAGE = [hex("#b4c4a2"), hex("#6f8762")];

/** 18 × 18 m avenue floor; v runs across the avenue (see building.ts). */
async function avenue(name, main, dark, motif) {
  const S = 2048, M = 18;
  const out = new Uint8Array(S * S * 3);
  for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
    const x = ((px + 0.5) / S) * M, y = ((py + 0.5) / S) * M;
    const edge = Math.min(y, M - y);
    let mat = main, seed = 1, joint = 0;
    const slab = 1.5, sx = Math.floor(x / slab), sy = Math.floor(y / slab);
    const jd = Math.min(mod(x, slab), slab - mod(x, slab), mod(y, slab), slab - mod(y, slab));
    joint = jd < 0.0055 ? 1 : 0;
    let ox = sx * 13.7 + sy * 5.1, oy = sy * 9.3 + sx * 3.3;
    const diamond = (cx, cy, rx, ry) => Math.abs(x - cx) / rx + Math.abs(y - cy) / ry;
    const inlay = (m) => { mat = m; joint = 0; };
    if (edge > 1.6 && edge < 2.4) {
      if (edge < 1.67 || edge > 2.33) inlay(BRASS);
      else if (edge > 1.75 && edge < 2.25) {
        inlay(dark);
        const q = mod(x + 0.75, 1.5) - 0.75;
        if (Math.abs(q) + Math.abs(edge - 2) < 0.17) inlay(BRASS);
      }
    }
    for (const cx of [4.5, 13.5]) {
      const d = diamond(cx, 9, 3, 2.5);
      if (d < 1) inlay(d > 0.9 ? dark : d > 0.875 ? BRASS : main);
      if (d < 0.875) { ox = cx; oy = 40; if (pawAt((x - cx) / 1.7 === 0 ? 0 : (y - 9) / 1.7, -(x - cx) / 1.7)) inlay(motif); }
    }
    for (const cx of [0, 9, 18]) { const d = diamond(cx, 9, 0.75, 0.62); if (d < 1) inlay(d > 0.76 ? BRASS : dark); }
    let c = mat === BRASS ? BRASS[0].map((v) => v * (0.94 + 0.1 * white(px, py >> 3))) : marble(x * 0.8 + ox, y * 0.8 + oy, 256, mat[0], mat[1], seed);
    if (!joint && mat === main) c = c.map((v) => v * (0.965 + 0.05 * white(sx * 7 + 3, sy * 11 + 5)));
    if (joint) c = c.map((v) => v * 0.74);
    const i = (py * S + px) * 3;
    for (let j = 0; j < 3; j++) out[i + j] = clamp(c[j]) * 255;
  }
  await save(out, S, S, 3, name, 80);
  await sharp(Buffer.from(out), { raw: { width: S, height: S, channels: 3 } }).resize(1024).webp({ quality: 78, effort: 5 }).toFile(`${OUT}/${name}-sm.webp`);
}
async function courtFloor() {
  const S = 1536, M = 6;
  const out = new Uint8Array(S * S * 3);
  for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
    const x = ((px + 0.5) / S) * M, y = ((py + 0.5) / S) * M;
    const sx = Math.floor(x / 1.5), sy = Math.floor(y / 1.5);
    const jd = Math.min(mod(x, 1.5), 1.5 - mod(x, 1.5), mod(y, 1.5), 1.5 - mod(y, 1.5));
    const dx = Math.abs(mod(x + 1.5, 3) - 1.5), dy = Math.abs(mod(y + 1.5, 3) - 1.5);
    const d = dx + dy;
    let c;
    if (d < 0.3) c = d > 0.26 ? BRASS[0] : marble(x + 5, y + 2, 256, ...VERDE, 3);
    else c = marble(x * 0.8 + sx * 13.7 + sy * 5.1, y * 0.8 + sy * 9.3 + sx * 3.3, 256, CREMA[0], CREMA[1], 1).map((v) => v * ((sx + sy) % 2 ? 1 : 0.955) * (jd < 0.005 ? 0.76 : 1));
    const i = (py * S + px) * 3;
    for (let j = 0; j < 3; j++) out[i + j] = clamp(c[j]) * 255;
  }
  await save(out, S, S, 3, "floor-court", 80);
  await sharp(Buffer.from(out), { raw: { width: S, height: S, channels: 3 } }).resize(768).webp({ quality: 78 }).toFile(`${OUT}/floor-court-sm.webp`);
}
/**
 * Round floor under the glass dome of the entrance hall, 12.2 m across: a sixteen-pointed star in siena and cream, paws
 * between its points, a green band with brass studs around it (drawn as a disc: the corners are never seen).
 */
async function rosette() {
  const S = 2048, M = 12.2;
  const out = new Uint8Array(S * S * 4);
  const N = 16;
  /** 0 on a star arm's middle line, 1 halfway to the next. */
  const arm = (a) => { const q = mod((a / (Math.PI * 2)) * N + 0.5, 1) - 0.5; return Math.abs(q) * 2; };
  for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
    const x = ((px + 0.5) / S - 0.5) * M, y = ((py + 0.5) / S - 0.5) * M;
    const r = Math.hypot(x, y), a = Math.atan2(y, x);
    const i = (py * S + px) * 4;
    if (r > M / 2) { for (let j = 0; j < 3; j++) out[i + j] = [236, 220, 192][j]; continue; }
    const wedge = Math.floor(mod((a / (Math.PI * 2)) * N * 2, N * 2));
    let mat = CREMA, brass = false, seed = wedge, shade = 1;
    const k = arm(a);
    const long = Math.floor(mod((a / (Math.PI * 2)) * N + 0.5, N)) % 2 === 0;
    const tip = long ? 5.15 : 4.15;
    const edge = 2.9 + (tip - 2.9) * (1 - k); // the star's outline
    if (r < 2.62) mat = VERDE;
    else if (r < 2.7) brass = true;
    else if (r < edge) {
      mat = wedge % 2 ? SIENA : CREMA;
      if (edge - r < 0.045) brass = true;
      if (wedge % 2 === 0) shade = 1.04;
    } else if (r > 5.36 && r < 5.96) {
      const lip = Math.min(r - 5.36, 5.96 - r);
      if (lip < 0.055) brass = true;
      else {
        mat = VERDE;
        const q = mod((a / (Math.PI * 2)) * 48 + 0.5, 1) - 0.5;
        const d = Math.abs(q) * ((Math.PI * 2 * 5.66) / 48) + Math.abs(r - 5.66);
        if (d < 0.13) brass = true;
      }
    } else {
      seed = 90 + Math.floor(mod((a / (Math.PI * 2)) * N, N));
      // A paw over every short arm, toes outwards.
      const m = Math.round((a / (Math.PI * 2)) * N);
      if (mod(m, 2) === 1) {
        const c = (m / N) * Math.PI * 2, u = x * Math.cos(c) + y * Math.sin(c) - 4.74, v = -x * Math.sin(c) + y * Math.cos(c);
        if (pawAt(v / 0.62, -u / 0.62)) { mat = SIENA; seed = 7; }
      }
    }
    // Joints between the cut stones.
    const joint = !brass && r > 2.7 && r < 5.36 && (k * (Math.PI * r) / N < 0.006 || (1 - k) * (Math.PI * r) / N < 0.006 || Math.abs(r - 3.6) < 0.004);
    const ox = seed * 13.7, oy = seed * 5.3;
    let c = brass ? BRASS[0].map((v) => v * (0.94 + 0.1 * white(px, py >> 3))) : marble(x * 0.8 + ox, y * 0.8 + oy, 256, mat[0], mat[1], 1);
    if (joint) c = c.map((v) => v * 0.78);
    for (let j = 0; j < 3; j++) out[i + j] = clamp(c[j] * shade) * 255;
    out[i + 3] = 255;
  }
  const flat = sharp(Buffer.from(out), { raw: { width: S, height: S, channels: 4 } }).removeAlpha();
  await flat.clone().webp({ quality: 80, effort: 5, smartSubsample: true }).toFile(`${OUT}/floor-rosette.webp`);
  await flat.clone().resize(1024).webp({ quality: 78, effort: 5 }).toFile(`${OUT}/floor-rosette-sm.webp`);
}
/** Oak herringbone, 2.4 × 2.4 m, near-neutral so each shop can tint it. */
async function parquet() {
  const S = 1024, N = 8; // block width = S/16 px; blocks are 1 × 4 units
  const out = new Uint8Array(S * S * 3);
  const U = 16;
  void N;
  for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
    const x = ((px + 0.5) / S) * U, y = ((py + 0.5) / S) * U;
    const cx = Math.floor(x), cy = Math.floor(y);
    // Herringbone with 1 × 4 blocks: horizontal where (cx − cy) mod 8 < 4.
    const k = mod(cx - cy, 8);
    let u, v, id;
    if (k < 4) { u = (k + (x - cx)) / 4; v = y - cy; id = mod(cx - k, U) * 31 + cy; }
    else { const m = mod(cy - cx - 1, 8); u = (m + (y - cy)) / 4; v = x - cx; id = 977 + mod(cy - m, U) * 31 + cx; }
    const s = white(id * 7, id * 3);
    const c = SURFACES.wood(mod(u * 0.32 + s, 1), mod(v * 0.09 + s * 3.7, 1), px, py);
    const gap = Math.min(v, 1 - v) < 0.018 || Math.min(u, 1 - u) < 0.0045 ? 0.62 : 1;
    const l = (0.86 + s * 0.2) * gap;
    const i = (py * S + px) * 3;
    for (let j = 0; j < 3; j++) out[i + j] = clamp(c[j] * l * [1.02, 0.99, 0.95][j]) * 255;
  }
  await save(out, S, S, 3, "parquet", 80);
}
async function lawn() {
  const S = 1024;
  const r = rng(77);
  const blades = [];
  for (let i = 0; i < 9000; i++) {
    const x = r() * S, y = r() * S, a = -Math.PI / 2 + (r() - 0.5) * 2.2, l = 14 + r() * 26;
    const t = i / 9000;
    const c = mix3(hex("#2c5a26"), r() > 0.5 ? hex("#86bf56") : hex("#5f9e3f"), 0.25 + t * 0.75);
    const col = `rgb(${c.map((v) => Math.round(v * 255)).join(",")})`;
    for (const ox of [0, -S, S]) for (const oy of [0, -S, S]) {
      if (x + ox < -50 || x + ox > S + 50 || y + oy < -50 || y + oy > S + 50) continue;
      const ex = x + ox + Math.cos(a) * l, ey = y + oy + Math.sin(a) * l;
      blades.push(`<path d="M${(x + ox).toFixed(1)} ${(y + oy).toFixed(1)}Q${((x + ox + ex) / 2 + 4).toFixed(1)} ${((y + oy + ey) / 2).toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}" stroke="${col}" stroke-width="${(2 + r() * 2).toFixed(1)}"/>`);
    }
  }
  await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}"><rect width="${S}" height="${S}" fill="#2f5a28"/><g fill="none" stroke-linecap="round">${blades.join("")}</g></svg>`)).webp({ quality: 74 }).toFile(`${OUT}/lawn.webp`);
}

// ───────────── plants (alpha cut-outs) ─────────────
let gid = 0;
function leaf(x, y, len, wid, ang, c, defs, curl = 0) {
  const id = `g${gid++}`;
  const css = (k) => `rgb(${c.map((v) => Math.round(clamp(v * k) * 255)).join(",")})`;
  defs.push(`<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${css(1.28)}"/><stop offset="0.48" stop-color="${css(1.0)}"/><stop offset="0.52" stop-color="${css(0.78)}"/><stop offset="1" stop-color="${css(0.92)}"/></linearGradient>`);
  const w = wid / 2;
  const veins = [];
  for (let i = 1; i < 7; i++) {
    const t = i / 7.5;
    const hw = w * Math.sin(Math.PI * Math.pow(t, 0.8)) * 0.86;
    veins.push(`M${(len * t).toFixed(1)} 0L${(len * (t + 0.12)).toFixed(1)} ${(-hw).toFixed(1)}M${(len * t).toFixed(1)} 0L${(len * (t + 0.12)).toFixed(1)} ${hw.toFixed(1)}`);
  }
  return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${((ang * 180) / Math.PI).toFixed(1)})"><path d="M0 0C${len * 0.22} ${-w * 1.25} ${len * 0.7} ${-w * 1.1 + curl} ${len} ${curl}C${len * 0.7} ${w * 1.1 + curl} ${len * 0.22} ${w * 1.25} 0 0Z" fill="url(#${id})"/><path d="${veins.join("")}" stroke="${css(1.4)}" stroke-opacity=".28" stroke-width="${Math.max(0.7, len * 0.009)}" fill="none"/><path d="M0 0Q${len * 0.6} ${curl * 0.2} ${len * 0.98} ${curl}" stroke="${css(1.5)}" stroke-opacity=".6" stroke-width="${Math.max(1, len * 0.017)}" fill="none"/></g>`;
}
/** A leafy twig filling a square cell. */
function twig(S, seed, tones, { n = 26, len = 0.24, wid = 0.46, spread = 0.95 } = {}) {
  const r = rng(seed);
  const defs = [], body = [];
  const stems = [];
  const all = [];
  for (let b = 0; b < 5; b++) {
    const a = -Math.PI / 2 + (b - 2) * 0.52 * spread;
    const L = S * (0.46 - Math.abs(b - 2) * 0.035);
    const x0 = S * 0.5, y0 = S * 0.9;
    const ex = x0 + Math.cos(a) * L, ey = y0 + Math.sin(a) * L * 1.55;
    stems.push(`<path d="M${x0} ${y0}Q${(x0 + ex) / 2 + (b - 2) * -10} ${(y0 + ey) / 2} ${ex} ${ey}" stroke="#5b4630" stroke-width="${S * 0.011}" fill="none" stroke-linecap="round"/>`);
    for (let i = 0; i < n / 5; i++) {
      const t = 0.25 + (0.78 * i) / (n / 5);
      const side = i % 2 ? 1 : -1;
      all.push([x0 + (ex - x0) * t, y0 + (ey - y0) * t, a + side * (0.55 + r() * 0.5), 0.72 + r() * 0.5]);
    }
    all.push([ex, ey, a, 1.05]);
  }
  all.sort((p, q) => q[1] - p[1]);
  for (const [x, y, a, k] of all) {
    const l = S * len * k;
    const c = mix3(tones[Math.floor(r() * tones.length)], [1, 1, 0.6], r() * 0.07);
    const cl = (r() - 0.5) * l * 0.14;
    const px = clamp(x, l * 0.2, S - l * 0.2), py = clamp(y, l * 0.4, S);
    body.push(leaf(px, py, l, l * wid, a, c, defs, cl));
  }
  return `<defs>${defs.join("")}</defs>${stems.join("")}${body.join("")}`;
}
function blossoms(S, seed) {
  const r = rng(seed);
  const cols = ["#f4a7c3", "#ffffff", "#f7c948", "#ea6a5a", "#b48be0"];
  let out = twig(S, seed + 1, [hex("#4c8a3c"), hex("#6da84a")], { n: 22, len: 0.2, wid: 0.4 });
  for (let i = 0; i < 11; i++) {
    const x = S * (0.16 + r() * 0.68), y = S * (0.12 + r() * 0.5), R = S * (0.055 + r() * 0.035);
    const c = cols[Math.floor(r() * 5)];
    const a0 = r() * 6;
    for (const [rad, op] of [[1, 1], [0.66, 0.9]]) for (let k = 0; k < 6; k++) {
      const a = a0 + (k / 6) * Math.PI * 2 + (rad < 1 ? 0.5 : 0);
      out += `<ellipse cx="${x + Math.cos(a) * R * 0.62 * rad}" cy="${y + Math.sin(a) * R * 0.62 * rad}" rx="${R * 0.52 * rad}" ry="${R * 0.36 * rad}" transform="rotate(${(a * 180) / Math.PI} ${x + Math.cos(a) * R * 0.62 * rad} ${y + Math.sin(a) * R * 0.62 * rad})" fill="${c}" fill-opacity="${op}" stroke="#000" stroke-opacity=".12" stroke-width="1"/>`;
    }
    out += `<circle cx="${x}" cy="${y}" r="${R * 0.2}" fill="#e9b12e"/>`;
  }
  return out;
}
function frond(W, H) {
  const r = rng(5);
  const defs = [], b = [];
  for (let i = 0; i < 46; i++) {
    const t = i / 46;
    const y = H * (0.985 - t * 0.95);
    const l = W * 0.52 * Math.pow(Math.sin(Math.PI * (0.1 + t * 0.86)), 0.62);
    for (const s of [-1, 1]) {
      const a = s > 0 ? -0.62 - t * 0.35 : Math.PI + 0.62 + t * 0.35;
      b.push(leaf(W / 2, y, l * (0.94 + r() * 0.1), W * 0.062, a, mix3(hex("#3f7d3a"), hex("#79ad4d"), r() * 0.7), defs, s * l * 0.1));
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${defs.join("")}</defs>${b.join("")}<path d="M${W / 2} ${H}L${W / 2} ${H * 0.04}" stroke="#a9b45a" stroke-width="${W * 0.03}" stroke-linecap="round"/></svg>`;
}
async function plants() {
  const S = 512;
  const cell = (x, y, body) => `<svg x="${x * S}" y="${y * S}" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">${body}</svg>`;
  const oak = [hex("#3f7a35"), hex("#4f8c3d"), hex("#67a047")], ficus = [hex("#2f6a33"), hex("#3c7d3a"), hex("#4d9244")], ivy = [hex("#3b7a3f"), hex("#5a9c48"), hex("#87bb5a")];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S * 2}" height="${S * 2}">${cell(0, 0, twig(S, 3, oak))}${cell(1, 0, twig(S, 9, ficus, { n: 32, len: 0.21, wid: 0.5 }))}${cell(0, 1, twig(S, 17, ivy, { n: 24, len: 0.27, wid: 0.62 }))}${cell(1, 1, blossoms(S, 23))}</svg>`;
  await sharp(Buffer.from(svg)).webp({ quality: 80, alphaQuality: 80 }).toFile(`${OUT}/leaves.webp`);
  await sharp(Buffer.from(frond(256, 1024))).webp({ quality: 80, alphaQuality: 80 }).toFile(`${OUT}/frond.webp`);
}

// ───────────── sky ─────────────
async function sky() {
  const W = 2048, H = 1024;
  const out = new Uint8Array(W * H * 3);
  const den = (u, v) => { const wx = fbm(u * 4, v * 2, 4, 64, 2, 71) * 0.22; return fbm(u * 6 + wx, v * 3 + wx, 6, 64, 6, 73) + 0.05; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H;
    const e = Math.sin(Math.PI * v); // 0 at the sides, 1 at the crown
    const base = mix3(hex("#bcdcf0"), hex("#5b9ad4"), Math.pow(e, 1.3));
    const d = den(u, v);
    const cover = smooth(0.06, 0.46, d);
    const light = clamp(0.5 + (d - den(u + 0.006, v - 0.012)) * 6 + 0.35);
    const cloud = mix3(hex("#b9c6d4"), hex("#ffffff"), light);
    const c = mix3(base, cloud, cover * 0.94);
    const i = (y * W + x) * 3;
    for (let j = 0; j < 3; j++) out[i + j] = clamp(c[j]) * 255;
  }
  await save(out, W, H, 3, "sky", 78);
}

const jobs = { surfaces, golden: () => avenue("floor-golden", CREMA, VERDE, SIENA), garden: () => avenue("floor-garden", IVORY, ROSSO, SAGE), court: courtFloor, rosette, parquet, lawn, plants, sky };
const want = process.argv.slice(2);
for (const [k, f] of Object.entries(jobs)) if (!want.length || want.includes(k)) { const t = Date.now(); await f(); console.log(k, Date.now() - t, "ms"); }
