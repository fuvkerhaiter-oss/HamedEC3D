"use client";

/** What comes with the Champion dance: gold confetti and the cup that is lifted. Undrawn (and idle) at any other time. */
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import type { DanceId } from "@/lib/club/wardrobe";
import { DANCE_TEMPO } from "./dances";
import { J, Y, type Rig } from "./rig";

type Party = RefObject<{ dance: DanceId | null; time: number }>;

const PIECES = 70;
const PAPER = new THREE.PlaneGeometry(0.028, 0.045);
const FOIL = new THREE.MeshStandardMaterial({ color: "#ffffff", metalness: 0.75, roughness: 0.28, side: THREE.DoubleSide, emissive: "#7a4d00", emissiveIntensity: 0.35 });
const SHADES = ["#ffd451", "#f3b01c", "#fff0b8", "#e08a12", "#ffffff"].map((c) => new THREE.Color(c));
const [m, p, e, r, one] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Euler(), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)];
const chance = (i: number, k: number) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export function Confetti({ party }: { party: Party }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const mesh = useMemo(() => {
    const im = new THREE.InstancedMesh(PAPER, FOIL, PIECES);
    for (let i = 0; i < PIECES; i++) im.setColorAt(i, SHADES[i % SHADES.length]!);
    im.frustumCulled = false;
    im.raycast = () => null;
    im.visible = false;
    return im;
  }, []);
  useFrame(() => {
    const im = ref.current;
    if (!im) return;
    im.visible = party.current.dance === "champion";
    if (!im.visible) return;
    const t = party.current.time;
    for (let i = 0; i < PIECES; i++) {
      // Falls again and again, each piece in its own rhythm; the first pieces wait for the first jump.
      const life = 3.2 + chance(i, 1) * 1.6;
      const at = t - 0.6 - chance(i, 2) * life;
      const k = ((at % life) + life) % life;
      const fall = k / life;
      const a = chance(i, 3) * Math.PI * 2;
      const far = 0.25 + Math.sqrt(chance(i, 4)) * 0.95;
      p.set(Math.cos(a) * far + Math.sin(k * 2.2 + i) * 0.07, 2.55 - fall * 2.53, Math.sin(a) * far + Math.cos(k * 1.9 + i) * 0.07);
      r.setFromEuler(e.set(k * (3 + chance(i, 5) * 4), k * 2 + i, k * (2 + chance(i, 6) * 3)));
      one.setScalar(at < 0 ? 0 : Math.min(1, fall * 12) * Math.min(1, (1 - fall) * 9));
      im.setMatrixAt(i, m.compose(p, r, one));
    }
    im.instanceMatrix.needsUpdate = true;
  });
  return <primitive ref={ref} object={mesh} />;
}

let cup: THREE.BufferGeometry | null = null;
function cupShape(): THREE.BufferGeometry {
  if (cup) return cup;
  const line = [[0, 0], [0.062, 0], [0.062, 0.012], [0.05, 0.02], [0.02, 0.03], [0.013, 0.06], [0.02, 0.082], [0.05, 0.1], [0.076, 0.14], [0.088, 0.2], [0.092, 0.232], [0.087, 0.234], [0.08, 0.2], [0.066, 0.145], [0, 0.112]];
  const body = new THREE.LatheGeometry(line.map(([x, y]) => new THREE.Vector2(x, y)), 28).toNonIndexed();
  const parts = [body, ...[-1, 1].map((s) => new THREE.TorusGeometry(0.042, 0.0085, 8, 18, Math.PI * 1.15).rotateZ(-Math.PI * 0.62).scale(s, 1, 1).translate(s * 0.083, 0.165, 0).toNonIndexed())];
  const sum = parts.reduce((n, g) => n + g.getAttribute("position").count, 0);
  const [pos, nor] = [new Float32Array(sum * 3), new Float32Array(sum * 3)];
  let at = 0;
  for (const g of parts) {
    pos.set(g.getAttribute("position").array, at);
    nor.set(g.getAttribute("normal").array, at);
    at += g.getAttribute("position").count * 3;
    g.dispose();
  }
  cup = new THREE.BufferGeometry();
  cup.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  cup.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  return cup;
}
const GOLD = new THREE.MeshStandardMaterial({ color: "#ffc53d", metalness: 0.8, roughness: 0.22, side: THREE.DoubleSide, emissive: "#8a5200", emissiveIntensity: 0.55 });
const [a, b] = [new THREE.Vector3(), new THREE.Vector3()];

/** In both hands from the moment they come up until the bow. */
export function GoldCup({ party, rig }: { party: Party; rig: RefObject<Rig | null> }) {
  const ref = useRef<THREE.Mesh>(null);
  const shape = useMemo(() => cupShape(), []);
  useFrame(() => {
    const [g, joints] = [ref.current, rig.current];
    if (!g) return;
    const beat = ((party.current.time * DANCE_TEMPO.champion) / 60) % 16;
    const grow = party.current.dance === "champion" ? Math.min(1, Math.max(0, (beat - 6.6) / 0.5)) * Math.min(1, Math.max(0, (12.75 - beat) / 0.4)) : 0;
    g.visible = grow > 0 && !!joints;
    if (!g.visible || !joints || !g.parent) return;
    // Between the two hands, upright.
    const palm = Y.hand - Y.elbow - 0.03;
    joints.bones[J.foreL]!.updateWorldMatrix(true, false);
    joints.bones[J.foreR]!.updateWorldMatrix(true, false);
    a.set(0, palm, 0).applyMatrix4(joints.bones[J.foreL]!.matrixWorld);
    b.set(0, palm, 0).applyMatrix4(joints.bones[J.foreR]!.matrixWorld);
    a.add(b).multiplyScalar(0.5);
    g.parent.worldToLocal(a);
    g.position.set(a.x, a.y - 0.1, a.z);
    g.scale.setScalar(grow * 1.25);
  });
  return <mesh ref={ref} geometry={shape} material={GOLD} visible={false} castShadow raycast={() => null} />;
}
