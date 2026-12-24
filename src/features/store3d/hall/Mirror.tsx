"use client";

/**
 * The magic mirror at the entrance (place: MIRROR in ../env/hall): the shopper's own character, dancing when they dance.
 * E opens the fitting room.
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { DanceId } from "@/lib/club/wardrobe";
import { Character, newLife, type Life } from "../avatar/Character";
import { danceLength } from "../avatar/dances";
import { Baked } from "../Baked";
import { HALL, MIRROR } from "../env/hall";
import { useInteractable } from "../interactables";
import { useNet } from "../multiplayer/net";
import type { InteractionTarget } from "../ui-store";

const { stand, width, z0, top, turn, scale } = MIRROR;
const R = width / 2;
const SPRING = top - R;
const FOOT = 0.2;
/** The two outer wings of the mirror: width, height, and how far they are folded in. */
const WING = { w: 0.86, h: 2.75, fold: 0.55 };

/** Round-topped frame outline, from bottom left over the top to bottom right. */
const arch = (grow: number, z: number): THREE.Vector3[] => {
  const p = [new THREE.Vector3(-R - grow, FOOT, z), new THREE.Vector3(-R - grow, SPRING * 0.5, z)];
  for (let i = 0; i <= 24; i++) {
    const a = Math.PI - (i / 24) * Math.PI;
    p.push(new THREE.Vector3(Math.cos(a) * (R + grow), SPRING + Math.sin(a) * (R + grow), z));
  }
  p.push(new THREE.Vector3(R + grow, SPRING * 0.5, z), new THREE.Vector3(R + grow, FOOT, z));
  return p;
};

/** The glass: soft light from below, like a stage. */
function glassPicture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 512;
  const g = c.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, "#0c3a2b");
  sky.addColorStop(0.55, "#2c7d63");
  sky.addColorStop(1, "#d9f2df");
  g.fillStyle = sky;
  g.fillRect(0, 0, 256, 512);
  // Slanting shine
  g.fillStyle = "rgba(255,255,255,0.09)";
  for (const [x, w] of [[-60, 46], [20, 18], [120, 70]] as const) {
    g.beginPath();
    g.moveTo(x, 512);
    g.lineTo(x + 190, 0);
    g.lineTo(x + 190 + w, 0);
    g.lineTo(x + w, 512);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** "Your look" on the plaque over the mirror. */
function drawPlaque(c: HTMLCanvasElement): void {
  const g = c.getContext("2d")!;
  const v = getComputedStyle(document.documentElement);
  const title = v.getPropertyValue("--font-sign-yeseva").trim() || "Georgia, serif";
  const body = v.getPropertyValue("--font-jakarta").trim() || "sans-serif";
  g.fillStyle = "#103b2b";
  g.fillRect(0, 0, c.width, c.height);
  g.textAlign = "center";
  g.fillStyle = "#ffe0a0";
  g.font = `400 74px ${title}`;
  g.fillText("Your look", c.width / 2, 86);
  g.fillStyle = "#e5efe6";
  g.font = `600 30px ${body}`;
  g.fillText("Step closer to change clothes", c.width / 2, 134);
}

export function Mirror({ lowPower }: { lowPower: boolean }) {
  const look = useNet((s) => s.me.look);
  const life = useRef<Life>(newLife());
  const hit = useRef<THREE.Mesh>(null);
  const target = useMemo<InteractionTarget>(() => ({ key: "mirror", kind: "wardrobe", label: "Fitting room" }), []);
  useInteractable(hit, target);
  const made = useMemo(() => {
    const s = new THREE.Shape(arch(0, 0).map((p) => new THREE.Vector2(p.x, p.y)));
    const glass = new THREE.ShapeGeometry(s, 24);
    const p = glass.getAttribute("position");
    const uv = glass.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / width + 0.5, (p.getY(i) - FOOT) / (top - FOOT));
    return {
      glass,
      picture: glassPicture(),
      frame: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arch(0.02, z0)), 90, 0.06, 12),
      bead: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arch(0.1, z0 - 0.03)), 90, 0.026, 8),
    };
  }, []);
  const plaque = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 640;
    c.height = 160;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, []);
  const drawn = useRef(plaque);
  useLayoutEffect(() => {
    const t = (drawn.current = plaque);
    const draw = () => {
      drawPlaque(t.image as HTMLCanvasElement);
      t.needsUpdate = true;
    };
    draw();
    let alive = true;
    const v = getComputedStyle(document.documentElement).getPropertyValue("--font-sign-yeseva").trim();
    if (v) void document.fonts?.load(`400 40px ${v}`).then(() => alive && draw()).catch(() => {});
    return () => {
      alive = false;
    };
  }, [plaque]);
  useEffect(
    () => () => {
      made.glass.dispose();
      made.picture.dispose();
      made.frame.dispose();
      made.bead.dispose();
      plaque.dispose();
    },
    [made, plaque],
  );

  // New clothes: once their own dance, to show them off.
  const worn = `${look.outfit}|${look.hat}|${look.back}|${look.avatar}`;
  const before = useRef(worn);
  const party = useRef(0);
  useEffect(() => {
    if (before.current === worn) return;
    before.current = worn;
    party.current = danceLength(look.dance as DanceId);
    life.current.time = 0;
  }, [worn, look.dance]);
  useFrame(({ camera }, delta) => {
    const l = life.current;
    l.asleep = camera.position.x > HALL.x1 + 2;
    if (l.asleep) return;
    const mine = useNet.getState().myEmote;
    if (party.current > 0) party.current -= Math.min(delta, 0.1);
    const next = mine ?? (party.current > 0 ? (look.dance as DanceId) : null);
    if (next && next !== l.dance) l.time = 0;
    l.dance = next;
  });

  const brass = { color: "#e0a94e", metalness: 0.85, roughness: 0.2 } as const;
  const lacquer = { color: "#123f2d", metalness: 0.1, roughness: 0.2 } as const;
  return (
    <group name="magic-mirror" position={[MIRROR.x, 0, MIRROR.z]} rotation-y={MIRROR.yaw}>
      <mesh geometry={made.glass} position-z={z0}>
        <meshStandardMaterial map={made.picture} emissive="#ffffff" emissiveMap={made.picture} emissiveIntensity={0.35} roughness={0.12} metalness={0.25} />
      </mesh>
      <mesh position={[0, top + 0.33, z0 + 0.075]}>
        <planeGeometry args={[1.55, 0.3875]} />
        <meshStandardMaterial map={plaque} emissive="#ffffff" emissiveMap={plaque} emissiveIntensity={0.3} roughness={0.35} />
      </mesh>
      {[-1, 1].map((k) => (
        <mesh key={k} position={[k * (R + 0.12 + (WING.w / 2) * Math.cos(WING.fold)), FOOT + WING.h / 2, z0 + (WING.w / 2) * Math.sin(WING.fold)]} rotation-y={-k * WING.fold}>
          <planeGeometry args={[WING.w - 0.08, WING.h - 0.08]} />
          <meshStandardMaterial map={made.picture} emissive="#ffffff" emissiveMap={made.picture} emissiveIntensity={0.3} roughness={0.12} metalness={0.25} />
        </mesh>
      ))}
      <Baked>
        {[-1, 1].map((k) => (
          <group key={k} position={[k * (R + 0.12), FOOT, z0]} rotation-y={-k * WING.fold}>
            <mesh position={[(k * WING.w) / 2, WING.h / 2, -0.035]} castShadow><boxGeometry args={[WING.w, WING.h, 0.05]} /><meshStandardMaterial {...lacquer} /></mesh>
            {[0.02, WING.w - 0.02].map((x) => <mesh key={x} position={[k * x, WING.h / 2, 0]}><boxGeometry args={[0.055, WING.h, 0.07]} /><meshStandardMaterial {...brass} /></mesh>)}
            {[0.02, WING.h].map((y) => <mesh key={y} position={[(k * WING.w) / 2, y, 0]}><boxGeometry args={[WING.w, 0.055, 0.07]} /><meshStandardMaterial {...brass} /></mesh>)}
            <mesh position={[k * (WING.w - 0.02), WING.h + 0.08, 0]}><sphereGeometry args={[0.06, 16, 12]} /><meshStandardMaterial {...brass} /></mesh>
          </group>
        ))}
        <mesh geometry={made.glass} position-z={z0 - 0.05} scale={[1.06, 1.02, 1]} castShadow><meshStandardMaterial {...lacquer} side={THREE.DoubleSide} /></mesh>
        <mesh geometry={made.frame} castShadow><meshStandardMaterial {...brass} /></mesh>
        <mesh geometry={made.bead}><meshStandardMaterial {...brass} /></mesh>
        <mesh position={[0, FOOT / 2 + 0.02, z0]} castShadow receiveShadow><boxGeometry args={[width + 0.34, FOOT + 0.04, 0.34]} /><meshStandardMaterial {...lacquer} /></mesh>
        <mesh position={[0, FOOT + 0.05, z0]}><boxGeometry args={[width + 0.38, 0.025, 0.38]} /><meshStandardMaterial {...brass} /></mesh>
        <mesh position={[0, top + 0.33, z0 + 0.03]} castShadow><boxGeometry args={[1.64, 0.475, 0.08]} /><meshStandardMaterial {...brass} /></mesh>
        <mesh position={[0, 0.03 + stand.h / 2, stand.z]} castShadow receiveShadow><cylinderGeometry args={[stand.r - 0.02, stand.r, stand.h, 48]} /><meshStandardMaterial {...lacquer} /></mesh>
        <mesh position={[0, 0.034 + stand.h, stand.z]} receiveShadow><cylinderGeometry args={[stand.r - 0.05, stand.r - 0.05, 0.01, 40]} /><meshStandardMaterial color="#f4ead6" roughness={0.3} /></mesh>
        {[0.045, 0.025 + stand.h].map((y) => <mesh key={y} position={[0, y, stand.z]} rotation-x={Math.PI / 2}><torusGeometry args={[stand.r - 0.01, 0.02, 10, 56]} /><meshStandardMaterial {...brass} /></mesh>)}
      </Baked>
      <group position={[0, stand.h + 0.04, stand.z]} rotation-y={Math.PI + turn} scale={scale}>
        <Character look={look} life={life} q={lowPower ? 0.55 : 0.85} shadow={!lowPower} />
      </group>
      <mesh ref={hit} position={[0, 1.9, 1]} visible={false}>
        <boxGeometry args={[3, 3.8, 1.6]} />
      </mesh>
    </group>
  );
}
