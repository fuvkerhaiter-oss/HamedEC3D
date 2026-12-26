/**
 * Way-finding through the store and the mall: the same walls, shelves and planters the shopper bumps into are painted
 * onto a grid, and the shortest comfortable way around them is searched there (A*), then straightened. Pure data and
 * math; the grid (~60,000 cells) is built once per set of obstacles.
 */
import type { Rect } from "../collision";

export type Point = readonly [x: number, z: number];

const CELL = 0.5; // m
const BODY = 0.42; // m kept between the way and anything solid
const COMFORT = 1.1; // m: closer than this is allowed but avoided

export interface NavGrid {
  x0: number;
  z0: number;
  w: number;
  h: number;
  /** 0 = blocked, 1 = free, 2 = free but close to something. */
  cell: Uint8Array;
  /** Connected area of each free cell (0 = none), so a pin never lands somewhere unreachable. */
  area: Uint16Array;
}

export interface NavBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export function buildNav(rects: readonly Rect[], b: NavBounds): NavGrid {
  const w = Math.ceil((b.maxX - b.minX) / CELL);
  const h = Math.ceil((b.maxZ - b.minZ) / CELL);
  const cell = new Uint8Array(w * h).fill(1);
  const paint = (grow: number, from: number, to: number) => {
    for (const r of rects) {
      const i0 = Math.max(0, Math.ceil((r.minX - grow - b.minX) / CELL - 0.5));
      const i1 = Math.min(w - 1, Math.floor((r.maxX + grow - b.minX) / CELL - 0.5));
      const j0 = Math.max(0, Math.ceil((r.minZ - grow - b.minZ) / CELL - 0.5));
      const j1 = Math.min(h - 1, Math.floor((r.maxZ + grow - b.minZ) / CELL - 0.5));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (!from || cell[j * w + i] === from) cell[j * w + i] = to;
    }
  };
  paint(COMFORT, 1, 2);
  paint(BODY, 0, 0);
  // Flood fill: which cells hang together.
  const area = new Uint16Array(w * h);
  const stack: number[] = [];
  let id = 0;
  for (let s = 0; s < cell.length; s++) {
    if (!cell[s] || area[s]) continue;
    area[s] = ++id;
    stack.push(s);
    while (stack.length) {
      const c = stack.pop()!;
      const i = c % w;
      for (const n of [i > 0 ? c - 1 : -1, i < w - 1 ? c + 1 : -1, c - w, c + w])
        if (n >= 0 && n < cell.length && cell[n] && !area[n]) {
          area[n] = id;
          stack.push(n);
        }
    }
  }
  return { x0: b.minX, z0: b.minZ, w, h, cell, area };
}

const toCell = (g: NavGrid, x: number, z: number) => [Math.floor((x - g.x0) / CELL), Math.floor((z - g.z0) / CELL)] as const;
const toPoint = (g: NavGrid, c: number): Point => [g.x0 + ((c % g.w) + 0.5) * CELL, g.z0 + (Math.floor(c / g.w) + 0.5) * CELL];

/** Closest free cell to a point (within `reach` metres), in the given area if there is one. */
function nearestCell(g: NavGrid, x: number, z: number, area: number, reach = 6): number {
  const [ci, cj] = toCell(g, x, z);
  let best = -1;
  let bestD = Infinity;
  const R = Math.ceil(reach / CELL);
  for (let r = 0; r <= R; r++) {
    for (let j = cj - r; j <= cj + r; j++) {
      const edge = j === cj - r || j === cj + r;
      for (let i = ci - r; i <= ci + r; i += edge ? 1 : Math.max(1, 2 * r)) {
        if (i < 0 || j < 0 || i >= g.w || j >= g.h) continue;
        const c = j * g.w + i;
        if (!g.cell[c] || (area && g.area[c] !== area)) continue;
        const d = (i - ci) ** 2 + (j - cj) ** 2;
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
    }
    if (best >= 0 && r * r > bestD) break;
  }
  return best;
}

/** The walkable spot closest to where someone pointed, reachable from `from`; null when there is none nearby. */
export function snapToFloor(g: NavGrid, from: Point, x: number, z: number): Point | null {
  const s = nearestCell(g, from[0], from[1], 0);
  if (s < 0) return null;
  const c = nearestCell(g, x, z, g.area[s]!);
  return c < 0 ? null : toPoint(g, c);
}

/** Straight line between two cells without touching anything (nor squeezing past something, unless `tight`). */
function clear(g: NavGrid, a: Point, b: Point, tight: boolean): boolean {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL * 0.45));
  for (let k = 0; k <= n; k++) {
    const t = n ? k / n : 0;
    const [i, j] = toCell(g, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
    const v = i < 0 || j < 0 || i >= g.w || j >= g.h ? 0 : g.cell[j * g.w + i]!;
    if (v === 0 || (v === 2 && !tight)) return false;
  }
  return true;
}

/** Can one walk straight from a to b? */
export const inSight = (g: NavGrid, a: Point, b: Point): boolean => clear(g, a, b, true);

/** The point `d` metres along a way. */
export function pointAt(p: readonly Point[], d: number): Point {
  let left = d;
  for (let i = 1; i < p.length; i++) {
    const [[ax, az], [bx, bz]] = [p[i - 1]!, p[i]!];
    const len = Math.hypot(bx - ax, bz - az);
    if (left <= len) return len ? [ax + ((bx - ax) * left) / len, az + ((bz - az) * left) / len] : [ax, az];
    left -= len;
  }
  return p[p.length - 1]!;
}

export interface Route {
  points: Point[];
  /** Metres. */
  length: number;
}

export function findRoute(g: NavGrid, from: Point, to: Point): Route | null {
  const s = nearestCell(g, from[0], from[1], 0);
  if (s < 0) return null;
  const e = nearestCell(g, to[0], to[1], g.area[s]!);
  if (e < 0) return null;
  const { w, cell } = g;
  const cost = new Float32Array(cell.length).fill(Infinity);
  const prev = new Int32Array(cell.length).fill(-1);
  const done = new Uint8Array(cell.length);
  const ei = e % w;
  const ej = Math.floor(e / w);
  const guess = (c: number) => {
    const dx = Math.abs((c % w) - ei);
    const dy = Math.abs(Math.floor(c / w) - ej);
    return Math.max(dx, dy) + 0.4142 * Math.min(dx, dy);
  };
  // Binary heap of [priority, cell].
  const hp: number[] = [];
  const hc: number[] = [];
  const push = (p: number, c: number) => {
    let i = hp.length;
    hp.push(p);
    hc.push(c);
    while (i > 0) {
      const q = (i - 1) >> 1;
      if (hp[q]! <= p) break;
      hp[i] = hp[q]!;
      hc[i] = hc[q]!;
      i = q;
    }
    hp[i] = p;
    hc[i] = c;
  };
  const pop = (): number => {
    const top = hc[0]!;
    const p = hp.pop()!;
    const c = hc.pop()!;
    const n = hp.length;
    if (n) {
      let i = 0;
      for (;;) {
        let k = 2 * i + 1;
        if (k >= n) break;
        if (k + 1 < n && hp[k + 1]! < hp[k]!) k++;
        if (hp[k]! >= p) break;
        hp[i] = hp[k]!;
        hc[i] = hc[k]!;
        i = k;
      }
      hp[i] = p;
      hc[i] = c;
    }
    return top;
  };
  cost[s] = 0;
  push(guess(s), s);
  while (hp.length) {
    const c = pop();
    if (c === e) break;
    if (done[c]) continue;
    done[c] = 1;
    const i = c % w;
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        if ((!di && !dj) || i + di < 0 || i + di >= w) continue;
        const n = c + dj * w + di;
        if (n < 0 || n >= cell.length || !cell[n] || done[n]) continue;
        if (di && dj && (!cell[c + di] || !cell[c + dj * w])) continue; // no cutting corners
        const k = cost[c]! + (di && dj ? 1.4142 : 1) * (cell[n] === 2 ? 2.2 : 1);
        if (k < cost[n]!) {
          cost[n] = k;
          prev[n] = c;
          push(k + guess(n), n);
        }
      }
  }
  if (e !== s && prev[e] === -1) return null;
  const raw: Point[] = [];
  for (let c = e; c !== -1; c = prev[c]!) raw.push(toPoint(g, c));
  raw.reverse();
  // Straighten: from each corner jump to the furthest point in plain sight.
  const points: Point[] = [from];
  let at = 0;
  while (at < raw.length - 1) {
    let next = at + 1;
    for (let k = raw.length - 1; k > at + 1; k--) if (clear(g, raw[at]!, raw[k]!, false)) {
      next = k;
      break;
    }
    points.push(raw[next]!);
    at = next;
  }
  if (points.length === 1) points.push(raw[raw.length - 1]!);
  return { points, length: pathLength(points) };
}

export function pathLength(p: readonly Point[]): number {
  let n = 0;
  for (let i = 1; i < p.length; i++) n += Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![1] - p[i - 1]![1]);
  return n;
}

/** Where someone is along a route: metres from it, metres left to the end, and the piece of it they are on. */
export function progress(p: readonly Point[], x: number, z: number): { off: number; left: number; seg: number; t: number } {
  let off = Infinity;
  let seg = 0;
  let t = 0;
  for (let i = 1; i < p.length; i++) {
    const [ax, az] = p[i - 1]!;
    const dx = p[i]![0] - ax;
    const dz = p[i]![1] - az;
    const l2 = dx * dx + dz * dz;
    const k = l2 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
    const d = Math.hypot(ax + dx * k - x, az + dz * k - z);
    if (d < off - 0.05) {
      off = d;
      seg = i - 1;
      t = k;
    }
  }
  const a = p[seg]!;
  const b = p[seg + 1] ?? a;
  let left = Math.hypot(b[0] - a[0], b[1] - a[1]) * (1 - t);
  for (let i = seg + 2; i < p.length; i++) left += Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![1] - p[i - 1]![1]);
  return { off, left, seg, t };
}
