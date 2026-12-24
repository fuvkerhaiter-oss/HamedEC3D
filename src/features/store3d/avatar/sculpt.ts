/**
 * Modelling tools for the characters and their clothes: every surface is a grid bent into shape, painted per point and tied
 * to the joints it follows (rig.ts), and all of it ends up in one geometry, so a dressed character is a single draw call.
 * Character space: metres, feet on y = 0, facing −Z, their right hand at +X.
 */
import * as THREE from "three";

export type V3 = readonly [number, number, number];
/** What a surface is made of. */
export interface Paint {
  c: string;
  rough?: number;
  metal?: number;
  /** Light it gives off, as a multiple of its colour. */
  glow?: number;
}
/** Which joints a point follows: a joint number, or [joint, weight, joint, weight…] worked out from its place. */
export type Follow = number | ((x: number, y: number, z: number) => readonly number[]);

const { PI, sin, cos, sign, abs, pow, round, max, min } = Math;
export const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Smooth curve through points that never swings past them (Fritsch–Carlson). `xs` ascending. */
export function through(xs: readonly number[], ys: readonly number[]): (x: number) => number {
  const n = xs.length;
  const d = xs.slice(1).map((x, i) => (ys[i + 1]! - ys[i]!) / (x - xs[i]!));
  const m = xs.map((_, i) => (i === 0 ? d[0]! : i === n - 1 ? d[n - 2]! : d[i - 1]! * d[i]! <= 0 ? 0 : (2 * d[i - 1]! * d[i]!) / (d[i - 1]! + d[i]!)));
  return (x) => {
    if (x <= xs[0]!) return ys[0]!;
    if (x >= xs[n - 1]!) return ys[n - 1]!;
    let i = 0;
    while (x > xs[i + 1]!) i++;
    const h = xs[i + 1]! - xs[i]!;
    const t = (x - xs[i]!) / h;
    const [t2, t3] = [t * t, t * t * t];
    return (2 * t3 - 3 * t2 + 1) * ys[i]! + (t3 - 2 * t2 + t) * h * m[i]! + (3 * t2 - 2 * t3) * ys[i + 1]! + (t3 - t2) * h * m[i + 1]!;
  };
}

/** Repeatable random numbers 0–1 for sequins and stitches. */
export function dice(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0;
    s ^= s >>> 13;
    return (s >>> 0) / 4294967296;
  };
}

interface GridOptions {
  paint: Paint | null;
  follow: Follow;
  /** The last column joins the first (tubes, balls). */
  ring?: boolean;
  /** Paint per cell with hard edges between colours (stripes, checks, sequins); null = the grid's own paint. */
  cell?: (iu: number, iv: number, nu: number, nv: number) => Paint | null;
  /** Shades the colour per point (blush, shadow under a chin): changes linear r, g, b in place. */
  dye?: (x: number, y: number, z: number, rgb: [number, number, number]) => void;
  /** Turns the direction a point faces (made one long again afterwards), to hide a seam between two pieces. */
  face?: (x: number, y: number, z: number, n: [number, number, number]) => void;
  m?: THREE.Matrix4;
}

const linear = new Map<string, THREE.Color>();
const colour = (c: string) => {
  let k = linear.get(c);
  if (!k) linear.set(c, (k = new THREE.Color(c)));
  return k;
};
const p3 = new THREE.Vector3();
const rgb: [number, number, number] = [0, 0, 0];

export class Sculpt {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly col: number[] = [];
  /** Roughness, metalness, glow. */
  readonly fin: number[] = [];
  readonly joints: number[] = [];
  readonly weights: number[] = [];
  readonly idx: number[] = [];

  /** `q`: 1 = full detail, less = fewer points (phones, crowds). */
  constructor(readonly q = 1) {}
  seg(n: number, least = 3): number {
    return max(least, round(n * this.q));
  }

  private point(x: number, y: number, z: number, nx: number, ny: number, nz: number, paint: Paint, follow: Follow, dye?: GridOptions["dye"]): number {
    const c = colour(paint.c);
    rgb[0] = c.r;
    rgb[1] = c.g;
    rgb[2] = c.b;
    dye?.(x, y, z, rgb);
    this.pos.push(x, y, z);
    this.nor.push(nx, ny, nz);
    this.col.push(rgb[0], rgb[1], rgb[2]);
    this.fin.push(paint.rough ?? 0.75, paint.metal ?? 0, paint.glow ?? 0);
    if (typeof follow === "number") {
      this.joints.push(follow, 0, 0, 0);
      this.weights.push(1, 0, 0, 0);
    } else {
      const w = follow(x, y, z);
      for (let k = 0; k < 4; k++) {
        this.joints.push(w[k * 2] ?? 0);
        this.weights.push(w[k * 2 + 1] ?? 0);
      }
    }
    return this.pos.length / 3 - 1;
  }

  /** A sheet of nu × nv cells; `f` says where each corner is (u, v from 0 to 1). */
  grid(nu: number, nv: number, f: (u: number, v: number) => V3, o: GridOptions): void {
    const cols = o.ring ? nu : nu + 1;
    const at = (i: number, j: number) => j * cols + (o.ring ? i % nu : i);
    const P: number[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i < cols; i++) {
      const a = f(i / nu, j / nv);
      p3.set(a[0], a[1], a[2]);
      if (o.m) p3.applyMatrix4(o.m);
      P.push(p3.x, p3.y, p3.z);
    }
    const N = new Array<number>(P.length).fill(0);
    const face = (a: number, b: number, c: number) => {
      const [ax, ay, az] = [P[a * 3]!, P[a * 3 + 1]!, P[a * 3 + 2]!];
      const [ux, uy, uz] = [P[b * 3]! - ax, P[b * 3 + 1]! - ay, P[b * 3 + 2]! - az];
      const [vx, vy, vz] = [P[c * 3]! - ax, P[c * 3 + 1]! - ay, P[c * 3 + 2]! - az];
      const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx] as const;
      for (const k of [a, b, c]) for (let q = 0; q < 3; q++) N[k * 3 + q]! += n[q]!;
    };
    const tris: [number, number, number][] = [];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      face(a, c, b);
      face(a, d, c);
      if (!o.cell) tris.push([a, c, b], [a, d, c]);
    }
    // A row drawn together into one point (top of a ball) shares one direction.
    for (const j of [0, nv]) {
      const s = at(0, j) * 3;
      let same = true;
      for (let i = 1; i < cols && same; i++) for (let q = 0; q < 3; q++) if (abs(P[at(i, j) * 3 + q]! - P[s + q]!) > 1e-6) same = false;
      if (!same) continue;
      const sum = [0, 0, 0];
      for (let i = 0; i < cols; i++) for (let q = 0; q < 3; q++) sum[q]! += N[at(i, j) * 3 + q]!;
      for (let i = 0; i < cols; i++) for (let q = 0; q < 3; q++) N[at(i, j) * 3 + q] = sum[q]!;
    }
    const n: [number, number, number] = [0, 0, 0];
    for (let k = 0; k < N.length; k += 3) {
      let l = Math.hypot(N[k]!, N[k + 1]!, N[k + 2]!) || 1;
      for (let q = 0; q < 3; q++) N[k + q]! /= l;
      if (!o.face) continue;
      for (let q = 0; q < 3; q++) n[q] = N[k + q]!;
      o.face(P[k]!, P[k + 1]!, P[k + 2]!, n);
      l = Math.hypot(n[0], n[1], n[2]) || 1;
      for (let q = 0; q < 3; q++) N[k + q] = n[q]! / l;
    }
    const put = (k: number, paint: Paint) => this.point(P[k * 3]!, P[k * 3 + 1]!, P[k * 3 + 2]!, N[k * 3]!, N[k * 3 + 1]!, N[k * 3 + 2]!, paint, o.follow, o.dye);
    if (!o.cell) {
      if (!o.paint) return;
      const base = this.pos.length / 3;
      for (let k = 0; k < P.length / 3; k++) put(k, o.paint);
      for (const t of tris) this.idx.push(base + t[0], base + t[1], base + t[2]);
      return;
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const paint = o.cell(i, j, nu, nv) ?? o.paint;
      if (!paint) continue;
      const [a, b, c, d] = [put(at(i, j), paint), put(at(i + 1, j), paint), put(at(i + 1, j + 1), paint), put(at(i, j + 1), paint)];
      this.idx.push(a, c, b, a, d, c);
    }
  }

  /** Ball, egg, or soft-edged block (`square` 1 = round … 0.2 = box). `warp` pushes points around before placing. */
  ball(at: V3, r: V3, paint: Paint, follow: Follow, o: { nu?: number; nv?: number; square?: number; m?: THREE.Matrix4; warp?: (p: [number, number, number]) => void; cell?: GridOptions["cell"] } = {}): void {
    const e = o.square ?? 1;
    const s = (t: number) => (e === 1 ? t : sign(t) * pow(abs(t), e));
    const m = new THREE.Matrix4().makeTranslation(at[0], at[1], at[2]);
    if (o.m) m.multiply(o.m);
    this.grid(this.seg(o.nu ?? 16, 6), this.seg(o.nv ?? 10, 4), (u, v) => {
      const [a, b] = [u * PI * 2, v * PI];
      const p: [number, number, number] = [s(sin(b)) * s(sin(a)) * r[0], s(cos(b)) * r[1], -s(sin(b)) * s(cos(a)) * r[2]];
      o.warp?.(p);
      return p;
    }, { paint, follow, ring: true, m, cell: o.cell });
  }

  /** Round thing turned on a lathe: [radius, height] from bottom to top. `sharp` keeps its edges crisp. */
  lathe(profile: readonly (readonly [number, number])[], paint: Paint, follow: Follow, o: { nu?: number; m?: THREE.Matrix4; sharp?: boolean; oval?: number; cell?: GridOptions["cell"] } = {}): void {
    const nu = this.seg(o.nu ?? 18, 6);
    const k = o.oval ?? 1;
    const spin = (a: number, r: number, y: number): V3 => [sin(a) * r, y, -cos(a) * r * k];
    if (o.sharp) {
      for (let i = 0; i < profile.length - 1; i++) {
        const [p, q] = [profile[i]!, profile[i + 1]!];
        this.grid(nu, 1, (u, v) => spin(u * PI * 2, v ? q[0] : p[0], v ? q[1] : p[1]), { paint, follow, ring: true, m: o.m, cell: o.cell });
      }
    } else this.grid(nu, profile.length - 1, (u, v) => spin(u * PI * 2, ...profile[round(v * (profile.length - 1))]!), { paint, follow, ring: true, m: o.m, cell: o.cell });
  }

  /** Round cord along points; `r` may change along the way (0 at an end = a tip). */
  cord(points: readonly V3[], r: number | ((t: number) => number), paint: Paint, follow: Follow, o: { nu?: number; nv?: number; loop?: boolean; flat?: number; m?: THREE.Matrix4 } = {}): void {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), o.loop ?? false, "centripetal");
    const nv = this.seg(o.nv ?? points.length * 4, 3);
    const { normals, binormals } = curve.computeFrenetFrames(nv, o.loop ?? false);
    const centre = Array.from({ length: nv + 1 }, (_, i) => curve.getPoint(i / nv));
    const size = typeof r === "number" ? () => r : r;
    const flat = o.flat ?? 1;
    this.grid(this.seg(o.nu ?? 7, 5), nv, (u, v) => {
      const j = round(v * nv);
      const [c, n, b, a] = [centre[j]!, normals[j]!, binormals[j]!, u * PI * 2];
      const [x, y] = [cos(a) * size(v), sin(a) * size(v) * flat];
      return [c.x + n.x * x + b.x * y, c.y + n.y * x + b.y * y, c.z + n.z * x + b.z * y];
    }, { paint, follow, ring: true, m: o.m });
  }

  /** A shape cut out of a sheet, with a small bevel. `bend` curves it afterwards. */
  cut(shape: THREE.Shape, depth: number, paint: Paint, follow: Follow, o: { m?: THREE.Matrix4; bevel?: number; curve?: number; bend?: (p: THREE.Vector3) => void } = {}): void {
    const bevel = o.bevel ?? min(0.004, depth / 2);
    const g = new THREE.ExtrudeGeometry(shape, { depth: max(1e-4, depth - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: this.seg(o.curve ?? 6, 2) });
    const [p, n] = [g.getAttribute("position"), g.getAttribute("normal")];
    const v = new THREE.Vector3();
    const at: THREE.Vector3[] = [];
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      o.bend?.(v);
      if (o.m) v.applyMatrix4(o.m);
      at.push(v.clone());
    }
    const nm = new THREE.Matrix3().getNormalMatrix(o.m ?? new THREE.Matrix4());
    const [a, b] = [new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < p.count; i += 3) {
      const base = this.pos.length / 3;
      // Bent sheets get their direction from the bent faces.
      if (o.bend) a.subVectors(at[i + 1]!, at[i]!).cross(b.subVectors(at[i + 2]!, at[i]!)).normalize();
      for (let k = 0; k < 3; k++) {
        if (!o.bend) a.fromBufferAttribute(n, i + k).applyMatrix3(nm).normalize();
        const q = at[i + k]!;
        this.point(q.x, q.y, q.z, a.x, a.y, a.z, paint, follow);
      }
      this.idx.push(base, base + 1, base + 2);
    }
    g.dispose();
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute("aFinish", new THREE.Float32BufferAttribute(this.fin, 3));
    g.setAttribute("skinIndex", new THREE.Uint8BufferAttribute(this.joints, 4));
    g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(this.weights, 4));
    g.setIndex(this.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    // Big enough for every pose, so a dancing character is never dropped at the edge of the view.
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.7);
    return g;
  }
}

/** A height or an angle, fixed or depending on where along the other direction it is. */
export type Level = number | ((at: number) => number);
const level = (l: Level, at: number) => (typeof l === "number" ? l : l(at));

/** One level of a body part: height, half width, half depth, and where its middle is. */
export interface Ring {
  y: number;
  rx: number;
  rz: number;
  x?: number;
  z?: number;
}

/**
 * A body part or a garment around it: rounded all the way, wider and narrower along its height. Points are named by angle
 * (0 = front, + = towards their right) and height, so pockets, lapels, stripes and buttons can be laid on its surface.
 */
export class Shell {
  private readonly rx; private readonly rz; private readonly cx; private readonly cz;
  readonly bottom: number;
  readonly top: number;
  constructor(rings: readonly Ring[], readonly follow: Follow, readonly ripple?: (a: number, y: number) => number) {
    const r = [...rings].sort((a, b) => a.y - b.y);
    const y = r.map((k) => k.y);
    this.rx = through(y, r.map((k) => k.rx));
    this.rz = through(y, r.map((k) => k.rz));
    this.cx = through(y, r.map((k) => k.x ?? 0));
    this.cz = through(y, r.map((k) => k.z ?? 0));
    this.bottom = y[0]!;
    this.top = y.at(-1)!;
  }
  at(a: number, y: number, off = 0): V3 {
    const [rx, rz] = [this.rx(y), this.rz(y)];
    const o = off + (this.ripple?.(a, y) ?? 0);
    // Straight out from the surface, not from the middle, so raised parts are equally thick all around.
    const [nx, nz] = [sin(a) / max(rx, 1e-4), cos(a) / max(rz, 1e-4)];
    const l = Math.hypot(nx, nz);
    return [this.cx(y) + rx * sin(a) + (nx / l) * o, y, this.cz(y) - rz * cos(a) - (nz / l) * o];
  }

  /** The surface between two heights (they may differ by angle: necklines, hems), whole or open: `from` … `to` in angles. */
  skin(s: Sculpt, paint: Paint, o: { y0?: Level; y1?: Level; off?: number; nu?: number; nv?: number; from?: Level; to?: Level; cell?: GridOptions["cell"]; dye?: GridOptions["dye"]; face?: GridOptions["face"] } = {}): void {
    const [y0, y1] = [o.y0 ?? this.bottom, o.y1 ?? this.top];
    const { from, to } = o;
    const part = from !== undefined && to !== undefined;
    const middle = [y0, y1].map((y) => (typeof y === "number" ? y : y(0)));
    s.grid(s.seg(o.nu ?? 28, 8), s.seg(o.nv ?? 14, 1), (u, v) => {
      const near = mix(middle[0]!, middle[1]!, v);
      const a = part ? mix(level(from, near), level(to, near), u) : u * PI * 2 - PI;
      return this.at(a, min(this.top, max(this.bottom, mix(level(y0, a), level(y1, a), v))), o.off ?? 0);
    }, { paint, follow: this.follow, ring: !part, cell: o.cell, dye: o.dye, face: o.face });
  }

  /** A band around (hem, cuff, belt): stands out by `off` with rounded edges. */
  band(s: Sculpt, y0: number, y1: number, off: number, paint: Paint, o: { nu?: number; tilt?: (a: number) => number; cell?: GridOptions["cell"] } = {}): void {
    const rows = [0, 0.12, 0.5, 0.88, 1];
    const out = [0, 0.85, 1, 0.85, 0];
    s.grid(s.seg(o.nu ?? 28, 8), 4, (u, v) => {
      const k = round(v * 4);
      const a = u * PI * 2 - PI;
      return this.at(a, mix(y0, y1, rows[k]!) + (o.tilt?.(a) ?? 0), out[k]! * off);
    }, { paint, follow: this.follow, ring: true, cell: o.cell });
  }

  /** A piece of cloth laid on the surface: `f` maps the sheet (u, v 0–1) to [angle, height]. Its edges are turned in. */
  patch(s: Sculpt, f: (u: number, v: number) => readonly [number, number], off: number, paint: Paint, o: { nu?: number; nv?: number; lift?: (u: number, v: number) => number; cell?: GridOptions["cell"] } = {}): void {
    const [nu, nv] = [s.seg(o.nu ?? 6, 2) + 2, s.seg(o.nv ?? 6, 2) + 2];
    const inner = (i: number, n: number) => clamp01((i - 1) / (n - 2));
    s.grid(nu, nv, (u, v) => {
      const [i, j] = [round(u * nu), round(v * nv)];
      const edge = i === 0 || j === 0 || i === nu || j === nv;
      const [a, b] = [inner(i, nu), inner(j, nv)];
      const [t, y] = f(a, b);
      return this.at(t, y, edge ? -0.004 : off + (o.lift?.(a, b) ?? 0));
    }, { paint, follow: this.follow, cell: o.cell && ((iu, iv) => o.cell!(iu, iv, nu, nv)) });
  }

  /** A strip along a line of [angle, height] points, `w` metres wide. */
  strip(s: Sculpt, line: readonly (readonly [number, number])[], w: number | ((t: number) => number), off: number, paint: Paint, o: { nv?: number; cell?: GridOptions["cell"] } = {}): void {
    const t = line.map((_, i) => i / (line.length - 1));
    const [fa, fy] = [through(t, line.map((p) => p[0])), through(t, line.map((p) => p[1]))];
    const size = typeof w === "number" ? () => w : w;
    this.patch(s, (u, v) => {
      const [a, y] = [fa(v), fy(v)];
      const e = 0.02;
      const r = (this.rx(y) + this.rz(y)) / 2;
      const [da, dy] = [(fa(min(1, v + e)) - fa(max(0, v - e))) * r, fy(min(1, v + e)) - fy(max(0, v - e))];
      const l = Math.hypot(da, dy) || 1;
      const k = (u - 0.5) * size(v);
      return [a + ((dy / l) * k) / r, y - (da / l) * k];
    }, off, paint, { nu: 2, nv: o.nv ?? line.length * 5, cell: o.cell });
  }

  /** Round button, stud or gem sitting on the surface. */
  stud(s: Sculpt, a: number, y: number, r: number, paint: Paint, o: { high?: number; off?: number; nu?: number } = {}): void {
    const p = this.at(a, y, o.off ?? 0.004);
    s.ball(p, [r, r, r * (o.high ?? 0.5)], paint, this.follow, { nu: o.nu ?? 10, nv: 6, m: this.facing(a, y) });
  }

  /** Turns something that faces −Z so that it faces out of the surface at this place. */
  facing(a: number, y: number): THREE.Matrix4 {
    const [rx, rz] = [this.rx(y), this.rz(y)];
    const yaw = Math.atan2(sin(a) / rx, cos(a) / rz);
    const slope = ((this.rx(y + 0.02) + this.rz(y + 0.02)) - (this.rx(y - 0.02) + this.rz(y - 0.02))) / 0.08;
    return new THREE.Matrix4().makeRotationY(-yaw).multiply(new THREE.Matrix4().makeRotationX(-Math.atan(slope)));
  }
  /** Matrix to pin a flat shape (drawn on XY, thick towards +Z) onto the surface, facing out. */
  pin(a: number, y: number, off: number, size = 1, roll = 0): THREE.Matrix4 {
    const p = this.at(a, y, off);
    return new THREE.Matrix4().makeTranslation(p[0], p[1], p[2])
      .multiply(this.facing(a, y))
      .multiply(new THREE.Matrix4().makeRotationY(PI))
      .multiply(new THREE.Matrix4().makeRotationZ(roll))
      .multiply(new THREE.Matrix4().makeScale(size, size, 1));
  }
}

export const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, k = 1): THREE.Matrix4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")), new THREE.Vector3(k, k, k));
