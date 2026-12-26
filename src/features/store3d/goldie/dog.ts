/**
 * Goldie's body: the balloon dog of the entrance hall in small, cut into parts that turn in their joints. Looks along
 * +x, paws on y = 0. All measures below are in the balloon dog's own units; `S` makes it knee-high (about 1 m to the ears).
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { balloon, type Balloon, knot } from "../hall/balloons";

export const S = 0.27;
type P3 = readonly [number, number, number];

export const JOINT = { hip: [-0.88, 1.66, 0], shoulder: [0.8, 1.7, 0], neck: [0.8, 1.74, 0], head: [1.14, 2.8, 0], tail: [-0.92, 1.76, 0] } as const satisfies Record<string, P3>;
/** From one joint to the next, in metres. */
export const between = (from: P3, to: P3): [number, number, number] => [(to[0] - from[0]) * S, (to[1] - from[1]) * S, (to[2] - from[2]) * S];
export const at = (p: P3, from: P3): [number, number, number] => between(from, p);

function part(joint: P3, list: Balloon[], knots: [P3, number][], q: number): THREE.BufferGeometry {
  const pieces = [...list.map((b) => balloon(b, q)), ...knots.map(([p, r]) => knot(p, r))];
  const g = mergeGeometries(pieces)!;
  pieces.forEach((p) => p.dispose());
  return g.translate(-joint[0], -joint[1], -joint[2]).scale(S, S, S);
}

export interface DogParts {
  body: THREE.BufferGeometry;
  neck: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  /** Right and left differ only in which way they lean. */
  front: [THREE.BufferGeometry, THREE.BufferGeometry];
  back: [THREE.BufferGeometry, THREE.BufferGeometry];
}

export function dogParts(q: number): DogParts {
  const { hip, shoulder, neck, head, tail } = JOINT;
  const front = (s: 1 | -1) => part(shoulder, [{ from: [0.8, 1.7, s * 0.05], to: [0.86, 0, s * 0.42], r: 0.29, bow: [0.04, 0, s * 0.05], taper: 0.24 }], [], q);
  const back = (s: 1 | -1) => part(hip, [{ from: [-0.88, 1.66, s * 0.05], to: [-0.92, 0, s * 0.42], r: 0.29, bow: [-0.04, 0, s * 0.05], taper: 0.24 }], [], q);
  return {
    body: part(hip, [{ from: [-0.86, 1.66, 0], to: [0.8, 1.72, 0], r: 0.44, bow: [0, 0.05, 0] }], [[[0.8, 1.72, 0], 0.17], [[-0.88, 1.68, 0], 0.17]], q),
    neck: part(neck, [{ from: [0.8, 1.74, 0], to: [1.16, 2.78, 0], r: 0.33, bow: [0.06, 0, 0] }], [], q),
    head: part(head, [
      { from: [1.12, 2.8, 0], to: [2.12, 2.64, 0], r: 0.37, bow: [0, 0.06, 0], taper: -0.24 },
      { from: [1.12, 2.82, 0.04], to: [0.78, 3.7, 0.48], r: 0.25, bow: [-0.02, 0.04, 0.05], taper: 0.2 },
      { from: [1.12, 2.82, -0.04], to: [0.78, 3.7, -0.48], r: 0.25, bow: [-0.02, 0.04, -0.05], taper: 0.2 },
    ], [[[1.13, 2.8, 0], 0.14]], q),
    tail: part(tail, [{ from: [-0.92, 1.72, 0], to: [-1.52, 2.86, 0], r: 0.17, bow: [-0.12, -0.06, 0] }], [[[-1.54, 2.9, 0], 0.1]], q),
    front: [front(1), front(-1)],
    back: [back(1), back(-1)],
  };
}

export function disposeDog(d: DogParts): void {
  for (const g of [d.body, d.neck, d.head, d.tail, ...d.front, ...d.back]) g.dispose();
}

// ───────────────────────────── how it moves (pure numbers, tested) ─────────────────────────────

export interface Pose {
  /** Hips above the floor and torso tilt (sitting). */
  hipY: number;
  tilt: number;
  /** Turn of each leg in its joint: front right, front left, back right, back left. */
  legs: [number, number, number, number];
  bob: number;
}
const HIP_Y = JOINT.hip[1] * S;

/** `sit` 0 to 1; `gait` = the running phase in radians; `trot` 0 (standing) to 1 (running). Writes into `out`. */
export function pose(sit: number, gait: number, trot: number, out: Pose): Pose {
  const k = sit * sit * (3 - 2 * sit);
  const swing = Math.sin(gait) * 0.72 * trot * (1 - k);
  out.hipY = HIP_Y - 0.94 * S * k;
  out.tilt = 0.6 * k;
  // A trot: the legs move in pairs across the body. Sitting: front legs stay upright, back legs lie on the floor.
  out.legs[0] = swing - out.tilt;
  out.legs[1] = -swing - out.tilt;
  out.legs[2] = -swing + 1.3 * k;
  out.legs[3] = swing + 1.3 * k;
  out.bob = Math.abs(Math.cos(gait)) * 0.045 * trot * (1 - k);
  return out;
}
/** Metres walked → running phase: long steps when it is fast. */
export const stride = (metres: number): number => (metres / 0.62) * Math.PI;
