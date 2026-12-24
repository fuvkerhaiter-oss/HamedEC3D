/**
 * How the characters move: standing, walking with or without a trolley, and the dances of the wardrobe. Dances are written
 * as poses on beats; the space between two poses is filled in smoothly. Feet are given as places on the floor (rig.ts bends
 * the knees), so nobody slides around while dancing.
 *
 * Reading a pose: body parts are [lean forward, turn right, tilt right]; arms are [forward, out to the side, twist, elbow],
 * where twist +90° points a bent forearm up when the arm is out to the side; feet are [out, up, forward, toes up, toes out].
 */
import type { DanceId } from "@/lib/club/wardrobe";
import { AT, newPose, POSE, reach, type Pose } from "./rig";

type N3 = readonly [number, number, number];
type Arm = readonly [forward: number, out: number, twist: number, elbow: number];
type Foot = readonly [out: number, up: number, forward: number, tilt: number, turn: number];
type Whole = readonly [right: number, up: number, forward: number, lean: number, turn: number, tilt: number];

interface Move {
  /** The body as a whole: jumps, turns, lying down. */
  root?: Whole;
  hips?: Whole;
  chest?: N3;
  head?: N3;
  armL?: Arm;
  armR?: Arm;
  footL?: Foot;
  footR?: Foot;
}
interface Key extends Move {
  /** Beat it is reached on. */
  at: number;
  /** Part of the time since the last pose that the move takes; the rest is held (1 = flowing, 0.3 = a snap). */
  in?: number;
}

const { PI, sin, cos, abs, max, min } = Math;

const REST: Required<Move> = {
  root: [0, 0, 0, 0, 0, 0], hips: [0, -0.012, 0, 0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0],
  armL: [0.05, 0.14, 0, 0.28], armR: [0.05, 0.14, 0, 0.28], footL: [0.012, 0, 0, 0, 0.16], footR: [0.012, 0, 0, 0, 0.16],
};

function write(p: Pose, m: Required<Move>): void {
  const { root, hips, chest, head } = m;
  p[AT.rootP] = root[0]; p[AT.rootP + 1] = root[1]; p[AT.rootP + 2] = -root[2];
  p[AT.hipsP] = hips[0]; p[AT.hipsP + 1] = hips[1]; p[AT.hipsP + 2] = -hips[2];
  for (let i = 0; i < 3; i++) {
    p[AT.rootR + i] = -root[3 + i]!;
    p[AT.hipsR + i] = -hips[3 + i]!;
    p[AT.chest + i] = -chest[i]!;
    p[AT.head + i] = -head[i]!;
  }
  for (const [side, arm, foot, a, e, f, r] of [[-1, m.armL, m.footL, AT.armL, AT.elbowL, AT.footL, AT.footLR], [1, m.armR, m.footR, AT.armR, AT.elbowR, AT.footR, AT.footRR]] as const) {
    p[a] = arm[0]; p[a + 1] = -side * arm[2]; p[a + 2] = side * arm[1]; p[e] = arm[3];
    p[f] = side * foot[0]; p[f + 1] = foot[1]; p[f + 2] = -foot[2];
    p[r] = foot[3]; p[r + 1] = -side * foot[4];
  }
}

/** The same pose the other way around. */
const flip = <T extends Move>(m: T): T => {
  const w = (v?: Whole): Whole | undefined => v && [-v[0], v[1], v[2], v[3], -v[4], -v[5]];
  const n = (v?: N3): N3 | undefined => v && [v[0], -v[1], -v[2]];
  const out = { ...m, root: w(m.root), hips: w(m.hips), chest: n(m.chest), head: n(m.head), armL: m.armR, armR: m.armL, footL: m.footR, footR: m.footL };
  for (const k of Object.keys(out) as (keyof T)[]) if (out[k] === undefined) delete out[k];
  return out;
};
/** `keys`, then the same again mirrored, `beats` later. */
const bothWays = (beats: number, keys: Key[]): Key[] => [...keys, ...keys.map((k) => ({ ...flip(k), at: k.at + beats }))];

interface Dance {
  beats: number;
  /** Beats per minute. */
  tempo: number;
  /** How deep the knees give on every beat (m). */
  bounce?: number;
  keys: Key[];
  /** Extra movement on top (shaking, flowing cloth), after the poses. */
  also?: (p: Pose, beat: number) => void;
}
interface Ready extends Dance {
  poses: Pose[];
}

const HIP: Arm = [-0.42, 0.72, -1.1, 1.85]; // hand on the hip
const UP: Arm = [0.1, 2.72, 0.3, 0.18];
const FLAT: Foot = [0.06, 0, 0, 0, 0.25];
const TOE = (out: number, forward = 0, turn = 0.3): Foot => [out, 0.035, forward, -0.55, turn];

const DANCES: Record<DanceId, Dance> = {
  // Point to the ceiling, then across to the other hip.
  dance: {
    beats: 8, tempo: 118, bounce: 0.022,
    keys: bothWays(4, [0, 2].flatMap((b): Key[] => [
      { at: b, in: 0.75, hips: [0.055, -0.03, 0, 0, 0.12, 0.1], chest: [-0.1, 0.22, -0.16], head: [-0.22, 0.42, 0.05], armR: [0.1, 2.42, 0.2, 0.06], armL: HIP, footR: [0.07, 0, 0, 0, 0.4], footL: TOE(0.07) },
      { at: b + 1, in: 0.75, hips: [-0.05, -0.055, 0, 0.05, -0.18, -0.1], chest: [0.14, -0.34, 0.12], head: [0.16, -0.3, 0], armR: [0.62, -0.42, 0, 0.3], armL: HIP, footR: TOE(0.09), footL: [0.07, 0, 0, 0, 0.3] },
    ])),
  },

  wave: {
    beats: 4, tempo: 112, bounce: 0.014,
    keys: [
      { at: 0, hips: [-0.03, -0.02, 0, 0, 0, -0.05], chest: [-0.05, 0.05, -0.1], head: [-0.08, 0.1, -0.12], armR: [0.25, 2.25, 0.5, 0.5], armL: HIP, footL: FLAT, footR: FLAT },
      { at: 1, armR: [0.25, 2.9, 0.5, 0.35], hips: [0.02, -0.02, 0, 0, 0, 0.04], chest: [-0.05, 0.02, 0.04], head: [-0.08, 0.05, 0.1] },
      { at: 2, armR: [0.25, 2.25, 0.5, 0.5], hips: [-0.03, -0.02, 0, 0, 0, -0.05], chest: [-0.05, 0.05, -0.1], head: [-0.08, 0.1, -0.12] },
      { at: 3, armR: [0.25, 2.9, 0.5, 0.35], hips: [0.02, -0.02, 0, 0, 0, 0.04], chest: [-0.05, 0.02, 0.04], head: [-0.08, 0.05, 0.1] },
    ],
  },

  // Wind up, two quick turns on the toes, land with open arms.
  spin: {
    beats: 6, tempo: 126,
    keys: [
      { at: 0, armL: [0.2, 1.35, 0, 0.12], armR: [0.2, 1.35, 0, 0.12], hips: [0, -0.02, 0, 0, 0, 0], footL: FLAT, footR: FLAT, head: [-0.08, 0, 0], root: [0, 0, 0, 0, 0, 0] },
      { at: 1, root: [0, 0, 0, 0, 0, 0], hips: [0, -0.1, 0, 0.12, 0.5, 0], chest: [0.1, 0.4, 0], head: [0, -0.4, 0], armR: [0.3, 1.5, 0, 0.3], armL: [1.2, -0.3, -1.2, 1.1] },
      { at: 1.5, in: 1, root: [0, 0.02, 0, 0, -1.2, 0], hips: [0, 0, 0, 0, 0, 0], chest: [0, -0.1, 0], head: [0, 0, 0], armR: [1.25, 0, -1.35, 1.75], armL: [1.25, 0, -1.35, 1.75], footL: [-0.03, 0.055, 0, -0.75, 0], footR: [0.0, 0.3, 0.14, -0.5, 0.2] },
      { at: 3.3, root: [0, 0.02, 0, 0, -PI * 4 + 0.7, 0] },
      { at: 4, in: 0.9, root: [0, 0, 0, 0, -PI * 4, 0], hips: [0, -0.075, 0, 0.05, 0, 0], chest: [-0.12, 0, 0], head: [-0.12, 0, 0], armL: [0.2, 1.75, 0.2, 0.1], armR: [0.2, 1.75, 0.2, 0.1], footL: [0.09, 0, 0, 0, 0.35], footR: [0.09, 0, 0, 0, 0.35] },
      { at: 5.4, root: [0, 0, 0, 0, -PI * 4, 0], hips: [0, -0.03, 0, 0, 0, 0] },
    ],
  },

  cheer: {
    beats: 2, tempo: 116,
    keys: [
      { at: 0, hips: [0, -0.13, 0, 0.16, 0, 0], chest: [0.14, 0, 0], head: [-0.12, 0, 0], armL: [-0.35, 0.3, 0, 1.5], armR: [-0.35, 0.3, 0, 1.5], footL: FLAT, footR: FLAT, root: [0, 0, 0, 0, 0, 0] },
      { at: 0.75, in: 0.9, root: [0, 0.27, 0, 0, 0, 0], hips: [0, 0, 0, 0, 0, 0], chest: [-0.16, 0, 0], head: [-0.24, 0, 0], armL: UP, armR: UP, footL: [0.1, 0.12, -0.1, -0.7, 0.2], footR: [0.1, 0.12, -0.1, -0.7, 0.2] },
      { at: 1.4, root: [0, 0, 0, 0, 0, 0], hips: [0, -0.04, 0, 0, 0, 0], armL: [0.1, 2.5, 0.4, 0.5], armR: [0.1, 2.5, 0.4, 0.5], footL: FLAT, footR: FLAT },
    ],
  },

  dab: {
    beats: 8, tempo: 116, bounce: 0.012,
    keys: bothWays(4, [
      { at: 0, hips: [0, -0.02, 0, 0, 0, 0], armL: [0.5, 0.35, 0, 1.4], armR: [0.5, 0.35, 0, 1.4], footL: FLAT, footR: FLAT, chest: [0, 0, 0], head: [0, 0, 0] },
      { at: 1, in: 0.32, hips: [0.05, -0.085, 0, 0.1, 0.15, 0.06], chest: [0.3, 0.24, 0.24], head: [0.62, 0.42, 0.16], armR: [1.62, 0.42, -1.25, 2.12], armL: [0.12, 2.0, 0.1, 0.02], footL: [0.11, 0, 0, 0, 0.3], footR: [0.07, 0, 0, 0, 0.3] },
      { at: 2.7, hips: [0.05, -0.09, 0, 0.1, 0.15, 0.06], chest: [0.33, 0.26, 0.26] },
    ]),
  },

  laugh: {
    beats: 8, tempo: 104,
    keys: [
      { at: 0, hips: [0, -0.02, 0, 0, 0, 0], chest: [-0.24, 0, 0], head: [-0.42, 0, 0], armL: [0.55, 0.12, -0.9, 1.5], armR: [0.55, 0.12, -0.9, 1.5], footL: FLAT, footR: FLAT },
      { at: 2.4, chest: [-0.28, 0.08, 0.05], head: [-0.46, 0.12, 0.08] },
      { at: 3.4, in: 0.8, hips: [0, -0.09, -0.07, 0.42, 0, 0], chest: [0.42, 0, 0], head: [0.1, 0, 0], armL: [0.75, 0.05, -0.8, 1.3], armR: [1.0, 0.2, 0, 0.9] },
      { at: 4.2, in: 0.5, armR: [0.62, 0.1, 0, 0.3] },
      { at: 4.8, armR: [1.05, 0.2, 0, 0.95] },
      { at: 5.4, in: 0.5, armR: [0.62, 0.1, 0, 0.3] },
      { at: 6.4, hips: [0, -0.07, -0.05, 0.34, 0, 0], chest: [0.32, 0, 0.08], head: [0, 0.2, 0.1], armR: [0.7, 0.1, -0.8, 1.4] },
    ],
    also: (p, b) => {
      const shake = sin(b * PI * 5) * 0.03;
      p[AT.chest]! += shake;
      p[AT.head]! -= shake * 1.4;
      p[AT.hipsP + 1]! -= abs(sin(b * PI * 2.5)) * 0.008;
    },
  },

  // Every move stops dead.
  robot: {
    beats: 8, tempo: 104,
    keys: [
      { at: 0, in: 0.22, hips: [0, -0.02, 0, 0, 0, 0], chest: [0, 0, 0], head: [0, 0, 0], armR: [0, 1.45, 1.57, 1.57], armL: [0, 1.45, -1.57, 1.57], footL: FLAT, footR: FLAT },
      { at: 1, in: 0.2, head: [0, 0.75, 0] },
      { at: 1.5, in: 0.3, armR: [0, 1.45, -1.57, 1.57], armL: [0, 1.45, 1.57, 1.57] },
      { at: 2, in: 0.2, head: [0, -0.75, 0], chest: [0, -0.4, 0] },
      { at: 3, in: 0.24, head: [0, 0, 0], chest: [0.32, 0, 0], hips: [0, -0.06, 0, 0.2, 0, 0], armR: [1.57, 0.12, 0, 0.02], armL: [0, 0.12, 0, 1.57] },
      { at: 3.5, in: 0.4, armR: [0, 0.12, 0, 1.57], armL: [1.57, 0.12, 0, 0.02] },
      { at: 4, in: 0.24, chest: [0, 0.5, 0], hips: [0, -0.02, 0, 0, 0.35, 0], armR: [1.57, 0.12, 0, 1.57], armL: [0, 0.12, 0, 1.57], head: [0, -0.4, 0] },
      { at: 5, in: 0.2, chest: [0, -0.5, 0], hips: [0, -0.02, 0, 0, -0.35, 0], armL: [1.57, 0.12, 0, 1.57], armR: [0, 0.12, 0, 1.57], head: [0, 0.4, 0] },
      { at: 6, in: 0.24, chest: [0, 0, 0.3], hips: [0.05, -0.05, 0, 0, 0, 0.06], head: [0, 0, -0.5], armR: [0, 1.45, -1.57, 1.57], armL: [0, 1.45, 1.57, 1.57] },
      { at: 7, in: 0.2, chest: [0, 0, -0.3], hips: [-0.05, -0.05, 0, 0, 0, -0.06], head: [0, 0, 0.5], armR: [0, 1.45, 1.57, 1.57], armL: [0, 1.45, -1.57, 1.57] },
    ],
  },

  // Seen from the side: one foot flat and gliding back, the other on its toes; then a turn and a tip of the hat.
  moonwalk: {
    beats: 12, tempo: 112,
    keys: [
      ...[0, 2, 4, 6].flatMap((b): Key[] => [
        { at: b, in: 1, root: [0, 0, 0, 0, 1.15, 0], hips: [0, -0.035, 0, 0.1, 0, 0], chest: [0.12, 0.12, 0], head: [0.05, -0.55, 0], armL: [0.45, 0.16, 0, 0.75], armR: [-0.4, 0.16, 0, 0.5], footL: [0, 0, 0.17, 0, 0], footR: [0, 0.07, -0.15, -0.95, 0] },
        { at: b + 1, in: 1, chest: [0.12, -0.12, 0], armL: [-0.4, 0.16, 0, 0.5], armR: [0.45, 0.16, 0, 0.75], footL: [0, 0, -0.17, 0, 0], footR: [0, 0.07, 0.12, -0.95, 0] },
        { at: b + 1.02, in: 1, footL: [0, 0.07, -0.15, -0.95, 0], footR: [0, 0, 0.17, 0, 0] },
        { at: b + 1.98, in: 1, chest: [0.12, 0.12, 0], armL: [0.45, 0.16, 0, 0.75], armR: [-0.4, 0.16, 0, 0.5], footL: [0, 0.07, 0.12, -0.95, 0], footR: [0, 0, -0.17, 0, 0] },
      ]),
      { at: 8.6, root: [0, 0, 0, 0, 1.4, 0], hips: [0, -0.06, 0, 0, 0.3, 0], chest: [0, 0.3, 0], head: [0, 0, 0], armL: [0.9, 0, -1.2, 1.4], armR: [0.3, 1.1, 0, 0.3], footL: [0.02, 0, 0, 0, 0], footR: [0.02, 0, 0, 0, 0] },
      { at: 9.6, root: [0, 0.01, 0, 0, -PI * 2, 0], hips: [0, 0, 0, 0, 0, 0], chest: [0, 0, 0], armL: [1.2, 0, -1.2, 1.7], armR: [1.2, 0, -1.2, 1.7], footL: [-0.02, 0.05, 0, -0.75, 0], footR: [0, 0.05, 0.03, -0.75, 0] },
      { at: 10.1, in: 0.6, root: [0, 0, 0, 0, -PI * 2 - 0.25, 0], hips: [0.02, 0.0, 0.02, -0.08, 0, 0], chest: [-0.08, 0.1, -0.1], head: [0.32, 0.25, 0.1], armR: [1.75, 0.55, -0.5, 1.92], armL: [-0.15, 0.42, 0, 0.12], footL: [0.0, 0.085, 0.04, -1.0, 0], footR: [0.02, 0.085, -0.02, -1.0, 0.1] },
      { at: 11.4, root: [0, 0, 0, 0, -PI * 2 - 0.25, 0], head: [0.36, 0.25, 0.1] },
    ],
  },

  // Running on the spot, then heels and toes to the side.
  shuffle: {
    beats: 8, tempo: 128, bounce: 0.012,
    keys: [
      ...bothWays(1, [
        { at: 0, in: 0.9, hips: [0, -0.02, 0, 0.12, 0, 0], chest: [0.06, 0.2, 0], head: [-0.06, 0, 0], armL: [1.0, 0.2, 0, 1.6], armR: [-0.65, 0.2, 0, 1.4], footR: [0, 0.27, 0.13, -0.35, 0.05], footL: [0, 0, -0.06, 0, 0.05] },
        { at: 0.5, in: 0.9, hips: [0, -0.075, 0, 0.12, 0, 0], chest: [0.06, 0, 0], armL: [0.1, 0.25, 0, 1.4], armR: [0.1, 0.25, 0, 1.4], footR: [0, 0, 0.18, 0.05, 0.05], footL: [0, 0.045, -0.2, -0.6, 0.05] },
      ]),
      ...bothWays(1, [
        { at: 0, in: 0.9, hips: [0, -0.02, 0, 0.12, 0, 0], chest: [0.06, 0.2, 0], armL: [1.0, 0.2, 0, 1.6], armR: [-0.65, 0.2, 0, 1.4], footR: [0, 0.27, 0.13, -0.35, 0.05], footL: [0, 0, -0.06, 0, 0.05] },
        { at: 0.5, in: 0.9, hips: [0, -0.075, 0, 0.12, 0, 0], chest: [0.06, 0, 0], armL: [0.1, 0.25, 0, 1.4], armR: [0.1, 0.25, 0, 1.4], footR: [0, 0, 0.18, 0.05, 0.05], footL: [0, 0.045, -0.2, -0.6, 0.05] },
      ]).map((k) => ({ ...k, at: k.at + 2 })),
      ...bothWays(2, [0, 1, 2, 3].map((i): Key => {
        const x = [0.05, 0.1, 0.15, 0.1][i]!;
        const open = i % 2 === 0;
        return {
          at: 4 + i * 0.5, in: 0.85, root: [x, 0, 0, 0, 0, 0], hips: [0, open ? -0.05 : -0.02, 0, 0.05, 0, 0.05], chest: [0, open ? 0.15 : -0.15, 0.06], head: [-0.05, 0.2, 0],
          armL: open ? [0.4, 1.2, 0.2, 0.7] : [0.7, 0.4, -0.8, 1.5], armR: open ? [0.4, 1.2, 0.2, 0.7] : [0.7, 0.4, -0.8, 1.5],
          footL: open ? [0.05, 0, 0, 0.0, 0.75] : [0.05, 0.02, 0, -0.35, -0.45], footR: open ? [0.03, 0.17, 0.05, -0.2, -0.3] : [0.1, 0.0, 0.05, 0.25, 0.55],
        };
      })),
    ],
  },

  // Steps, down to the floor, spinning on the back with open legs, up onto the hands, hold, and over.
  breakdance: {
    beats: 16, tempo: 116,
    keys: [
      ...bothWays(1, [
        { at: 0, in: 0.8, root: [0, 0, 0, 0, 0, 0], hips: [0.02, -0.07, 0, 0.12, 0.15, 0], chest: [0.1, 0.25, 0.05], head: [0, -0.1, 0], armL: [0.7, 0.75, 0, 1.2], armR: [0.2, 1.0, 0, 0.9], footR: [-0.02, 0, 0.17, 0, 0.2], footL: [0.05, 0, -0.08, 0, 0.3] },
        { at: 0.5, in: 0.9, hips: [0, -0.02, 0, 0, 0, 0], chest: [0, 0, 0], armL: [0.6, 1.2, 0, 0.6], armR: [0.6, 1.2, 0, 0.6], footR: [0.05, 0, 0, 0, 0.3], footL: [0.05, 0.04, 0, -0.4, 0.3] },
      ]),
      { at: 2, in: 0.9, hips: [0, -0.06, 0, 0.1, 0, 0], chest: [0.1, 0, 0], armL: [0.7, 0.75, 0, 1.2], armR: [0.2, 1.0, 0, 0.9], footR: [0, 0, 0.17, 0, 0.2], footL: [0.05, 0, -0.08, 0, 0.3] },
      { at: 3, root: [0, -0.02, 0, 0, 0.4, 0], hips: [0, -0.43, -0.16, 0.25, 0, 0], chest: [0.35, 0, 0], head: [-0.2, 0, 0], armL: [0.2, 0.7, 0, 0.3], armR: [-0.7, 0.45, 0, 0.1], footL: [0.05, 0, 0.12, 0, 0.3], footR: [0.05, 0, 0.2, 0, 0.3] },
      { at: 4, root: [0, -0.665, 0.1, -PI / 2, 0.9, 0], hips: [0, 0, 0, 0.35, 0, 0], chest: [0.4, 0, 0], head: [0.3, 0, 0], armL: [0.5, 1.2, 0, 1.0], armR: [0.5, 1.2, 0, 1.0], footL: [0.04, 0.42, 0.4, 0, 0.2], footR: [0.04, 0.42, 0.4, 0, 0.2] },
      { at: 5, in: 1, root: [0, -0.665, 0.1, -PI / 2, 3.4, 0], armL: [0.9, 0.9, 0, 1.6], armR: [0.9, 0.9, 0, 1.6], footL: [0.42, 0.32, 0.3, -0.5, 0.2], footR: [0.42, 0.32, 0.3, -0.5, 0.2] },
      { at: 7.5, in: 1, root: [0, -0.665, 0.1, -PI / 2, 0.9 + PI * 4, 0] },
      { at: 8.6, in: 1, root: [0, -0.665, 0.05, -PI / 2, PI * 6 - 0.35, 0], armL: [0.6, 1.2, 0, 1.3], armR: [0.6, 1.2, 0, 1.3], footL: [0.0, 0.45, 0.42, -0.3, 0.1], footR: [0.0, 0.45, 0.42, -0.3, 0.1] },
      { at: 9.6, in: 1, root: [0, 0.045, 0, -PI + 0.1, PI * 6 - 0.35, 0], hips: [0, 0, 0, 0.1, 0, 0], chest: [0.05, 0, 0], head: [-0.5, 0, 0], armL: [0.3, 2.86, 0, 0.12], armR: [0.3, 2.86, 0, 0.12], footL: [0.02, 0.3, 0.2, -0.6, 0.2], footR: [0.25, 0.06, -0.1, -0.7, 0.2] },
      { at: 10.2, in: 0.5, root: [0, 0.045, 0, -PI + 0.02, PI * 6 - 0.35, 0.05], footL: [0.03, 0.36, 0.26, -0.7, 0.2], footR: [0.34, 0.08, -0.06, -0.8, 0.2] },
      { at: 12, root: [0, 0.045, 0, -PI - 0.02, PI * 6 - 0.35, 0.05] },
      { at: 13, in: 1, root: [0, 0.05, 0.1, -PI * 1.62, PI * 6, 0], hips: [0, 0, 0, -0.2, 0, 0], chest: [-0.35, 0, 0], head: [-0.3, 0, 0], armL: [0.5, 2.6, 0, 0.3], armR: [0.5, 2.6, 0, 0.3], footL: [0.06, 0.05, -0.05, -0.3, 0.2], footR: [0.06, 0.22, 0.2, -0.3, 0.2] },
      { at: 13.8, in: 1, root: [0, 0, 0, -PI * 2, PI * 6, 0], hips: [0, -0.16, 0, 0.2, 0, 0], chest: [0.2, 0, 0], head: [0, 0, 0], armL: [0.4, 0.9, 0, 0.7], armR: [0.4, 0.9, 0, 0.7], footL: FLAT, footR: FLAT },
      { at: 14.4, in: 0.7, hips: [0, -0.03, 0, 0, 0, 0], chest: [-0.05, 0.1, 0], head: [-0.1, 0, 0], armL: [1.05, 0.12, -1.35, 1.95], armR: [1.05, 0.12, -1.35, 1.95], footL: [0.1, 0, 0, 0, 0.4], footR: [0.1, 0, 0, 0, 0.4] },
      { at: 15.4, root: [0, 0, 0, -PI * 2, PI * 6, 0], head: [-0.14, 0.12, 0] },
    ],
  },

  // A deep bow, a slow wave to both sides, one turn.
  royal: {
    beats: 16, tempo: 100,
    keys: [
      { at: 0, hips: [0, -0.01, 0, 0, 0, 0], chest: [-0.06, 0, 0], head: [-0.1, 0, 0], armL: [-0.3, 0.2, -0.5, 1.1], armR: [0.1, 0.2, 0, 0.3], footL: [0, 0, 0, 0, 0.3], footR: [0, 0, 0, 0, 0.3] },
      { at: 1, armR: [0.35, 1.7, 0.3, 0.25], head: [-0.1, 0.35, 0], chest: [-0.08, 0.12, 0] },
      { at: 2.6, hips: [0, -0.115, -0.08, 0.5, 0, 0], chest: [0.42, 0, 0], head: [0.42, 0, 0], armR: [0.75, 0.05, -1.1, 1.55], armL: [-0.55, 0.35, -0.7, 1.1], footL: [0.02, 0.03, -0.24, -0.45, 0.45], footR: [0, 0, 0.1, 0, 0.15] },
      { at: 4.2, hips: [0, -0.125, -0.085, 0.52, 0, 0], chest: [0.45, 0, 0], head: [0.45, 0, 0] },
      { at: 5.4, hips: [0, -0.01, 0, 0, 0, 0], chest: [-0.08, 0, 0], head: [-0.14, 0, 0], armR: [0.5, 0.55, 0.3, 2.0], armL: HIP, footL: [0.02, 0, 0, 0, 0.3], footR: [0.02, 0, 0, 0, 0.3] },
      ...[6, 7, 8].map((b, i): Key => ({ at: b, armR: [0.75, 0.85, i % 2 ? -0.05 : 0.55, 2.05], chest: [-0.06, 0.3, -0.03], head: [-0.1, 0.35, i % 2 ? 0.08 : -0.04], hips: [0.025, -0.015, 0, 0, 0.2, 0.04] })),
      { at: 9, armR: HIP, armL: [0.75, 0.85, 0.55, 2.05], chest: [-0.06, -0.3, 0.03], head: [-0.1, -0.35, 0.04], hips: [-0.025, -0.015, 0, 0, -0.2, -0.04] },
      ...[10, 11].map((b, i): Key => ({ at: b, armL: [0.75, 0.85, i % 2 ? 0.55 : -0.05, 2.05], head: [-0.1, -0.35, i % 2 ? 0.04 : -0.08] })),
      { at: 12, root: [0, 0, 0, 0, 0, 0], hips: [0, -0.02, 0, 0, 0.2, 0], chest: [0, 0.2, 0], head: [-0.1, 0.1, 0], armL: [0.3, 1.3, 0, 0.3], armR: [0.3, 1.3, 0, 0.3], footL: [0, 0.02, 0, -0.3, 0], footR: [0, 0.02, 0, -0.3, 0] },
      { at: 14, root: [0, 0, 0, 0, PI * 2, 0], hips: [0, 0, 0, 0, 0, 0], chest: [0, 0, 0] },
      { at: 14.8, root: [0, 0, 0, 0, PI * 2, 0], chest: [-0.1, 0.1, 0], head: [-0.2, 0.15, 0], armR: HIP, armL: [0.1, 0.35, 0, 0.3], footL: [0.03, 0, 0, 0, 0.35], footR: [0, 0, 0.09, 0, 0.35] },
      { at: 15.4, root: [0, 0, 0, 0, PI * 2, 0], head: [-0.22, 0.15, 0] },
    ],
  },

  // Pump the fists, jump, lift the cup, show it to both sides.
  champion: {
    beats: 16, tempo: 124, bounce: 0.012,
    keys: [
      ...[0, 1, 2, 3].map((i): Key => ({ at: i, in: 0.6, root: [0, 0, 0, 0, 0, 0], hips: [i % 2 ? -0.04 : 0.04, -0.05, 0, 0.05, 0, i % 2 ? -0.05 : 0.05], chest: [0, i % 2 ? -0.25 : 0.25, 0], head: [-0.12, 0, 0], armR: i % 2 ? [0.7, 0.4, 0, 2.0] : [0.2, 2.75, 0.2, 0.15], armL: i % 2 ? [0.2, 2.75, 0.2, 0.15] : [0.7, 0.4, 0, 2.0], footL: [0.09, 0, 0, 0, 0.3], footR: [0.09, 0, 0, 0, 0.3] })),
      { at: 4, hips: [0, -0.17, 0, 0.2, 0, 0], chest: [0.2, 0, 0], head: [-0.15, 0, 0], armL: [-0.5, 0.35, 0, 0.6], armR: [-0.5, 0.35, 0, 0.6] },
      { at: 4.8, in: 0.9, root: [0, 0.34, 0, 0, 0, 0], hips: [0, 0, 0, -0.1, 0, 0], chest: [-0.2, 0, 0], head: [-0.25, 0, 0], armL: [0.05, 2.55, 0, 0.02], armR: [0.05, 2.55, 0, 0.02], footL: [0.2, 0.16, 0.02, -0.7, 0.3], footR: [0.2, 0.16, 0.02, -0.7, 0.3] },
      { at: 5.6, in: 1, root: [0, 0, 0, 0, 0, 0], hips: [0, -0.15, 0, 0.12, 0, 0], chest: [0.1, 0, 0], head: [-0.1, 0, 0], armL: [0.3, 1.6, 0, 0.5], armR: [0.3, 1.6, 0, 0.5], footL: [0.1, 0, 0, 0, 0.35], footR: [0.1, 0, 0, 0, 0.35] },
      // Down for the cup and up with it
      { at: 7, hips: [0, -0.27, -0.12, 0.6, 0, 0], chest: [0.4, 0, 0], head: [-0.3, 0, 0], armL: [0.75, 0.02, 0, 0.25], armR: [0.75, 0.02, 0, 0.25] },
      { at: 8.4, hips: [0, -0.02, 0.02, -0.08, 0, 0], chest: [-0.16, 0, 0], head: [-0.42, 0, 0], armL: [2.75, 0.02, -0.2, 0.42], armR: [2.75, 0.02, -0.2, 0.42] },
      { at: 9.4, root: [0, 0, 0, 0, 0.7, 0], hips: [0.04, -0.03, 0, 0, 0, 0.05], armL: [2.75, 0.02, -0.2, 0.3], armR: [2.75, 0.02, -0.2, 0.3] },
      { at: 11, root: [0, 0, 0, 0, -0.7, 0], hips: [-0.04, -0.03, 0, 0, 0, -0.05] },
      { at: 12.2, root: [0, 0, 0, 0, 0, 0], hips: [0, -0.02, 0, 0, 0, 0], armL: [2.75, 0.02, -0.2, 0.42], armR: [2.75, 0.02, -0.2, 0.42] },
      { at: 13.2, in: 0.6, hips: [0, -0.05, 0, 0.05, 0.1, 0], chest: [0.06, 0.2, 0], head: [0, 0, 0], armR: [1.45, 0.15, 0, 0.04], armL: HIP, footR: [0.05, 0, 0.12, 0, 0.1] },
      { at: 14.4, in: 0.6, hips: [0, -0.02, 0, -0.03, 0, 0], chest: [-0.1, 0, 0], head: [-0.2, 0, 0], armL: [0.75, 0.25, -1.3, 2.0], armR: [0.75, 0.25, -1.3, 2.0], footR: [0.09, 0, 0, 0, 0.3] },
      { at: 15.4, head: [-0.24, 0, 0] },
    ],
  },
};

const ready = new Map<string, Ready>();
/** Fills in what a pose leaves out (it stays as it was) and turns it into numbers, once. */
function prepare(id: DanceId): Ready {
  let d = ready.get(id);
  if (d) return d;
  const def = DANCES[id];
  const keys = [...def.keys].sort((a, b) => a.at - b.at);
  let now = { ...REST };
  const poses = keys.map((k) => {
    now = { ...now, ...k } as Required<Move>;
    const p = newPose();
    write(p, now);
    return p;
  });
  ready.set(id, (d = { ...def, keys, poses }));
  return d;
}
/** Seconds one round of a dance takes. */
export const danceLength = (id: DanceId): number => (DANCES[id].beats * 60) / DANCES[id].tempo;

const ease = (t: number) => t * t * (3 - 2 * t);

/** A dance `time` seconds after it started. */
export function dancePose(out: Pose, id: DanceId, time: number): void {
  const d = prepare(id);
  const beat = ((((time * d.tempo) / 60) % d.beats) + d.beats) % d.beats;
  const { keys, poses } = d;
  let i = keys.length - 1;
  while (i > 0 && keys[i]!.at > beat) i--;
  const from = keys[i]!;
  const last = i === keys.length - 1;
  const to = keys[last ? 0 : i + 1]!;
  const gap = (last ? d.beats + to.at : to.at) - from.at;
  const t = ease(min(1, (beat - from.at) / max(1e-3, gap * (to.in ?? 1))));
  const [a, b] = [poses[i]!, poses[last ? 0 : i + 1]!];
  for (let k = 0; k < POSE; k++) out[k] = a[k]! + (b[k]! - a[k]!) * t;
  if (last) {
    // Whole turns at the end of a round are the same as none.
    for (let k = AT.rootR; k < AT.rootR + 3; k++) {
      const whole = Math.round((a[k]! - b[k]!) / (PI * 2)) * PI * 2;
      out[k] = a[k]! + (b[k]! + whole - a[k]!) * t;
    }
  }
  if (d.bounce) {
    const dip = d.bounce * (0.5 - 0.5 * cos(beat * PI * 2));
    out[AT.hipsP + 1]! -= dip;
    out[AT.head]! -= dip * 1.6;
  }
  d.also?.(out, beat);
  out[AT.back] = 0.12 + 0.1 * abs(sin(beat * PI));
  out[AT.back + 1] = 0.05 + 0.12 * sin(beat * PI + 1);
}

/** Standing still, alive: breathing, weight from one leg to the other. `wait` shifts it, so nobody breathes in step. */
export function standPose(out: Pose, time: number, wait = 0): void {
  const t = time + wait;
  const [breath, sway] = [sin(t * 1.7), sin(t * 0.55)];
  write(out, REST);
  out[AT.hipsP] = sway * 0.016;
  out[AT.hipsP + 1]! += breath * 0.0025;
  out[AT.hipsR + 2] = -sway * 0.03;
  out[AT.chest] = 0.02 - breath * 0.012;
  out[AT.chest + 2] = sway * 0.045;
  out[AT.head + 1] = sin(t * 0.37) * 0.22;
  out[AT.head] = 0.03 + sin(t * 0.81) * 0.04;
  out[AT.armL + 2]! -= breath * 0.012;
  out[AT.armR + 2]! += breath * 0.012;
  out[AT.back] = 0.06 + breath * 0.012;
  out[AT.back + 1] = 0.03 + sway * 0.02;
}

const HOLD = reach(0.455, 0.235);
/** Walking. `phase`: steps taken × π, `much`: 0 standing … 1 full stride, `push`: both hands on the trolley. */
export function walkPose(out: Pose, phase: number, much: number, push: boolean, time: number): void {
  standPose(out, time);
  const stride = 0.2 * much;
  for (const [side, f, r] of [[0, AT.footL, AT.footLR], [PI, AT.footR, AT.footRR]] as const) {
    const a = phase + side;
    // Forward through the air, back along the floor.
    out[f + 2]! -= stride * cos(a);
    out[f + 1]! += 0.075 * much * max(0, sin(a));
    out[r] = much * (sin(a) > 0 ? 0.3 * -cos(a + 0.4) : 0.25 * max(0, cos(a)) - 0.5 * max(0, -cos(a) - 0.4));
  }
  out[AT.hipsP + 1]! -= much * (0.022 + 0.016 * cos(phase * 2));
  out[AT.hipsR + 1] = 0.12 * much * cos(phase);
  out[AT.chest + 1] = -0.16 * much * cos(phase);
  out[AT.chest]! -= 0.05 * much;
  out[AT.back]! += 0.32 * much;
  out[AT.back + 1]! += 0.16 * much + 0.05 * much * sin(phase * 2);
  if (push) {
    out[AT.chest]! -= 0.08;
    out[AT.chest + 1] = -out[AT.hipsR + 1]!;
    for (const [a, e, s] of [[AT.armL, AT.elbowL, -1], [AT.armR, AT.elbowR, 1]] as const) {
      out[a] = HOLD.x + 0.08;
      out[a + 1] = 0;
      out[a + 2] = s * 0.02;
      out[e] = HOLD.elbow;
    }
  } else {
    out[AT.armL]! -= 0.5 * much * cos(phase);
    out[AT.armR]! += 0.5 * much * cos(phase);
    out[AT.elbowL]! += 0.25 * much;
    out[AT.elbowR]! += 0.25 * much;
  }
}

/** One hand on the hip, chin up: how the figures in the shop window stand. */
const PROUD: Pose = newPose();
write(PROUD, { ...REST, hips: [0.03, -0.012, 0, 0, 0.12, 0.05], chest: [-0.05, 0.12, -0.05], head: [-0.06, 0.05, 0.04], armR: HIP, armL: [0.1, 0.22, 0, 0.25], footL: [0.06, 0, 0.06, 0, 0.35], footR: [0.0, 0, -0.01, 0, 0.3] });
export function proudPose(out: Pose): void {
  out.set(PROUD);
  out[AT.back] = 0.08;
}

export const isDance = (id: string): id is DanceId => id in DANCES;
export const DANCE_IDS = Object.keys(DANCES) as DanceId[];
/** Beats per minute. */
export const DANCE_TEMPO = Object.fromEntries(DANCE_IDS.map((id) => [id, DANCES[id].tempo])) as Record<DanceId, number>;
