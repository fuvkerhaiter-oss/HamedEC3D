/**
 * Balloon animals: every limb is one long balloon, pinched where it is twisted, with the fine creases a real balloon
 * gets there. Our own dog and cat, made from code (nothing to download, nothing to license).
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type P3 = readonly [number, number, number];

export interface Balloon {
  from: P3;
  to: P3;
  /** Thickest radius. */
  r: number;
  /** Bends the balloon: how far its middle is pushed. */
  bow?: P3;
  /** 0 = same thickness all along, + = fuller towards `to`, − = fuller towards `from`. */
  taper?: number;
  /** Pointed end (ears). */
  point?: number;
}

const UP = new THREE.Vector3(0, 1, 0);

/** One balloon as a closed surface along a gently bent line. */
export function balloon({ from, to, r, bow = [0, 0, 0], taper = 0, point = 0 }: Balloon, q: number): THREE.BufferGeometry {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const mid = a.clone().add(b).multiplyScalar(0.5).add(new THREE.Vector3(...bow).multiplyScalar(2));
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  const rows = Math.round(34 * q);
  const cols = Math.round(40 * q);
  // Frames carried along the line, so the creases don't twist.
  let side = new THREE.Vector3().crossVectors(curve.getTangent(0), Math.abs(curve.getTangent(0).y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP).normalize();
  const pos: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i <= rows; i++) {
    // More rows near the ends, where the shape turns.
    const t = 0.5 - Math.cos((i / rows) * Math.PI) / 2;
    curve.getPoint(t, c);
    const dir = curve.getTangent(t);
    const other = new THREE.Vector3().crossVectors(dir, side).normalize();
    side = new THREE.Vector3().crossVectors(other, dir).normalize();
    const u = Math.abs(2 * t - 1);
    let full = Math.pow(Math.max(0, 1 - Math.pow(u, 3.1)), 0.46);
    if (point) full *= t > 0.5 ? 1 - point * Math.pow((t - 0.5) * 2, 1.6) : 1;
    const R = r * full * (1 + taper * (t - 0.5));
    const crease = 0.055 * Math.pow(u, 7);
    for (let k = 0; k <= cols; k++) {
      const s = (k / cols) * Math.PI * 2;
      const w = R * (1 + crease * Math.cos(s * 11));
      v.copy(c).addScaledVector(side, Math.cos(s) * w).addScaledVector(other, Math.sin(s) * w);
      pos.push(v.x, v.y, v.z);
      if (i < rows && k < cols) {
        const o = i * (cols + 1) + k;
        idx.push(o, o + 1, o + cols + 1, o + 1, o + cols + 2, o + cols + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // First and last column are the same line: give them the same normal, or a seam shows in the mirror finish.
  const n = g.getAttribute("normal");
  for (let i = 0; i <= rows; i++) {
    const [p, z] = [i * (cols + 1), i * (cols + 1) + cols];
    v.fromBufferAttribute(n, p).add(new THREE.Vector3().fromBufferAttribute(n, z)).normalize();
    n.setXYZ(p, v.x, v.y, v.z);
    n.setXYZ(z, v.x, v.y, v.z);
  }
  return g;
}

export function knot([x, y, z]: P3, r: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, 18, 12);
  g.deleteAttribute("uv");
  return g.translate(x, y, z);
}

function build(list: Balloon[], knots: [P3, number][], scale: number, q: number): THREE.BufferGeometry {
  const parts = [...list.map((b) => balloon(b, q)), ...knots.map(([p, r]) => knot(p, r))];
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return g.scale(scale, scale, scale);
}

const both = (f: (s: 1 | -1) => Balloon[]): Balloon[] => [...f(1), ...f(-1)];

/** Dog, looking along +x, paws on y = 0. About 3.75 units high before `scale`. */
export function balloonDog(scale: number, q = 1): THREE.BufferGeometry {
  const list: Balloon[] = [
    { from: [-0.86, 1.66, 0], to: [0.8, 1.72, 0], r: 0.44, bow: [0, 0.05, 0] }, // body
    { from: [0.8, 1.74, 0], to: [1.16, 2.78, 0], r: 0.33, bow: [0.06, 0, 0] }, // neck
    { from: [1.12, 2.8, 0], to: [2.12, 2.64, 0], r: 0.35, bow: [0, 0.06, 0], taper: -0.24 }, // muzzle
    { from: [-0.9, 1.7, 0], to: [-1.5, 2.86, 0], r: 0.17, bow: [-0.12, -0.06, 0] }, // tail
    ...both((s) => [
      { from: [0.8, 1.7, s * 0.05], to: [1.0, 0.0, s * 0.44], r: 0.29, bow: [0.05, 0, s * 0.05], taper: 0.24 },
      { from: [-0.88, 1.66, s * 0.05], to: [-1.04, 0.0, s * 0.44], r: 0.29, bow: [-0.05, 0, s * 0.05], taper: 0.24 },
      { from: [1.12, 2.82, s * 0.04], to: [0.78, 3.74, s * 0.46], r: 0.25, bow: [-0.02, 0.04, s * 0.05], taper: 0.2 },
    ]),
  ];
  return build(list, [
    [[2.17, 2.63, 0], 0.085],
    [[2.25, 2.62, 0], 0.05],
    [[-1.52, 2.9, 0], 0.1],
    [[0.8, 1.72, 0], 0.16],
    [[-0.88, 1.68, 0], 0.16],
    [[1.13, 2.8, 0], 0.13],
  ], scale, q);
}

/** Cat sitting upright, looking along +x, seat on y = 0. About 1.9 units high before `scale`. */
export function balloonCat(scale: number, q = 1): THREE.BufferGeometry {
  const list: Balloon[] = [
    { from: [-0.1, 0.04, 0], to: [0.06, 1.12, 0], r: 0.35, taper: -0.5, bow: [-0.05, 0, 0] }, // body
    { from: [0.08, 1.04, 0], to: [0.08, 1.66, 0], r: 0.35 }, // head
    { from: [0.3, 1.27, 0], to: [0.5, 1.25, 0], r: 0.13 }, // muzzle
    { from: [-0.34, 0.1, 0], to: [-0.52, 1.06, -0.24], r: 0.085, bow: [-0.2, -0.08, 0] }, // tail
    ...both((s) => [
      { from: [0.1, 0.86, s * 0.09], to: [0.36, 0.0, s * 0.15], r: 0.115, bow: [0.05, 0.03, 0], taper: 0.2 },
      { from: [-0.28, 0.14, s * 0.24], to: [0.24, 0.1, s * 0.34], r: 0.17 },
      { from: [0.05, 1.5, s * 0.17], to: [0.0, 1.93, s * 0.29], r: 0.135, point: 0.72 },
    ]),
  ];
  return build(list, [[[0.09, 1.06, 0], 0.13], [[0.51, 1.27, 0], 0.045], [[-0.53, 1.08, -0.25], 0.06]], scale, q);
}

// ───────────────────────────── the paw in the air ─────────────────────────────

/** Where a paw print is: heel and four toes in a 2 × 2 square around 0,0 (y up). */
export function inPaw(x: number, y: number): boolean {
  const e = (cx: number, cy: number, rx: number, ry: number, a: number) => {
    const [dx, dy, c, s] = [x - cx, y - cy, Math.cos(a), Math.sin(a)];
    return ((dx * c + dy * s) / rx) ** 2 + ((-dx * s + dy * c) / ry) ** 2 < 1;
  };
  return e(0, -0.42, 0.62, 0.5, 0) || e(-0.76, 0.16, 0.22, 0.33, 0.4) || e(-0.29, 0.62, 0.24, 0.36, 0.12) || e(0.29, 0.62, 0.24, 0.36, -0.12) || e(0.76, 0.16, 0.22, 0.33, -0.4);
}

export interface FloatingBall {
  x: number;
  y: number;
  z: number;
  r: number;
}

/**
 * Golden balls hung at all depths that line up into one big paw print for someone standing at `eye` and looking along
 * +x. From anywhere else they are a cloud.
 */
export function pawCloud(eye: P3, { near, far, tilt, size, step }: { near: number; far: number; tilt: number; size: number; step: number }): FloatingBall[] {
  const out: FloatingBall[] = [];
  let n = 0;
  for (let row = 0; row * step * 0.87 <= 2.2; row++) {
    for (let col = 0; col * step <= 2.4; col++) {
      const u = -1.2 + col * step + (row % 2 ? step / 2 : 0);
      const v = -1.1 + row * step * 0.87;
      if (!inPaw(u, v)) continue;
      n++;
      // Depths spread evenly without neighbours sharing one (golden ratio).
      const d = near + ((n * 0.618034) % 1) * (far - near);
      out.push({ x: eye[0] + d, y: eye[1] + d * (Math.tan(tilt) + v * size), z: eye[2] + d * u * size, r: d * size * step * 0.47 });
    }
  }
  return out;
}
