"use client";

/**
 * The entrance hall (layout: ../env/hall, architecture: ./hall-building): the balloon dog and cat on their turntable
 * under the glass dome, the paw of golden balls that only lines up for someone standing at the doors, "THE MALL" over
 * the gate, and what visitors can use along the walls.
 */
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { Center, Text3D } from "@react-three/drei";
import type { SupportersWall } from "@/lib/storefront/supporters";
import { Text } from "../Text";
import { HALL, ROTUNDA, STAGE, STORE_CONFIG, UPDATES_DISPLAY, WALL_PLAN } from "../env/hall";
import { MALL, MALL_FLOOR_Y, MALL_UNITS } from "../env/mall";
import { prefersReducedMotion } from "../input/device";
import { useInteractable } from "../interactables";
import { newZone } from "../mall/building";
import { KitMeshes, Zone, type MallMats } from "../mall/Mall";
import { Kit } from "../mall/kit";
import type { Atlas, PictureId } from "../mall/lettering";
import type { InteractionTarget } from "../ui-store";
import { LuckyWheel } from "../wing/LuckyWheel";
import { PrizeClawMachine } from "../wing/PrizeClawMachine";
import { SupportersBoard } from "../wing/SupportersBoard";
import { UpdatesBoard } from "../wing/UpdatesBoard";
import { Champions } from "./Champions";
import { Ducky } from "./Ducky";
import { Mirror } from "./Mirror";
import { balloonCat, balloonDog, pawCloud } from "./balloons";
import { stagePicture } from "./stage-picture";
import { buildHall, hallCeiling } from "./hall-building";

const FONT_URL = "/fonts/helvetiker_bold.typeface.json";
/** Eye of someone who just came in (body centre + 0.75 m, see Player). */
const EYE = [STORE_CONFIG.spawn[0], STORE_CONFIG.spawn[1] + 0.75 - MALL_FLOOR_Y, STORE_CONFIG.spawn[2]] as const;
const DOG_SCALE = 1.24;

export function Hall({ mats, pictures, lowPower, supporters, products3d }: { mats: MallMats; pictures: Atlas<PictureId> | null; lowPower: boolean; supporters?: SupportersWall; products3d: boolean }) {
  const parts = useMemo(() => {
    const z = newZone();
    buildHall(z);
    return z;
  }, []);
  return (
    <group position-y={MALL_FLOOR_Y}>
      <Zone parts={parts} floor={mats.golden} mats={mats} pictures={pictures} />
      <Rosette material={mats.rosette} />
      <Ceiling />
      <BalloonPets lowPower={lowPower} />
      <PawInTheAir lowPower={lowPower} />
      <StageRing />
      <Suspense fallback={null}>
        <MallTitle />
      </Suspense>
      <PlanTarget />
      <Champions lowPower={lowPower} />
      <Mirror lowPower={lowPower} />
      <Ducky />
      <PrizeClawMachine />
      <UpdatesBoard center={[UPDATES_DISPLAY.x, 0, UPDATES_DISPLAY.z]} products3d={products3d} />
      <SupportersBoard wall={supporters} />
      <LuckyWheel wall={supporters} lowPower={lowPower} />
    </group>
  );
}

/** Round marble floor under the dome. */
function Rosette({ material }: { material: THREE.Material }) {
  const g = useMemo(() => {
    const c = new THREE.CircleGeometry(6.1, 96);
    c.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(c.getAttribute("position").count * 3).fill(1), 3));
    return c;
  }, []);
  useEffect(() => () => g.dispose(), [g]);
  return <mesh name="mall-floor" geometry={g} material={material} position={[ROTUNDA.x, 0.004, ROTUNDA.z]} rotation-x={-Math.PI / 2} receiveShadow />;
}

function Ceiling() {
  const g = useMemo(() => hallCeiling(), []);
  useEffect(() => () => g.dispose(), [g]);
  return (
    <mesh geometry={g} castShadow>
      <meshStandardMaterial color="#fbf7ee" emissive="#fbf7ee" emissiveIntensity={0.42} roughness={0.95} side={THREE.DoubleSide} />
    </mesh>
  );
}

// ───────────────────────────── dog and cat ─────────────────────────────

/** Photographs the hall from the stage (without the group itself). */
function bakeReflection(gl: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.CubeCamera, group: THREE.Object3D) {
  group.visible = false;
  cam.position.set(STAGE.x, MALL_FLOOR_Y + STAGE.top + 2.3, STAGE.z);
  cam.update(gl, scene);
  group.visible = true;
}

/** Makes the materials mirror this picture; it may still be empty. */
function hangReflection(gl: THREE.WebGLRenderer, picture: THREE.WebGLCubeRenderTarget, materials: readonly THREE.MeshStandardMaterial[]) {
  gl.initRenderTarget(picture);
  picture.texture.needsPMREMUpdate = true;
  for (const m of materials) {
    m.envMap = picture.texture;
    m.needsUpdate = true;
  }
}

/** Bakes what the hall looks like from the stage into a reflection picture, once the hall is painted. */
function useStageReflection(materials: readonly THREE.MeshStandardMaterial[], hide: React.RefObject<THREE.Group | null>, size: number) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const rt = useMemo(() => new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), [size]);
  const cam = useMemo(() => new THREE.CubeCamera(0.3, 90, rt), [rt]);
  // The (still empty) picture hangs there from the start, so taking it doesn't change the materials' programs.
  useLayoutEffect(() => {
    hangReflection(gl, rt, materials);
    stagePicture.texture = rt.texture;
    return () => {
      stagePicture.texture = null;
    };
  }, [gl, rt, materials]);
  // Taken twice: before the first picture on screen, and again when everything in the hall has arrived.
  const at = useRef({ t: 0, n: 0 });
  useEffect(() => () => rt.dispose(), [rt]);
  useFrame((_, dt) => {
    const s = at.current;
    if (s.n > 1) return;
    s.t += dt;
    if (s.n && s.t < 4) return;
    s.n++;
    if (hide.current) bakeReflection(gl, scene, cam, hide.current);
  });
}

function BalloonPets({ lowPower }: { lowPower: boolean }) {
  const root = useRef<THREE.Group>(null);
  const turn = useRef<THREE.Group>(null);
  const cat = useRef<THREE.Group>(null);
  const q = lowPower ? 0.6 : 1;
  const made = useMemo(() => {
    const collar = new Kit();
    collar.add("torus", 0, 0, 0, 0.92, 0.92, 2.1, { c: "#1f6a50", rough: 0.16, metal: 0.4, glow: 0.05 }, Math.PI / 2);
    collar.add("torus", 0, -0.035, 0, 0.95, 0.95, 0.5, { c: "#e8bb62", m: "metal", rough: 0.2, metal: 1 }, Math.PI / 2);
    collar.add("torus", 0, 0.035, 0, 0.95, 0.95, 0.5, { c: "#e8bb62", m: "metal", rough: 0.2, metal: 1 }, Math.PI / 2);
    collar.add("cyl", 0.5, -0.24, 0, 0.36, 0.035, 0.36, { c: "#1f6a50", rough: 0.2, metal: 0.4 }, 0, 0, Math.PI / 2);
    for (const [y, z, s] of [[-0.29, 0, 0.13], [-0.2, -0.085, 0.065], [-0.155, -0.03, 0.07], [-0.155, 0.03, 0.07], [-0.2, 0.085, 0.065]] as const) collar.add("sph", 0.518, y, z, 0.03, s, s, { c: "#f2c869", m: "metal", rough: 0.2, metal: 1, glow: 0.2 });
    return { dog: balloonDog(DOG_SCALE, q), cat: balloonCat(DOG_SCALE * 0.86, q), collar };
  }, [q]);
  const mats = useMemo(
    () => ({
      gold: new THREE.MeshStandardMaterial({ color: "#ffbf3a", metalness: 1, roughness: 0.055, envMapIntensity: 1.25 }),
      green: new THREE.MeshStandardMaterial({ color: "#1fa06c", metalness: 1, roughness: 0.055, envMapIntensity: 1.3 }),
    }),
    [],
  );
  const list = useMemo(() => [mats.gold, mats.green], [mats]);
  useStageReflection(list, root, lowPower ? 256 : 512);
  useEffect(
    () => () => {
      made.dog.dispose();
      made.cat.dispose();
    },
    [made],
  );
  useEffect(() => () => list.forEach((m) => m.dispose()), [list]);
  const calm = useRef<boolean | null>(null);
  useFrame(({ clock }) => {
    calm.current ??= prefersReducedMotion();
    const t = calm.current ? 0 : clock.elapsedTime;
    // Three-quarter view from the doors, slowly swinging to show both sides rather than spinning away.
    if (turn.current) turn.current.rotation.y = Math.PI - 0.62 + Math.sin(t * 0.16) * 0.55;
    if (cat.current) cat.current.rotation.set(Math.sin(t * 0.9) * 0.015, 0.35 + Math.sin(t * 0.31) * 0.16, Math.sin(t * 0.7) * 0.02);
  });
  return (
    <group ref={root} position={[STAGE.x, STAGE.top, STAGE.z]}>
      <group ref={turn}>
        <mesh geometry={made.dog} material={mats.gold} castShadow receiveShadow />
        <group position={[0.99 * DOG_SCALE, 2.12 * DOG_SCALE, 0]} rotation-z={-0.3}>
          <KitMeshes kit={made.collar} cast />
        </group>
        <group ref={cat} position={[-0.1 * DOG_SCALE, 2.13 * DOG_SCALE, 0]}>
          <mesh geometry={made.cat} material={mats.green} castShadow receiveShadow />
        </group>
      </group>
    </group>
  );
}

// ───────────────────────────── the paw in the air ─────────────────────────────

/** Golden balls on fine threads: a paw print from the doors, a drifting cloud from everywhere else. */
function PawInTheAir({ lowPower }: { lowPower: boolean }) {
  const balls = useMemo(() => pawCloud(EYE, { near: 8.4, far: 14.2, tilt: 0.462, size: 0.122, step: lowPower ? 0.17 : 0.128 }), [lowPower]);
  const ref = useRef<THREE.InstancedMesh>(null);
  const threads = useMemo(() => {
    const p: number[] = [];
    for (const b of balls) {
      const k = Math.min(1, Math.hypot(b.x - ROTUNDA.x, b.z - ROTUNDA.z) / ROTUNDA.opening);
      p.push(b.x, b.y, b.z, b.x, HALL.ceiling + ROTUNDA.drum + ROTUNDA.rise * Math.sqrt(1 - k * k) - 0.05, b.z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    return g;
  }, [balls]);
  useEffect(() => () => threads.dispose(), [threads]);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const M = new THREE.Matrix4();
    balls.forEach((b, i) => m.setMatrixAt(i, M.makeScale(b.r, b.r, b.r).setPosition(b.x, b.y, b.z)));
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [balls]);
  const calm = useRef<boolean | null>(null);
  useFrame(({ clock, camera }) => {
    const m = ref.current;
    calm.current ??= prefersReducedMotion();
    if (!m || calm.current || camera.position.x > MALL.gate.x1) return;
    // Rises and falls in a slow wave, small enough to keep the picture.
    const a = m.instanceMatrix.array as Float32Array;
    const t = clock.elapsedTime * 0.8;
    for (let i = 0; i < balls.length; i++) a[i * 16 + 13] = balls[i]!.y + Math.sin(t + balls[i]!.x * 0.9) * 0.035;
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <instancedMesh ref={ref} args={[undefined, undefined, balls.length]} raycast={() => null}>
        <sphereGeometry args={[1, 14, 10]} />
        <meshStandardMaterial color="#ffc24a" metalness={0.9} roughness={0.2} emissive="#ff9d1e" emissiveIntensity={0.22} />
      </instancedMesh>
      <lineSegments geometry={threads} raycast={() => null}>
        <lineBasicMaterial color="#c79a4c" transparent opacity={0.32} />
      </lineSegments>
    </>
  );
}

// ───────────────────────────── lettering ─────────────────────────────

/** The shop's motto in brass around the stage. */
function StageRing() {
  const texture = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 4096;
    c.height = 64;
    const g = c.getContext("2d")!;
    const t = new THREE.CanvasTexture(c);
    const draw = (font: string) => {
      g.clearRect(0, 0, c.width, c.height);
      g.font = `700 40px ${font}`;
      g.fillStyle = "#f2c869";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.letterSpacing = "9px";
      const words = ["HAPPY FAMILY", "HAPPY ANIMALS", "HAPPY FAMILY", "HAPPY ANIMALS", "HAPPY FAMILY", "HAPPY ANIMALS"];
      words.forEach((w, i) => {
        const x = ((i + 0.5) * c.width) / words.length;
        g.fillText(w, x, 34);
        g.beginPath();
        g.arc(x + c.width / words.length / 2 - 2, 32, 6, 0, 7);
        g.fill();
      });
      t.needsUpdate = true;
    };
    const v = getComputedStyle(document.documentElement).getPropertyValue("--font-bricolage").trim();
    const font = v ? `${v}, sans-serif` : "Georgia, serif";
    draw(font);
    void document.fonts?.load(`700 40px ${font}`).then(() => draw(font)).catch(() => {});
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.wrapS = THREE.RepeatWrapping;
    return t;
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh position={[STAGE.x, 0.185, STAGE.z]}>
      <cylinderGeometry args={[STAGE.r + 0.006, STAGE.r + 0.006, 0.23, 96, 1, true]} />
      <meshStandardMaterial map={texture} transparent metalness={0.6} roughness={0.35} emissive="#f2c869" emissiveMap={texture} emissiveIntensity={0.35} />
    </mesh>
  );
}

/** "THE MALL" in raised brass letters over the gate. */
function MallTitle() {
  const g = MALL.gate;
  return (
    <group position={[HALL.x1 - 0.45, 5.42, (g.z0 + g.z1) / 2]} rotation-y={-Math.PI / 2}>
      <Center>
        <Text3D font={FONT_URL} size={0.74} height={0.14} curveSegments={8} bevelEnabled bevelThickness={0.025} bevelSize={0.014} bevelSegments={3} letterSpacing={0.1} castShadow>
          THE MALL
          <meshStandardMaterial color="#f7c866" emissive="#ffb63a" emissiveIntensity={0.32} metalness={0.9} roughness={0.22} />
        </Text3D>
      </Center>
      {[-1, 1].map((s) => (
        <Text key={s} position={[s * 3.98, 0, 0.05]} fontSize={0.155} letterSpacing={0.12} lineHeight={1.35} color="#f4e6c6" anchorX="center" anchorY="middle" textAlign="center">
          {s < 0 ? `GOLDEN AVENUE\nGARDEN AVENUE` : `${MALL_UNITS.length} SHOPS\nONE BIG LOOP`}
        </Text>
      ))}
    </group>
  );
}

/** The lit plan on the wall opens the map. */
function PlanTarget() {
  const ref = useRef<THREE.Mesh>(null);
  const target = useMemo<InteractionTarget>(() => ({ key: "directory", kind: "directory", label: "Map of the mall" }), []);
  useInteractable(ref, target);
  return (
    <mesh ref={ref} position={[WALL_PLAN.x, WALL_PLAN.y, WALL_PLAN.z + 0.15]} visible={false}>
      <boxGeometry args={[WALL_PLAN.w, WALL_PLAN.h, 0.3]} />
    </mesh>
  );
}
