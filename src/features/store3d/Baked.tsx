"use client";
/**
 * <Baked> draws everything inside it that never moves in a few calls instead of one per piece. After mounting, plain
 * coloured pieces are merged into one mesh (their colour, gloss, metal and glow travel with the points) and pieces that
 * share a picture or glass material are merged per material. The originals stay in the tree, undrawn, so the crosshair
 * still finds them. Mark anything animated inside with `userData={{ live: true }}`; texts and instanced meshes are left
 * alone. `rebake`: change it when the contents change.
 *
 * <Near> only draws its contents while the visitor is close enough to make them out.
 */
import { useFrame, type ThreeElements } from "@react-three/fiber";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import * as THREE from "three";

const UNSEEN = new THREE.MeshBasicMaterial({ visible: false });

/** One material for all merged plain pieces; per-point gloss, metal and glow. */
let plain: THREE.MeshStandardMaterial | null = null;
function plainMaterial(): THREE.MeshStandardMaterial {
  if (plain) return plain;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aFinish;\nattribute vec3 aGlow;\nvarying vec2 vFinish;\nvarying vec3 vGlow;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFinish = aFinish;\nvGlow = aGlow;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vFinish;\nvarying vec3 vGlow;")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = vFinish.x;")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = vFinish.y;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow;");
  };
  m.customProgramCacheKey = () => "baked-plain";
  return (plain = m);
}

interface Bucket {
  material: THREE.Material;
  cast: boolean;
  plain: boolean;
  pos: number[];
  nor: number[];
  uv: number[];
  col: number[];
  fin: number[];
  glow: number[];
  idx: number[];
  meshes: THREE.Mesh[];
}

const v = new THREE.Vector3();
const nm = new THREE.Matrix3();
const local = new THREE.Matrix4();

/** Merges the drawable pieces under `root`; returns what undoes it. */
export function bake(root: THREE.Object3D): () => void {
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  const buckets = new Map<string, Bucket>();
  const visit = (o: THREE.Object3D) => {
    if (o.userData.live || !o.visible) return;
    const mesh = o as THREE.Mesh;
    const m = mesh.material as THREE.MeshPhysicalMaterial;
    const g = mesh.geometry;
    // Plain meshes only: no texts (their own class), instances, skins or pieces with several materials.
    if (mesh.isMesh && mesh.constructor === THREE.Mesh && !Array.isArray(m) && m.visible && g.getAttribute("position") && g.getAttribute("normal") && !m.userData.live) {
      const standard = m.type === "MeshStandardMaterial" || m.type === "MeshPhysicalMaterial";
      const basic = m.type === "MeshBasicMaterial";
      const isPlain = (standard || basic) && !m.map && !m.transparent && m.side !== THREE.BackSide && !m.vertexColors && !(standard && (m.normalMap || m.roughnessMap || m.emissiveMap));
      const key = `${isPlain ? "plain" : m.uuid}:${mesh.castShadow}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { material: isPlain ? plainMaterial() : m, cast: mesh.castShadow, plain: isPlain, pos: [], nor: [], uv: [], col: [], fin: [], glow: [], idx: [], meshes: [] }));
      const p = g.getAttribute("position");
      const n = g.getAttribute("normal");
      const uv = g.getAttribute("uv");
      const base = b.pos.length / 3;
      local.multiplyMatrices(inverse, mesh.matrixWorld);
      nm.getNormalMatrix(local);
      const c = m.color ?? new THREE.Color("#ffffff");
      const glow = basic ? c : m.emissive;
      const k = basic ? 1.15 : (m.emissiveIntensity ?? 0);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(local);
        b.pos.push(v.x, v.y, v.z);
        v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
        b.nor.push(v.x, v.y, v.z);
        if (isPlain) {
          b.col.push(basic ? 0 : c.r, basic ? 0 : c.g, basic ? 0 : c.b);
          // Clear-coated lacquer shows as a smoother, less metallic surface.
          b.fin.push(basic ? 1 : m.clearcoat ? Math.min(m.roughness, 0.18) : m.roughness, basic ? 0 : m.clearcoat ? m.metalness * 0.5 : m.metalness);
          b.glow.push((glow?.r ?? 0) * k, (glow?.g ?? 0) * k, (glow?.b ?? 0) * k);
        } else b.uv.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
      }
      const flip = local.determinant() < 0;
      const count = g.index ? g.index.count : p.count;
      for (let i = 0; i < count; i += 3) {
        const [a, d, e] = [0, 1, 2].map((q) => base + (g.index ? g.index.getX(i + q) : i + q)) as [number, number, number];
        b.idx.push(a, flip ? e : d, flip ? d : e);
      }
      b.meshes.push(mesh);
    }
    o.children.forEach(visit);
  };
  root.children.forEach(visit);

  const made: THREE.Mesh[] = [];
  const hidden: [THREE.Mesh, THREE.Material | THREE.Material[]][] = [];
  for (const b of buckets.values()) {
    if (b.meshes.length < 2) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(b.nor, 3));
    if (b.plain) {
      g.setAttribute("color", new THREE.Float32BufferAttribute(b.col, 3));
      g.setAttribute("aFinish", new THREE.Float32BufferAttribute(b.fin, 2));
      g.setAttribute("aGlow", new THREE.Float32BufferAttribute(b.glow, 3));
    } else g.setAttribute("uv", new THREE.Float32BufferAttribute(b.uv, 2));
    g.setIndex(b.idx);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, b.material);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = true;
    mesh.raycast = () => null;
    mesh.userData.live = true; // never baked again by an outer <Baked>
    for (const o of b.meshes) {
      hidden.push([o, o.material]);
      o.material = UNSEEN;
    }
    root.add(mesh);
    made.push(mesh);
  }
  return () => {
    for (const [o, m] of hidden) if (o.material === UNSEEN) o.material = m;
    for (const m of made) {
      m.removeFromParent();
      m.geometry.dispose();
    }
  };
}

export function Baked({ children, rebake, ...group }: { children: ReactNode; rebake?: unknown } & Omit<ThreeElements["group"], "children">) {
  const ref = useRef<THREE.Group>(null);
  useLayoutEffect(() => (ref.current ? bake(ref.current) : undefined), [rebake]);
  return <group ref={ref} {...group}>{children}</group>;
}

const here = new THREE.Vector3();
export function Near({ within, children, ...group }: { within: number; children: ReactNode } & Omit<ThreeElements["group"], "children">) {
  const ref = useRef<THREE.Group>(null);
  const tick = useRef(0);
  useFrame(({ camera }) => {
    const g = ref.current;
    if (!g || tick.current++ % 12) return;
    const d = g.getWorldPosition(here).distanceTo(camera.position);
    // A little slack both ways, so nothing flickers at the border.
    if (g.visible ? d > within + 1 : d < within) g.visible = !g.visible;
  });
  return <group ref={ref} {...group}>{children}</group>;
}
