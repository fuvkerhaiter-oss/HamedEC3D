/**
 * Makes any product GLB ready for the web, in the admin's browser: bakes it to a plain standing object, lowers the
 * number of triangles and the picture sizes, and writes one small self-contained GLB. The server checks the result
 * again (lib/media/glb.ts). Loaded only when a file is picked.
 */
import * as THREE from "three";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { MeshoptSimplifier } from "three/addons/libs/meshopt_simplifier.module.js";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { MAX_MODEL_BYTES, MAX_MODEL_TRIANGLES } from "@/lib/media/glb";

export const MAX_SOURCE_MODEL_BYTES = 80 * 1024 * 1024;
const TARGET_TRIANGLES = 40_000;
const KEEP = ["position", "normal", "uv", "color"];
const MAPS = ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap", "emissiveMap", "alphaMap"] as const;

export interface PreparedModel {
  file: Blob;
  trianglesBefore: number;
  triangles: number;
  /** Size in the file's own unit (metres in a correct file). */
  size: { x: number; y: number; z: number };
}

const count = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute("position").count) / 3;

function simplify(g: THREE.BufferGeometry, ratio: number): THREE.BufferGeometry {
  const src = g.index ? g : mergeVertices(g);
  const pos = src.getAttribute("position");
  const xyz = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) xyz.set([pos.getX(i), pos.getY(i), pos.getZ(i)], i * 3);
  const index = Uint32Array.from(src.index!.array);
  const target = Math.max(3, Math.floor((index.length * ratio) / 3) * 3);
  const [out] = MeshoptSimplifier.simplify(index, xyz, 3, target, 0.03);
  // Keep only the points that are still used.
  const remap = new Map<number, number>();
  const next = new Uint32Array(out.length);
  out.forEach((v, i) => {
    let n = remap.get(v);
    if (n === undefined) remap.set(v, (n = remap.size));
    next[i] = n;
  });
  const small = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(src.attributes)) {
    const data = new Float32Array(remap.size * a.itemSize);
    for (const [from, to] of remap) for (let c = 0; c < a.itemSize; c++) data[to * a.itemSize + c] = a.getComponent(from, c);
    small.setAttribute(name, new THREE.BufferAttribute(data, a.itemSize));
  }
  small.setIndex(new THREE.BufferAttribute(next, 1));
  return small;
}

/** World-space copy with plain float attributes (quantized files keep their exact shape). */
function bake(mesh: THREE.Mesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const name of KEEP) {
    const a = mesh.geometry.getAttribute(name);
    if (!a) continue;
    const size = name === "color" ? 3 : a.itemSize;
    const data = new Float32Array(a.count * size);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < size; c++) data[i * size + c] = a.getComponent(i, c);
    g.setAttribute(name, new THREE.BufferAttribute(data, size));
  }
  if (mesh.geometry.index) g.setIndex(new THREE.BufferAttribute(Uint32Array.from(mesh.geometry.index.array), 1));
  if (!g.getAttribute("normal")) g.computeVertexNormals();
  g.applyMatrix4(mesh.matrixWorld);
  if (mesh.matrixWorld.determinant() < 0 && g.index) {
    const ix = g.index.array; // mirrored part: keep its outside outside
    for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1]!, ix[i]!];
  }
  return g;
}

/** Plain standard material: no see-through refraction (each such object would draw the whole store twice). */
function plain(m: THREE.Material): THREE.MeshStandardMaterial {
  const s = m as THREE.MeshPhysicalMaterial;
  const out = new THREE.MeshStandardMaterial({
    name: m.name, color: s.color ?? "#ffffff", roughness: s.roughness ?? 0.7, metalness: s.metalness ?? 0, map: s.map ?? null, normalMap: s.normalMap ?? null, normalScale: s.normalScale,
    roughnessMap: s.roughnessMap ?? null, metalnessMap: s.metalnessMap ?? null, aoMap: s.aoMap ?? null, emissive: s.emissive ?? "#000000", emissiveMap: s.emissiveMap ?? null, emissiveIntensity: s.emissiveIntensity ?? 1,
    vertexColors: m.vertexColors, side: m.side, transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest, alphaMap: s.alphaMap ?? null,
  });
  if (s.transmission > 0) Object.assign(out, { transparent: true, opacity: Math.min(out.opacity, 0.35) });
  return out;
}

export async function prepareModel(source: File): Promise<PreparedModel> {
  if (!/\.glb$/i.test(source.name)) throw new Error("Pick a .glb file (GLB, one file with everything inside)");
  if (source.size > MAX_SOURCE_MODEL_BYTES) throw new Error(`The file is larger than ${MAX_SOURCE_MODEL_BYTES / 1024 / 1024} MB`);
  const draco = new DRACOLoader().setDecoderPath("https://www.gstatic.com/draco/versioned/decoders/1.5.5/");
  const loader = new GLTFLoader().setDRACOLoader(draco);
  loader.setMeshoptDecoder(MeshoptDecoder);
  const [gltf] = await Promise.all([
    loader.parseAsync(await source.arrayBuffer(), "").catch(() => {
      throw new Error("This 3D file can't be read. Export it again as GLB (glTF 2.0), without KTX2 pictures");
    }),
    MeshoptSimplifier.ready,
  ]);
  draco.dispose();
  gltf.scene.updateMatrixWorld(true);

  const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible || !mesh.geometry.getAttribute("position")) return;
    const g = bake(mesh);
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    byMaterial.set(mats[0]!, [...(byMaterial.get(mats[0]!) ?? []), g]);
  });
  if (!byMaterial.size) throw new Error("There is no 3D shape in this file");

  let trianglesBefore = 0;
  for (const list of byMaterial.values()) for (const g of list) trianglesBefore += count(g);
  const ratio = TARGET_TRIANGLES / trianglesBefore;
  const root = new THREE.Group();
  root.name = "product";
  let triangles = 0;
  for (const [material, list] of byMaterial) {
    const mat = plain(material);
    // One part per material = fewest draw calls. Parts with different data stay apart.
    const parts = list.length > 1 ? (() => {
      const same = list.every((g) => !!g.index === !!list[0]!.index && Object.keys(g.attributes).join() === Object.keys(list[0]!.attributes).join());
      const one = same ? mergeGeometries(list) : null;
      return one ? [one] : list;
    })() : list;
    for (const g of parts) {
      const small = ratio < 1 ? simplify(g, ratio) : g;
      triangles += count(small);
      root.add(new THREE.Mesh(small, mat));
    }
  }
  triangles = Math.round(triangles);
  if (triangles > MAX_MODEL_TRIANGLES) throw new Error(`The shape is too detailed (${triangles.toLocaleString("en")} triangles after simplifying). Ask for a "web" or "low poly" version`);

  // Stands on the ground, centred: every viewer and shelf can place it the same way.
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  if (!(size.y > 0)) throw new Error("This 3D shape has no height");
  const mid = box.getCenter(new THREE.Vector3());
  root.children.forEach((c) => (c as THREE.Mesh).geometry.translate(-mid.x, -box.min.y, -mid.z));

  root.traverse((o) => {
    const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (mat) for (const k of MAPS) if (mat[k]) mat[k]!.userData.mimeType = "image/webp";
  });
  for (const edge of [1024, 512]) {
    const out = (await new GLTFExporter().parseAsync(root, { binary: true, maxTextureSize: edge })) as ArrayBuffer;
    if (out.byteLength <= MAX_MODEL_BYTES) return { file: new Blob([out], { type: "model/gltf-binary" }), trianglesBefore: Math.round(trianglesBefore), triangles, size: { x: size.x, y: size.y, z: size.z } };
  }
  throw new Error("This model is still too heavy for phones after shrinking it. Ask for a \"web\" version (under 4 MB)");
}
