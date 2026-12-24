/**
 * Building kit of the mall: thousands of simple pieces (boxes, cylinders, foliage blobs, sign boards…) drawn with one
 * InstancedMesh per shape. Every piece carries its own colour, material (oak, limestone, brass, canvas… see surfaces.ts),
 * glow, roughness and metalness, so a whole avenue with its 20 shops costs about ten draw calls.
 */
import * as THREE from "three";
import { SURFACES, kitMaterial, type KitShading, type SurfaceId } from "./surfaces";

export interface Surf {
  c: THREE.ColorRepresentation;
  /** Light it gives off, as a multiple of its colour (0 = none, 0.3 = well-lit wall, 2+ = lamp). */
  glow?: number;
  rough?: number;
  metal?: number;
  /** What it is made of (default: painted). */
  m?: SurfaceId;
  /** Edge rounding in metres (boxes and cylinders; default 1 cm). */
  edge?: number;
}

export type ShapeId = "box" | "cyl" | "sph" | "cone" | "taper" | "ring" | "bowl" | "torus" | "sign" | "signEdge" | "awning" | "awningLight";

// ───────────────────────────── shapes ─────────────────────────────

/** Sign board on a shop front (metres). */
export const SIGN = { w: 6.7, h: 1.16, r: 0.5 } as const;
/** Striped awning over the door: width, reach out from the wall, drop, stripes. */
export const AWNING = { w: 4.9, reach: 1.0, drop: 0.42, stripes: 11 } as const;

export function roundedRect(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h);
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r);
  s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/**
 * Box whose edges the shader rounds (surfaces.ts): the usual six faces plus the narrow strips and corners between them,
 * which reuse the faces' own points and normals, so the light rolls smoothly over every edge at no extra vertex cost.
 */
function softBox(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1);
  g.deleteAttribute("uv");
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const idx = [...(g.index!.array as Uint16Array)];
  const find = (s: readonly number[], axis: number) => {
    for (let i = 0; i < p.count; i++) if ([0, 1, 2].every((k) => p.getComponent(i, k) * s[k]! > 0) && Math.abs(n.getComponent(i, axis)) > 0.5) return i;
    return 0;
  };
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const o = new THREE.Vector3();
  /** Triangle wound so that it faces outwards (corner points pulled apart along their normals to get a direction). */
  const tri = (i: number, j: number, k: number) => {
    const at = (v: THREE.Vector3, q: number) => v.fromBufferAttribute(p, q).multiplyScalar(0.8).addScaledVector(o.fromBufferAttribute(n, q), 0.1);
    at(a, i);
    at(b, j);
    at(c, k);
    const mid = a.clone().add(b).add(c);
    const face = b.sub(a).cross(c.sub(a));
    idx.push(...(face.dot(mid) > 0 ? [i, j, k] : [i, k, j]));
  };
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3;
    const v = (axis + 2) % 3;
    for (const su of [-1, 1]) for (const sv of [-1, 1]) {
      const end = (e: number) => {
        const s = [0, 0, 0];
        s[axis] = e;
        s[u] = su;
        s[v] = sv;
        return s;
      };
      const q = [find(end(-1), u), find(end(1), u), find(end(1), v), find(end(-1), v)] as const;
      tri(q[0], q[1], q[2]);
      tri(q[0], q[2], q[3]);
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri(find([x, y, z], 0), find([x, y, z], 1), find([x, y, z], 2));
  g.setIndex(idx);
  return g;
}

/** Cylinder with rims the shader rounds (same idea as softBox). */
function softCylinder(seg = 32): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const ringAt = (y: number, up: number) => {
    const base = pos.length / 3;
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * Math.PI * 2;
      const [c, s] = [Math.cos(t), Math.sin(t)];
      pos.push(c * 0.5, y, s * 0.5);
      if (up) nor.push(0, up, 0);
      else nor.push(c, 0, s);
    }
    return base;
  };
  const rings = [ringAt(-0.5, -1), ringAt(-0.5, 0), ringAt(0.5, 0), ringAt(0.5, 1)];
  for (let r = 0; r < 3; r++) for (let i = 0; i < seg; i++) {
    const [a, b] = [rings[r]! + i, rings[r + 1]! + i];
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  for (let i = 1; i < seg - 1; i++) idx.push(rings[0]!, rings[0]! + i, rings[0]! + i + 1, rings[3]!, rings[3]! + i + 1, rings[3]! + i);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/** Turned profile (radius, height) spun around y. */
const lathe = (pts: readonly (readonly [number, number])[], seg = 48) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);

/** Turned stone basin with a rolled rim, outer radius 0.5, height 1 (y 0–1). */
function bowlGeometry(): THREE.BufferGeometry {
  const pts: [number, number][] = [[0.0, 0.0], [0.1, 0.0]];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    pts.push([0.1 + 0.37 * Math.sin((t * Math.PI) / 2), 0.02 + 0.8 * (1 - Math.cos((t * Math.PI) / 2))]);
  }
  for (let i = 0; i <= 8; i++) {
    const a = -0.5 + (i / 8) * Math.PI * 1.1;
    pts.push([0.478 + Math.cos(a) * 0.022, 0.91 + Math.sin(a) * 0.09]);
  }
  for (let i = 0; i <= 8; i++) {
    const t = 1 - i / 8;
    pts.push([0.44 * Math.sin((t * Math.PI) / 2), 0.4 + 0.5 * (1 - Math.cos((t * Math.PI) / 2))]);
  }
  return lathe(pts, 64);
}

/** Awning stripes of one parity: sloped cloth + a rounded valance hanging off the front edge, back edge on y = 0. */
function awningGeometry(odd: 0 | 1): THREE.BufferGeometry {
  const { w, reach, drop, stripes } = AWNING;
  const sw = w / stripes;
  const T = 0.03;
  const pos: number[] = [];
  const nor: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => {
    const u = new THREE.Vector3(...(a as [number, number, number]));
    const n = new THREE.Vector3(...(b as [number, number, number])).sub(u).cross(new THREE.Vector3(...(d as [number, number, number])).sub(u)).normalize();
    for (const v of [a, b, c, a, c, d]) {
      pos.push(...v);
      nor.push(n.x, n.y, n.z);
    }
  };
  for (let i = odd; i < stripes; i += 2) {
    const x0 = -w / 2 + i * sw;
    const x1 = x0 + sw;
    quad([x0, -drop, reach], [x1, -drop, reach], [x1, 0, 0], [x0, 0, 0]); // cloth, top side
    quad([x1, -drop - T, reach], [x0, -drop - T, reach], [x0, -T, 0], [x1, -T, 0]); // underside
    // Valance: a strip with a half-round end, both sides.
    const cx = (x0 + x1) / 2;
    const r = sw / 2;
    const y0 = -drop;
    const y1 = -drop - 0.14;
    for (const s of [1, -1]) {
      const z = reach + (s > 0 ? 0 : -T);
      if (s > 0) quad([x0, y1, z], [x1, y1, z], [x1, y0, z], [x0, y0, z]);
      else quad([x1, y1, z], [x0, y1, z], [x0, y0, z], [x1, y0, z]);
      const N = 6;
      for (let k = 0; k < N; k++) {
        const a0 = Math.PI + (k / N) * Math.PI;
        const a1 = Math.PI + ((k + 1) / N) * Math.PI;
        const p0 = [cx + Math.cos(a0) * r, y1 + Math.sin(a0) * r, z];
        const p1 = [cx + Math.cos(a1) * r, y1 + Math.sin(a1) * r, z];
        for (const v of s > 0 ? [[cx, y1, z], p0, p1] : [[cx, y1, z], p1, p0]) {
          pos.push(...v);
          nor.push(0, 0, s);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

function shapeGeometry(id: ShapeId): THREE.BufferGeometry {
  const bevel = { bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 3, curveSegments: 10 };
  switch (id) {
    case "box": return softBox();
    case "cyl": return softCylinder();
    case "sph": return new THREE.SphereGeometry(0.5, 32, 20);
    case "cone": return new THREE.ConeGeometry(0.5, 1, 32);
    case "taper": return new THREE.CylinderGeometry(0.31, 0.5, 1, 14, 3, true);
    case "ring": return lathe([[0.42, 0.0], [0.5, 0.0], [0.5, 0.94], [0.494, 0.985], [0.482, 1.0], [0.438, 1.0], [0.426, 0.985], [0.42, 0.94], [0.42, 0.0]], 64);
    case "bowl": return bowlGeometry();
    case "torus": return new THREE.TorusGeometry(0.5, 0.045, 14, 56);
    case "sign": return new THREE.ExtrudeGeometry(roundedRect(SIGN.w, SIGN.h, SIGN.r), { depth: 0.12, ...bevel });
    case "signEdge": return new THREE.ExtrudeGeometry(roundedRect(SIGN.w + 0.24, SIGN.h + 0.24, SIGN.r + 0.12), { depth: 0.07, ...bevel });
    case "awning": return awningGeometry(0);
    case "awningLight": return awningGeometry(1);
  }
}

// ───────────────────────────── builder ─────────────────────────────

const I = new THREE.Matrix4();
const P = new THREE.Vector3();
const Q = new THREE.Quaternion();
const S = new THREE.Vector3();
const E = new THREE.Euler();
const C = new THREE.Color();

const SHADING: Partial<Record<ShapeId, KitShading>> = { box: "box", cyl: "round" };

export class Kit {
  /** Placement of the pieces being added (e.g. one shop's local frame). */
  frame = new THREE.Matrix4();
  private parts = new Map<ShapeId, { m: number[]; c: number[]; s: number[]; t: number[] }>();

  /** Add a piece: centre, size, surface, optional rotation (radians, XYZ order YXZ). */
  add(shape: ShapeId, x: number, y: number, z: number, sx: number, sy: number, sz: number, surf: Surf, rx = 0, ry = 0, rz = 0): this {
    let p = this.parts.get(shape);
    if (!p) this.parts.set(shape, (p = { m: [], c: [], s: [], t: [] }));
    I.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, "YXZ")), S.set(sx, sy, sz)).premultiply(this.frame);
    p.m.push(...I.elements);
    C.set(surf.c);
    p.c.push(C.r, C.g, C.b);
    p.s.push(surf.glow ?? 0, surf.rough ?? 0.7, surf.metal ?? 0);
    p.t.push(SURFACES.indexOf(surf.m ?? "paint"), (p.s.length * 0.0713) % 1, surf.edge ?? 0.01);
    return this;
  }

  /** Axis-aligned box from its min and max corners. */
  span(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, surf: Surf): this {
    return this.add("box", (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), surf);
  }

  /** Upright cylinder standing on `y`. */
  post(x: number, y: number, z: number, r: number, h: number, surf: Surf): this {
    return this.add("cyl", x, y + h / 2, z, r * 2, h, r * 2, surf);
  }

  meshes(castShadow: boolean, glass = false): THREE.InstancedMesh[] {
    return [...this.parts].map(([shape, p]) => {
      const n = p.c.length / 3;
      const g = shapeGeometry(shape);
      g.setAttribute("aSurf", new THREE.InstancedBufferAttribute(new Float32Array(p.s), 3));
      g.setAttribute("aTex", new THREE.InstancedBufferAttribute(new Float32Array(p.t), 3));
      const im = new THREE.InstancedMesh(g, kitMaterial(SHADING[shape] ?? "free", glass), n);
      (im.instanceMatrix.array as Float32Array).set(p.m);
      im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(p.c), 3);
      im.castShadow = castShadow;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      return im;
    });
  }
}

// ───────────────────────────── flat quads (floors, pictures, soft shadows) ─────────────────────────────

export type UvRect = readonly [u0: number, v0: number, u1: number, v1: number];
const FULL: UvRect = [0, 0, 1, 1];

/** Many textured rectangles in one mesh. */
export class Quads {
  frame = new THREE.Matrix4();
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];

  get empty() {
    return this.idx.length === 0;
  }

  private push(corners: THREE.Vector3[], normal: THREE.Vector3, uv: readonly (readonly [number, number])[], color: THREE.ColorRepresentation, k: number) {
    const base = this.pos.length / 3;
    C.set(color).multiplyScalar(k);
    corners.forEach((c, i) => {
      c.applyMatrix4(this.frame);
      this.pos.push(c.x, c.y, c.z);
      this.nor.push(normal.x, normal.y, normal.z);
      this.uv.push(...uv[i]!);
      this.col.push(C.r, C.g, C.b);
    });
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Upright picture: centre, size, facing yaw (0 = +z). */
  wall(x: number, y: number, z: number, w: number, h: number, yaw: number, uv: UvRect = FULL, color: THREE.ColorRepresentation = "#ffffff", k = 1): this {
    const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
    const pts = ([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]] as const).map(([a, b]) => new THREE.Vector3(a, b, 0).applyMatrix4(m));
    const n = new THREE.Vector3(0, 0, 1).transformDirection(m).transformDirection(this.frame);
    this.push(pts, n, [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]], color, k);
    return this;
  }

  /** Flat on the floor (facing up), or a ceiling with `down`. UVs in metres / `tile`, or a 0–1 picture without it. */
  floor(x0: number, x1: number, z0: number, z1: number, y: number, tile: readonly [number, number] | null, color: THREE.ColorRepresentation = "#ffffff", k = 1, origin: readonly [number, number] = [0, 0]): this {
    const pts = [new THREE.Vector3(x0, y, z1), new THREE.Vector3(x1, y, z1), new THREE.Vector3(x1, y, z0), new THREE.Vector3(x0, y, z0)];
    const uv = pts.map((p) => (tile ? ([(p.x - origin[0]) / tile[0], -(p.z - origin[1]) / tile[1]] as const) : ([p.x === x0 ? 0 : 1, p.z === z1 ? 0 : 1] as const)));
    this.push(pts, new THREE.Vector3(0, 1, 0).transformDirection(this.frame), uv, color, k);
    return this;
  }

  /** Soft dark edge: a strip along a → b, darkest on that line and gone after `reach` (needs edgeTexture). */
  edge(a: readonly [number, number, number], b: readonly [number, number, number], reach: readonly [number, number, number], k = 1): this {
    const [p, q, d] = [new THREE.Vector3(...a), new THREE.Vector3(...b), new THREE.Vector3(...reach)];
    this.push([p, q, q.clone().add(d), p.clone().add(d)], new THREE.Vector3(0, 1, 0), [[0, 0], [1, 0], [1, 1], [0, 1]], "#ffffff", k);
    return this;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}
