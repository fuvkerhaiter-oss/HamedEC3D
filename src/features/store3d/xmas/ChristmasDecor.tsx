"use client";

/**
 * Christmas decoration of the entrance hall (placements in ../env/christmas.ts). Every model is merged per material once
 * (the tree alone is 400 meshes in the source) and repeated props are drawn as InstancedMeshes, so the whole
 * decoration costs a few dozen draw calls. Bulbs and the tree's fairy lights twinkle; snow falls in the hall.
 */
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { RoundedBox, useGLTF } from "@react-three/drei";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Backstage } from "../Backstage";
import { HALL } from "../env/hall";
import type { EnvLayout } from "../env/types";
import {
  XMAS_LIGHT_SPANS,
  XMAS_ORNAMENTS,
  XMAS_SANTA,
  XMAS_SCREEN,
  XMAS_SLEIGH,
  XMAS_SNOWMEN,
  XMAS_STOCKINGS,
  XMAS_TREE,
  XMAS_WALL_WREATHS,
  type XmasProp,
} from "../env/christmas";

const URL = {
  tree: "/models/xmas/tree.opt.glb",
  sleigh: "/models/xmas/sleigh.opt.glb",
  santa: "/models/xmas/model.opt.glb",
  snowman: "/models/xmas/snowman.opt.glb",
  wreath: "/models/xmas/wreath.opt.glb",
  decorations: "/models/xmas/decorations.opt.glb",
} as const;

export function ChristmasDecor({ env, lowPower }: { env: EnvLayout; lowPower: boolean }) {
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    for (const m of twinkling) {
      const tw = m.userData.twinkle as { base: number; phase: number };
      m.emissiveIntensity = tw.base * (0.55 + 0.45 * Math.max(0, Math.sin(t * 1.6 + tw.phase)));
    }
  });
  return (
    <group name="christmas-decor">
      <Suspense fallback={null}>
        <Backstage><TreePlaza /></Backstage>
      </Suspense>
      <Suspense fallback={null}>
        <Backstage><FloorProps /></Backstage>
      </Suspense>
      <Suspense fallback={null}>
        <Backstage><Wreaths /></Backstage>
      </Suspense>
      <Backstage><StringLights /></Backstage>
      <Suspense fallback={null}>
        <Backstage><WallDecorations lowPower={lowPower} /></Backstage>
      </Suspense>
      <Backstage>
        <Screen />
        <Snowfall env={env} count={lowPower ? 500 : 1400} />
      </Backstage>
    </group>
  );
}

// ───────────────────────────── merging + instancing ─────────────────────────────

interface Part {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

/** Plain float copy (meshopt/quantized attributes → Float32) with only the attributes we render. */
function floatCopy(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "uv"]) {
    const a = src.getAttribute(name);
    if (!a) continue;
    const arr = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) {
      arr[i * a.itemSize] = a.getX(i);
      if (a.itemSize > 1) arr[i * a.itemSize + 1] = a.getY(i);
      if (a.itemSize > 2) arr[i * a.itemSize + 2] = a.getZ(i);
    }
    g.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize));
  }
  const count = g.getAttribute("position").count;
  g.setIndex(src.index ? Array.from(src.index.array as ArrayLike<number>) : Array.from({ length: count }, (_, i) => i));
  return g;
}

/**
 * All meshes under `root` baked into root space and merged per material (+ attribute set).
 * `pick` filters meshes; the result is normalised so the model stands on y = 0, centred in x/z, scaled to `height`
 * (or by `scale`).
 */
function mergeModel(root: THREE.Object3D, opts: { pick?: (m: THREE.Mesh) => boolean; height?: number; scale?: number; space?: THREE.Object3D }): Part[] {
  const space = opts.space ?? root; // baked into this object's frame (the GLB scene keeps the source up-axis fix)
  space.updateMatrixWorld(true);
  const inv = space.matrixWorld.clone().invert();
  const groups = new Map<string, { material: THREE.Material; geos: THREE.BufferGeometry[] }>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (opts.pick && !opts.pick(m))) return;
    const g = floatCopy(m.geometry);
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    const material = m.material as THREE.Material;
    const key = `${material.uuid}|${Object.keys(g.attributes).sort().join(",")}`;
    const entry = groups.get(key) ?? { material, geos: [] };
    entry.geos.push(g);
    groups.set(key, entry);
  });
  const parts = [...groups.values()].map(({ material, geos }) => ({ material, geometry: mergeGeometries(geos) ?? geos[0]! }));
  const box = new THREE.Box3();
  for (const p of parts) {
    p.geometry.computeBoundingBox();
    box.union(p.geometry.boundingBox!);
  }
  const size = box.getSize(new THREE.Vector3());
  const s = opts.height ? opts.height / size.y : (opts.scale ?? 1);
  const center = box.getCenter(new THREE.Vector3());
  const fix = new THREE.Matrix4().makeScale(s, s, s).multiply(new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z));
  for (const p of parts) {
    p.geometry.applyMatrix4(fix);
    p.geometry.computeBoundingSphere();
  }
  return parts;
}

/** One InstancedMesh per part, all sharing the same per-instance matrices. */
function Instanced({ parts, matrices, castShadow = false }: { parts: Part[]; matrices: THREE.Matrix4[]; castShadow?: boolean }) {
  return (
    <>
      {parts.map((p, i) => (
        <InstancedPart key={i} part={p} matrices={matrices} castShadow={castShadow} />
      ))}
    </>
  );
}
function InstancedPart({ part, matrices, castShadow }: { part: Part; matrices: THREE.Matrix4[]; castShadow: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [matrices]);
  return <instancedMesh ref={ref} args={[part.geometry, part.material, matrices.length]} castShadow={castShadow} receiveShadow />;
}

const compose = (pos: [number, number, number], yaw: number, scale: [number, number, number] = [1, 1, 1]) =>
  new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(...scale));

/** Bulb materials that pulse (shared with the cached models, so a set never grows on a second visit). */
const twinkling = new Set<THREE.MeshStandardMaterial>();

/** Marks emissive (bulb) materials to twinkle: they pulse in three phases (animated by ChristmasDecor's frame loop). */
function markTwinkle(materials: THREE.Material[], base: number) {
  materials
    .filter((m): m is THREE.MeshStandardMaterial => (m as THREE.MeshStandardMaterial).emissive?.getHex() > 0)
    .forEach((m, i) => {
      m.userData.twinkle = { base, phase: (i % 3) * 2.1 };
      twinkling.add(m);
    });
}

// ───────────────────────────── tree plaza ─────────────────────────────

// Not part of the tree: "material_0" is a flat backdrop card and "Material.010" a huge background dome from the
// Sketchfab scene (its bounds reach 5 units below the base: it made the tree float ~1.2 m up and shrank it).
const TREE_SCENERY = new Set(["material_0", "Material.010"]);

function TreePlaza() {
  const { scene } = useGLTF(URL.tree);
  const parts = useMemo(() => {
    const p = mergeModel(scene, { pick: (m) => !TREE_SCENERY.has((m.material as THREE.Material).name), height: XMAS_TREE.height });
    // The tree's fairy lights ("Light*" materials) glow in their own colour.
    const lights = p.map((q) => q.material).filter((m) => /^Light/.test(m.name)) as THREE.MeshStandardMaterial[];
    for (const m of lights) if (m.emissive.getHex() === 0) m.emissive.copy(m.color);
    markTwinkle(lights, 1.8);
    return p;
  }, [scene]);
  return (
    <group position={[XMAS_TREE.x, 0, XMAS_TREE.z]}>
      {parts.map((p, i) => (
        <mesh key={i} geometry={p.geometry} material={p.material} receiveShadow />
      ))}
    </group>
  );
}

/** The tree's warm glow and its spotlight. There from the start, before the tree itself: see Backstage.tsx on lights. */
export function ChristmasLights({ lowPower }: { lowPower: boolean }) {
  const target = useMemo(() => new THREE.Object3D(), []);
  const { x, z, height } = XMAS_TREE;
  return (
    <>
      <pointLight position={[x, height * 0.55, z]} color="#ffb85c" intensity={9} distance={12} decay={1.6} />
      {!lowPower && (
        <>
          <primitive object={target} position={[x, height * 0.45, z]} />
          <spotLight position={[x - 2, 8.8, z + 7]} target={target} angle={0.5} penumbra={0.9} intensity={60} distance={20} decay={1.5} color="#fff0d6" />
        </>
      )}
    </>
  );
}

function FloorProps() {
  const sleigh = useGLTF(URL.sleigh).scene;
  const santa = useGLTF(URL.santa).scene;
  const snowman = useGLTF(URL.snowman).scene;
  const sleighParts = useMemo(() => mergeModel(sleigh, { height: 1.55 }), [sleigh]);
  const santaParts = useMemo(() => mergeModel(santa, { height: 1.75 }), [santa]);
  const snowParts = useMemo(() => mergeModel(snowman, { height: 1.75 }), [snowman]);
  const at = (p: XmasProp) => compose([p.x, 0, p.z], p.yaw);
  const sleighM = useMemo(() => [at(XMAS_SLEIGH)], []);
  const santaM = useMemo(() => [at(XMAS_SANTA)], []);
  const snowM = useMemo(() => XMAS_SNOWMEN.map(at), []);
  return (
    <>
      <Instanced parts={sleighParts} matrices={sleighM} castShadow />
      <Instanced parts={santaParts} matrices={santaM} castShadow />
      <Instanced parts={snowParts} matrices={snowM} castShadow />
    </>
  );
}

// ───────────────────────────── wreaths, lights, wall decorations ─────────────────────────────

function Wreaths() {
  const { scene } = useGLTF(URL.wreath);
  const parts = useMemo(() => {
    return mergeModel(scene, { height: 0.8 });
  }, [scene]);
  const matrices = useMemo(
    () => XMAS_WALL_WREATHS.map(([x, y, z, yaw]) => compose([x, y, z], yaw, [1.15, 1.15, 1.15])),
    [],
  );
  return <Instanced parts={parts} matrices={matrices} />;
}

/** Strings of warm bulbs on a thin green cable; every third bulb pulses together. */
const BULB_GROUPS = 3;
function StringLights() {
  const { bulbs, cable } = useMemo(() => {
    const bulbs: THREE.Matrix4[][] = Array.from({ length: BULB_GROUPS }, () => []);
    const line: number[] = [];
    let n = 0;
    for (const { from, to, y } of XMAS_LIGHT_SPANS) {
      const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
      const at = (t: number): [number, number, number] => [from[0] + (to[0] - from[0]) * t, y - 0.62 * 4 * t * (1 - t), from[1] + (to[1] - from[1]) * t];
      const steps = Math.round(len / 0.3);
      for (let i = 0; i < steps; i++) {
        line.push(...at(i / steps), ...at((i + 1) / steps));
        const [bx, by, bz] = at((i + 0.5) / steps);
        bulbs[n++ % BULB_GROUPS]!.push(new THREE.Matrix4().makeScale(0.042, 0.058, 0.042).setPosition(bx, by - 0.05, bz));
      }
    }
    const cable = new THREE.BufferGeometry();
    cable.setAttribute("position", new THREE.Float32BufferAttribute(line, 3));
    return { bulbs, cable };
  }, []);
  const [glass, mats] = useMemo(
    () => [new THREE.SphereGeometry(1, 8, 6), Array.from({ length: BULB_GROUPS }, () => new THREE.MeshBasicMaterial({ color: "#ffd88a", toneMapped: false }))] as const,
    [],
  );
  useEffect(
    () => () => {
      cable.dispose();
      glass.dispose();
      mats.forEach((m) => m.dispose());
    },
    [cable, glass, mats],
  );
  useFrame(({ clock }) => {
    for (let i = 0; i < BULB_GROUPS; i++) {
      const k = 0.78 + 0.22 * Math.sin(clock.elapsedTime * 1.5 + i * 2.1);
      mats[i]!.color.setRGB(1, 0.72 * k + 0.06, 0.34 * k);
    }
  });
  return (
    <>
      {bulbs.map((m, i) => (
        <Instanced key={i} parts={[{ geometry: glass, material: mats[i]! }]} matrices={m} />
      ))}
      <lineSegments geometry={cable} raycast={() => null}>
        <lineBasicMaterial color="#24483a" />
      </lineSegments>
    </>
  );
}

/**
 * The Sketchfab decoration set: 4 knitted stockings (node group6), two snowman baubles (group4) and a bunting garland (not
 * used). All face −X in the model, lengths along Z.
 */
function WallDecorations({ lowPower }: { lowPower: boolean }) {
  const { scene } = useGLTF(URL.decorations);
  const node = (name: string) => scene.getObjectByName(name);
  const stockings = useMemo(() => mergeModel(node("group6")!, { height: 0.55, space: scene }), [scene]); // eslint-disable-line react-hooks/exhaustive-deps
  const baubles = useMemo(() => mergeModel(node("group4")!, { height: 0.9, space: scene }), [scene]); // eslint-disable-line react-hooks/exhaustive-deps

  // Hung on the counter front, tops just under its lip.
  const stockingM = useMemo(() => [compose([XMAS_STOCKINGS.x, XMAS_STOCKINGS.y, XMAS_STOCKINGS.z], XMAS_STOCKINGS.yaw)], []);
  // Giant snowman baubles: rotated so both heads show.
  const baubleM = useMemo(() => XMAS_ORNAMENTS.map(([x, z, top], i) => compose([x, top - 0.9, z], i * 1.3)), []);
  return (
    <>
      <Instanced parts={stockings} matrices={stockingM} />
      {!lowPower && <Instanced parts={baubles} matrices={baubleM} />}
      {!lowPower && <OrnamentStrings />}
    </>
  );
}

/** Thin gold cords from the ceiling to each giant ornament. */
function OrnamentStrings() {
  const geo = useMemo(() => new THREE.CylinderGeometry(0.008, 0.008, 1, 4), []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#d9b25a", metalness: 0.6, roughness: 0.4 }), []);
  const matrices = useMemo(() => XMAS_ORNAMENTS.map(([x, z, top]) => compose([x, (HALL.ceiling + top) / 2, z], 0, [1, HALL.ceiling - top, 1])), []);
  return <Instanced parts={[{ geometry: geo, material: mat }]} matrices={matrices} />;
}

// ───────────────────────────── screen + snow ─────────────────────────────

const XMAS_TV_SLIDES = [
  "/images/xmas/merry-christmas-market.webp",
  "/images/xmas/corgi-promotion.webp",
] as const;

const TV_W = XMAS_SCREEN.width;
const TV_H = (TV_W * 9) / 16;
const SLIDE_SECONDS = 5.0;
const FADE_SECONDS = 0.85;

/** Flat 16:9 screen on the wall that fades from picture to picture with a slow zoom. */
function Screen() {
  const { x, y, z, yaw } = XMAS_SCREEN;
  const [textures, setTextures] = useState<(THREE.Texture | null)[]>(() => XMAS_TV_SLIDES.map(() => null));
  const frontMats = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const frontMeshes = useRef<(THREE.Mesh | null)[]>([]);
  const dots = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const progressBar = useRef<THREE.Mesh>(null);

  useEffect(() => {
    let alive = true;
    const loader = new THREE.TextureLoader();
    const loaded: (THREE.Texture | null)[] = XMAS_TV_SLIDES.map(() => null);
    XMAS_TV_SLIDES.forEach((url, i) => {
      loader.load(url, (tex) => {
        if (!alive) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        loaded[i] = tex;
        setTextures([...loaded]);
      });
    });
    return () => {
      alive = false;
      loaded.forEach((t) => t?.dispose());
    };
  }, []);

  useFrame(({ clock }) => {
    const n = XMAS_TV_SLIDES.length;
    const total = n * SLIDE_SECONDS;
    const t = clock.elapsedTime % total;
    const cur = Math.floor(t / SLIDE_SECONDS);
    const prev = (cur - 1 + n) % n;
    const localT = t - cur * SLIDE_SECONDS;
    const fade = Math.min(1, localT / FADE_SECONDS);
    const smooth = fade * fade * (3 - 2 * fade); // smoothstep

    for (let i = 0; i < n; i++) {
      const opacity = i === cur ? smooth : i === prev ? 1 - smooth : 0;
      const fm = frontMats.current[i];
      if (fm) fm.opacity = opacity;

      // Subtle Ken Burns zoom on the active slide
      const zoom = i === cur ? 1 + (localT / SLIDE_SECONDS) * 0.035 : i === prev ? 1.035 : 1;
      const fMesh = frontMeshes.current[i];
      if (fMesh) {
        fMesh.visible = opacity > 0.005;
        fMesh.scale.set(zoom, zoom, 1);
      }

      const d = dots.current[i];
      if (d) d.opacity = i === cur ? 1 : 0.35;
    }

    if (progressBar.current) {
      const p = Math.max(0.001, localT / SLIDE_SECONDS);
      progressBar.current.scale.x = p;
      progressBar.current.position.x = (-(TV_W - 0.3) * (1 - p)) / 2;
    }
  });

  return (
    <group position={[x, y, z]} rotation-y={yaw}>
      {/* satin-black bezel + gold trim */}
      <RoundedBox args={[TV_W + 0.14, TV_H + 0.14, 0.1]} radius={0.03} smoothness={2}>
        <meshStandardMaterial color="#111418" metalness={0.7} roughness={0.25} />
      </RoundedBox>
      <RoundedBox args={[TV_W + 0.19, TV_H + 0.19, 0.05]} radius={0.025} smoothness={2}>
        <meshStandardMaterial color="#d9b25a" metalness={0.75} roughness={0.3} />
      </RoundedBox>
      <mesh position={[0, 0, 0.052]}>
        <planeGeometry args={[TV_W - 0.04, TV_H - 0.04]} />
        <meshBasicMaterial color="#0b0e12" />
      </mesh>
      {textures.map(
        (tex, i) =>
          tex && (
            <mesh
              key={i}
              ref={(el) => {
                frontMeshes.current[i] = el;
              }}
              position={[0, 0, 0.054 + i * 0.001]}
            >
              <planeGeometry args={[TV_W - 0.12, TV_H - 0.12]} />
              <meshBasicMaterial
                ref={(el) => {
                  frontMats.current[i] = el;
                }}
                map={tex}
                transparent
                opacity={0}
                toneMapped={false}
              />
            </mesh>
          ),
      )}
      <group position={[0, -TV_H / 2 + 0.12, 0.058]}>
        {XMAS_TV_SLIDES.map((_, i) => (
          <mesh key={i} position={[(i - (XMAS_TV_SLIDES.length - 1) / 2) * 0.12, 0, 0]}>
            <circleGeometry args={[0.026, 14]} />
            <meshBasicMaterial
              ref={(el) => {
                dots.current[i] = el;
              }}
              color="#f7c416"
              transparent
              opacity={0.4}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>
      <mesh ref={progressBar} position={[0, -TV_H / 2 + 0.06, 0.059]}>
        <planeGeometry args={[TV_W - 0.3, 0.014]} />
        <meshBasicMaterial color="#f7c416" transparent opacity={0.85} toneMapped={false} />
      </mesh>
    </group>
  );
}

function snowSprite(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.75)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Gentle snowfall in the hall (CPU-updated points; ~1.4k flakes). */
function Snowfall({ env, count }: { env: EnvLayout; count: number }) {
  const { min, max } = env.interior;
  const top = env.ceilingY - 0.2;
  const ref = useRef<THREE.Points>(null);
  const { geometry, drift } = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const drift = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = min[0] + Math.random() * (max[0] - min[0]);
      pos[i * 3 + 1] = Math.random() * top;
      pos[i * 3 + 2] = min[2] + Math.random() * (max[2] - min[2]);
      drift[i * 2] = 0.25 + Math.random() * 0.35; // fall speed m/s
      drift[i * 2 + 1] = Math.random() * Math.PI * 2; // sway phase
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3((min[0] + max[0]) / 2, top / 2, (min[2] + max[2]) / 2), 40);
    return { geometry: g, drift };
  }, [count, min, max, top]);
  const material = useMemo(
    () => {
      const m = new THREE.PointsMaterial({ size: 0.034, map: snowSprite(), transparent: true, depthWrite: false, opacity: 0.8, sizeAttenuation: true });
      // None closer than an arm's length or two: they would be white blots over what one is looking at.
      m.onBeforeCompile = (s) => {
        s.vertexShader = s.vertexShader.replace("#include <fog_vertex>", "#include <fog_vertex>\ngl_PointSize *= smoothstep(2.6, 5.0, -mvPosition.z);");
      };
      return m;
    },
    [],
  );
  useFrame(({ clock }, dt) => {
    const step = Math.min(dt, 0.1);
    const t = clock.elapsedTime;
    const attr = geometry.getAttribute("position") as THREE.BufferAttribute;
    const p = attr.array as Float32Array;
    for (let i = 0; i < count; i++) {
      const sway = Math.sin(t * 0.8 + drift[i * 2 + 1]!) * 0.12 * step;
      p[i * 3]! += sway;
      p[i * 3 + 2]! += sway * 0.6;
      p[i * 3 + 1]! -= drift[i * 2]! * step;
      if (p[i * 3 + 1]! < 0) p[i * 3 + 1] = top;
    }
    attr.needsUpdate = true;
  });
  return <points ref={ref} geometry={geometry} material={material} frustumCulled={false} />;
}

// No module-level preload: StoreScene mounts the decoration after the core store is ready (progressive loading).
