/**
 * Joints of a character and the pose that moves them. A pose is a flat list of numbers (positions in metres, angles in
 * radians), so poses can be mixed and written every frame without making objects. The feet are placed, not swung: the
 * knees are worked out from where the hips and the feet are, so a dancer's shoes stay on the floor.
 */
import * as THREE from "three";

export const J = { root: 0, hips: 1, chest: 2, head: 3, armL: 4, foreL: 5, armR: 6, foreR: 7, legL: 8, shinL: 9, footL: 10, legR: 11, shinR: 12, footR: 13, eyes: 14, backA: 15, backB: 16 } as const;
export const JOINTS = 17;

/** Heights of the joints (m); the arms' distance from the middle depends on the shoulders. */
export const Y = { hips: 0.84, chest: 1.0, neck: 1.3, shoulder: 1.2, elbow: 0.965, wrist: 0.755, hand: 0.7, leg: 0.8, knee: 0.445, ankle: 0.09, eyes: 1.5 } as const;
export const LEG_X = 0.086;
export type Build = "woman" | "man";
export const SHOULDER_X: Record<Build, number> = { man: 0.212, woman: 0.182 };
const [THIGH, SHIN] = [Y.leg - Y.knee, Y.knee - Y.ankle];
/** The body turns over around this height when a dance needs it. */
const PIVOT = 0.85;

/** Places in the pose. Three numbers each unless noted. Arms: x = forward, y = twist, z = sideways, then the elbow. */
export const AT = { rootP: 0, rootR: 3, hipsP: 6, hipsR: 9, chest: 12, head: 15, armL: 18, elbowL: 21, armR: 22, elbowR: 25, footL: 26, footLR: 29, footR: 31, footRR: 34, back: 36 } as const;
/** footLR / footRR: tilt (+ = toes up) and turn. back: how far a cape swings out, and its lower half. */
export const POSE = 38;
export type Pose = Float32Array;
export const newPose = (): Pose => new Float32Array(POSE);

export function mixPose(out: Pose, a: Pose, b: Pose, t: number): void {
  for (let i = 0; i < POSE; i++) out[i] = a[i]! + (b[i]! - a[i]!) * t;
}

export interface Rig {
  bones: THREE.Bone[];
  skeleton: THREE.Skeleton;
  /** Where cape or wing joints hang from the chest. */
  back: { a: THREE.Vector3; b: THREE.Vector3; wings: boolean };
}

const REST_A = new THREE.Vector3(0, 1.235, 0.115);
const REST_B = new THREE.Vector3(0, 0.82, 0.15);
const WING_L = new THREE.Vector3(-0.05, 1.12, 0.15);
const WING_R = new THREE.Vector3(0.05, 1.12, 0.15);

/** `wings`: the two back joints are the roots of the wings instead of a cape's upper and lower half. */
export function makeRig(build: Build, wings = false): Rig {
  const sx = SHOULDER_X[build];
  const back = { a: wings ? WING_L : REST_A, b: wings ? WING_R : REST_B, wings };
  const rest: Record<number, readonly [number, readonly [number, number, number]]> = {
    [J.root]: [-1, [0, 0, 0]],
    [J.hips]: [J.root, [0, Y.hips, 0]],
    [J.chest]: [J.hips, [0, Y.chest, 0]],
    [J.head]: [J.chest, [0, Y.neck, 0]],
    [J.armL]: [J.chest, [-sx, Y.shoulder, 0]],
    [J.foreL]: [J.armL, [-sx, Y.elbow, 0]],
    [J.armR]: [J.chest, [sx, Y.shoulder, 0]],
    [J.foreR]: [J.armR, [sx, Y.elbow, 0]],
    [J.legL]: [J.hips, [-LEG_X, Y.leg, 0]],
    [J.shinL]: [J.legL, [-LEG_X, Y.knee, 0]],
    [J.footL]: [J.shinL, [-LEG_X, Y.ankle, 0]],
    [J.legR]: [J.hips, [LEG_X, Y.leg, 0]],
    [J.shinR]: [J.legR, [LEG_X, Y.knee, 0]],
    [J.footR]: [J.shinR, [LEG_X, Y.ankle, 0]],
    [J.eyes]: [J.head, [0, Y.eyes, 0]],
    [J.backA]: [J.chest, [back.a.x, back.a.y, back.a.z]],
    [J.backB]: [J.chest, [back.b.x, back.b.y, back.b.z]],
  };
  const bones = Array.from({ length: JOINTS }, () => new THREE.Bone());
  for (let i = 0; i < JOINTS; i++) {
    const [parent, p] = rest[i]!;
    const from = parent < 0 ? ([0, 0, 0] as const) : rest[parent]![1];
    bones[i]!.position.set(p[0] - from[0], p[1] - from[1], p[2] - from[2]);
    if (parent >= 0) bones[parent]!.add(bones[i]!);
  }
  bones[0]!.updateMatrixWorld(true);
  return { bones, skeleton: new THREE.Skeleton(bones), back };
}

const e = new THREE.Euler();
const q = new THREE.Quaternion();
const qa = new THREE.Quaternion();
const m4 = new THREE.Matrix4();
const [hip, ankle, n, f, knee, bx, by, bz] = Array.from({ length: 8 }, () => new THREE.Vector3()) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

function leg(rig: Rig, p: Pose, side: -1 | 1): void {
  const [jl, js, jf, at, rot] = side < 0 ? [J.legL, J.shinL, J.footL, AT.footL, AT.footLR] : [J.legR, J.shinR, J.footR, AT.footR, AT.footRR];
  const hips = rig.bones[J.hips]!;
  hip.set(side * LEG_X, Y.leg - Y.hips, 0).applyQuaternion(hips.quaternion).add(hips.position);
  ankle.set(side * LEG_X + p[at]!, Y.ankle + p[at + 1]!, p[at + 2]!);
  n.subVectors(ankle, hip);
  const d = clamp(n.length(), 0.14, THIGH + SHIN - 0.0005);
  n.normalize();
  const turn = p[rot + 1]!;
  // The knee points where the toes point, seen from the hip–ankle line.
  f.set(-Math.sin(turn), 0, -Math.cos(turn));
  f.addScaledVector(n, -f.dot(n));
  if (f.lengthSq() < 1e-6) f.set(0, 1, 0);
  f.normalize();
  const bend = Math.PI - Math.acos(clamp((THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN), -1, 1));
  const lead = Math.acos(clamp((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d), -1, 1));
  knee.copy(n).multiplyScalar(Math.cos(lead)).addScaledVector(f, Math.sin(lead));
  by.copy(knee).negate();
  bx.crossVectors(n, f).normalize();
  bz.crossVectors(bx, by);
  q.setFromRotationMatrix(m4.makeBasis(bx, by, bz)); // the thigh, seen from the body
  qa.copy(hips.quaternion).invert().multiply(q);
  rig.bones[jl]!.quaternion.copy(qa);
  rig.bones[js]!.quaternion.setFromEuler(e.set(-bend, 0, 0, "XYZ"));
  // The sole keeps its own direction, whatever the leg does.
  q.multiply(rig.bones[js]!.quaternion).invert();
  qa.setFromEuler(e.set(p[rot]!, turn, 0, "YXZ"));
  rig.bones[jf]!.quaternion.copy(q.multiply(qa));
}

function arm(rig: Rig, p: Pose, j: number, fore: number, at: number, elbow: number): void {
  rig.bones[j]!.quaternion.setFromEuler(e.set(p[at]!, p[at + 1]!, p[at + 2]!, "ZXY"));
  rig.bones[fore]!.quaternion.setFromEuler(e.set(p[elbow]!, 0, 0, "XYZ"));
}

/** Puts the joints where the pose says. `blink`: 0 = eyes open, 1 = closed. */
export function applyPose(rig: Rig, p: Pose, blink = 0): void {
  const b = rig.bones;
  const root = b[J.root]!;
  root.quaternion.setFromEuler(e.set(p[AT.rootR]!, p[AT.rootR + 1]!, p[AT.rootR + 2]!, "YXZ"));
  root.position.set(0, -PIVOT, 0).applyQuaternion(root.quaternion);
  root.position.x += p[AT.rootP]!;
  root.position.y += p[AT.rootP + 1]! + PIVOT;
  root.position.z += p[AT.rootP + 2]!;
  const hips = b[J.hips]!;
  hips.position.set(p[AT.hipsP]!, Y.hips + p[AT.hipsP + 1]!, p[AT.hipsP + 2]!);
  hips.quaternion.setFromEuler(e.set(p[AT.hipsR]!, p[AT.hipsR + 1]!, p[AT.hipsR + 2]!, "YXZ"));
  b[J.chest]!.quaternion.setFromEuler(e.set(p[AT.chest]!, p[AT.chest + 1]!, p[AT.chest + 2]!, "YXZ"));
  b[J.head]!.quaternion.setFromEuler(e.set(p[AT.head]!, p[AT.head + 1]!, p[AT.head + 2]!, "YXZ"));
  arm(rig, p, J.armL, J.foreL, AT.armL, AT.elbowL);
  arm(rig, p, J.armR, J.foreR, AT.armR, AT.elbowR);
  leg(rig, p, -1);
  leg(rig, p, 1);
  b[J.eyes]!.scale.y = 1 - blink * 0.92;
  const [A, B] = [b[J.backA]!, b[J.backB]!];
  const [swing, low] = [p[AT.back]!, p[AT.back + 1]!];
  if (rig.back.wings) {
    A.quaternion.setFromEuler(e.set(0, -swing, -swing * 0.5, "YXZ"));
    B.quaternion.setFromEuler(e.set(0, swing, swing * 0.5, "YXZ"));
  } else {
    // The lower half of a cape hangs on the upper half.
    A.quaternion.setFromEuler(e.set(-swing, 0, 0, "XYZ"));
    B.position.set(0, rig.back.b.y - rig.back.a.y, rig.back.b.z - rig.back.a.z).applyQuaternion(A.quaternion).add(A.position);
    B.quaternion.copy(A.quaternion).multiply(q.setFromEuler(e.set(-low, 0, 0, "XYZ")));
  }
}

/** Shoulder and elbow that put a hand `forward` metres in front of and `down` metres below the shoulder. */
export function reach(forward: number, down: number): { x: number; elbow: number } {
  const [a, c] = [Y.shoulder - Y.elbow, Y.elbow - Y.hand];
  const d = clamp(Math.hypot(forward, down), Math.abs(a - c) + 0.01, a + c - 0.001);
  const elbow = Math.PI - Math.acos(clamp((a * a + c * c - d * d) / (2 * a * c), -1, 1));
  return { x: Math.atan2(forward, down) - Math.acos(clamp((a * a + d * d - c * c) / (2 * a * d), -1, 1)), elbow };
}
