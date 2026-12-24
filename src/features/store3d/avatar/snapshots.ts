"use client";

/**
 * Small pictures of characters for the wardrobe and the dances: made from the real 3D shapes, one per frame, on a
 * separate small canvas that is given back when nobody asks for pictures any more. Finished pictures are kept.
 */
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { DanceId, Look } from "@/lib/club/wardrobe";
import { borrowShape, returnShape } from "./build";
import { dancePose, standPose } from "./dances";
import { avatarMaterial } from "./material";
import { applyPose, makeRig, newPose } from "./rig";

export type Frame = "full" | "head" | "back" | "dance";
export const SHOT = { w: 232, h: 290 };
const QUALITY = 0.72;
const KEEP = 90;
const IDLE_MS = 15_000;

/** The moment of each dance that shows best what it is (seconds). */
const MOMENT: Record<DanceId, [time: number, yaw: number]> = {
  dance: [0.95, 0.15], wave: [0.52, 0.1], spin: [1.95, 0.4], cheer: [0.4, 0.2], dab: [0.8, 0.1], laugh: [0.6, 0.3],
  robot: [0.45, 0.2], moonwalk: [0.55, 0.1], shuffle: [0.02, 0.5], breakdance: [6.1, 0.3], royal: [1.65, 0.45], champion: [2.35, 0.15],
};
const FRAMES: Record<Frame, { y: number; span: number; yaw: number }> = {
  full: { y: 0.93, span: 2.06, yaw: 0.4 },
  head: { y: 1.61, span: 0.86, yaw: 0.45 },
  back: { y: 0.95, span: 2.1, yaw: Math.PI - 0.55 },
  dance: { y: 1.0, span: 2.55, yaw: 0 },
};

interface Studio {
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  env: THREE.WebGLRenderTarget;
}
let studio: Studio | null = null;
let closing: ReturnType<typeof setTimeout> | undefined;
const done = new Map<string, HTMLCanvasElement>();
interface Order {
  key: string;
  look: Look;
  frame: Frame;
  into: Set<HTMLCanvasElement>;
}
const orders = new Map<string, Order>();
let running = false;

function open(): Studio | null {
  clearTimeout(closing);
  if (studio) return studio;
  try {
    const gl = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true, powerPreference: "low-power" });
    gl.setPixelRatio(1);
    gl.setSize(SHOT.w, SHOT.h, false);
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(gl);
    const env = pm.fromScene(new RoomEnvironment(), 0.04);
    pm.dispose();
    scene.environment = env.texture;
    scene.environmentIntensity = 0.5;
    const key = new THREE.DirectionalLight("#fff3df", 2.1);
    key.position.set(-2.4, 4, 4.5);
    const rim = new THREE.DirectionalLight("#cfe6ff", 1.1);
    rim.position.set(3, 3, -3.5);
    scene.add(key, rim, new THREE.HemisphereLight("#fff8ec", "#a8937a", 0.9));
    studio = { gl, scene, camera: new THREE.PerspectiveCamera(20, SHOT.w / SHOT.h, 0.1, 60), env };
  } catch {
    return null; // no graphics card to spare: the names are still there
  }
  return studio;
}
function close(): void {
  if (!studio) return;
  studio.env.dispose();
  studio.gl.dispose();
  studio.gl.forceContextLoss();
  studio = null;
}

const paint = (from: HTMLCanvasElement, into: HTMLCanvasElement) => {
  into.width = SHOT.w;
  into.height = SHOT.h;
  into.getContext("2d")?.drawImage(from, 0, 0);
  into.dataset.ready = "true";
};

function shoot(s: Studio, o: Order): HTMLCanvasElement {
  const { geometry, wings } = borrowShape(o.look, QUALITY);
  const rig = makeRig(o.look.avatar, wings);
  const mesh = new THREE.SkinnedMesh(geometry, avatarMaterial());
  mesh.frustumCulled = false;
  mesh.add(rig.bones[0]!);
  mesh.bind(rig.skeleton, new THREE.Matrix4());
  const pose = newPose();
  const f = FRAMES[o.frame];
  let yaw = f.yaw;
  if (o.frame === "dance") {
    const [t, turn] = MOMENT[o.look.dance as DanceId];
    dancePose(pose, o.look.dance as DanceId, t);
    yaw = turn;
  } else standPose(pose, 0.4);
  applyPose(rig, pose, 0);
  mesh.rotation.y = Math.PI + yaw;
  s.scene.add(mesh);
  s.camera.position.set(0, f.y + f.span * 0.12, f.span / 2 / Math.tan(THREE.MathUtils.degToRad(10)));
  s.camera.lookAt(0, f.y, 0);
  s.gl.render(s.scene, s.camera);
  mesh.removeFromParent();
  rig.skeleton.dispose();
  returnShape(o.look, QUALITY);
  const c = document.createElement("canvas");
  paint(s.gl.domElement, c);
  return c;
}

function work(): void {
  const next = orders.values().next().value;
  if (!next) {
    running = false;
    closing = setTimeout(close, IDLE_MS);
    return;
  }
  orders.delete(next.key);
  if (next.into.size) {
    const s = open();
    if (s) {
      const c = shoot(s, next);
      done.set(next.key, c);
      if (done.size > KEEP) done.delete(done.keys().next().value!);
      for (const t of next.into) paint(c, t);
    }
  }
  requestAnimationFrame(work);
}

/** Draws a picture of `look` into the canvas as soon as it is ready. Returns what takes the order back. */
export function snapshot(look: Look, frame: Frame, into: HTMLCanvasElement): () => void {
  const key = [frame, look.avatar, look.outfit, look.hat, look.back, look.skin, look.hair, look.cut, look.color, frame === "dance" ? look.dance : ""].join("|");
  const old = done.get(key);
  if (old) {
    paint(old, into);
    return () => {};
  }
  let o = orders.get(key);
  if (!o) orders.set(key, (o = { key, look, frame, into: new Set() }));
  o.into.add(into);
  if (!running) {
    running = true;
    requestAnimationFrame(work);
  }
  const order = o;
  return () => void order.into.delete(into);
}
