/**
 * Checks a 3D product model (.glb) before it is stored: a real glTF 2.0 file, self-contained (no links to other
 * sites), only features our viewer reads, and light enough for phones. Pure: works on the bytes, no 3D library.
 */
export const MAX_MODEL_BYTES = 4 * 1024 * 1024; // also the request limit of the hosting
export const MAX_MODEL_TRIANGLES = 100_000;
const MAX_IMAGES = 12;

export class ModelError extends Error {
  override name = "ModelError";
}

export interface ModelInfo {
  bytes: number;
  triangles: number;
  images: number;
}

/** Features that may be "required" by a file. Everything else would show up broken or not at all. */
const SUPPORTED = new Set([
  "EXT_texture_webp", "EXT_meshopt_compression", "KHR_mesh_quantization", "KHR_texture_transform", "KHR_materials_unlit", "KHR_materials_clearcoat", "KHR_materials_sheen",
  "KHR_materials_specular", "KHR_materials_ior", "KHR_materials_emissive_strength", "KHR_materials_transmission", "KHR_materials_volume", "KHR_materials_iridescence", "KHR_materials_anisotropy",
]);

type Gltf = {
  asset?: { version?: string };
  buffers?: { uri?: string; extensions?: Record<string, unknown> }[];
  images?: { uri?: string; mimeType?: string }[];
  meshes?: { primitives?: { indices?: number; mode?: number; attributes?: Record<string, number> }[] }[];
  accessors?: { count?: number }[];
  nodes?: { mesh?: number }[];
  extensionsRequired?: string[];
};

export function inspectGlb(data: Uint8Array): ModelInfo {
  if (data.byteLength > MAX_MODEL_BYTES) throw new ModelError(`The 3D file is larger than ${MAX_MODEL_BYTES / 1024 / 1024} MB`);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (data.byteLength < 28 || view.getUint32(0, true) !== 0x46546c67) throw new ModelError("This is not a GLB file");
  if (view.getUint32(4, true) !== 2) throw new ModelError("Only glTF 2.0 files work");
  if (view.getUint32(8, true) !== data.byteLength) throw new ModelError("The 3D file is incomplete");
  const jsonLength = view.getUint32(12, true);
  if (view.getUint32(16, true) !== 0x4e4f534a || 20 + jsonLength > data.byteLength) throw new ModelError("The 3D file is damaged");
  let g: Gltf;
  try {
    g = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(data.subarray(20, 20 + jsonLength))) as Gltf;
  } catch {
    throw new ModelError("The 3D file is damaged");
  }
  if (!g || typeof g !== "object" || !g.asset?.version?.startsWith("2.")) throw new ModelError("Only glTF 2.0 files work");
  if ([...(g.buffers ?? []), ...(g.images ?? [])].some((x) => x.uri !== undefined)) throw new ModelError("The 3D file points to other files. Export it as one GLB with everything inside");
  const unknown = (g.extensionsRequired ?? []).filter((x) => !SUPPORTED.has(x));
  if (unknown.length) throw new ModelError(`The 3D file needs something our viewer can't read (${unknown.slice(0, 3).join(", ").slice(0, 120)})`);
  const images = g.images ?? [];
  if (images.length > MAX_IMAGES) throw new ModelError(`The 3D file has ${images.length} pictures; ${MAX_IMAGES} is the most`);
  if (images.some((i) => !["image/png", "image/jpeg", "image/webp"].includes(i.mimeType ?? ""))) throw new ModelError("The 3D file has a picture type our viewer can't read");

  // Counted per place a mesh is used, which is what the graphics card draws.
  const perMesh = (g.meshes ?? []).map((m) =>
    (m.primitives ?? []).reduce((sum, p) => {
      const n = g.accessors?.[p.indices ?? p.attributes?.POSITION ?? -1]?.count ?? 0;
      const mode = p.mode ?? 4;
      return sum + (mode === 4 ? Math.floor(n / 3) : mode > 4 ? Math.max(0, n - 2) : 0);
    }, 0),
  );
  const triangles = (g.nodes ?? []).reduce((sum, n) => sum + (n.mesh === undefined ? 0 : (perMesh[n.mesh] ?? 0)), 0);
  if (!Number.isSafeInteger(triangles) || triangles < 1) throw new ModelError("There is no 3D shape in this file");
  if (triangles > MAX_MODEL_TRIANGLES) throw new ModelError(`The 3D shape has ${triangles.toLocaleString("en")} triangles; ${MAX_MODEL_TRIANGLES.toLocaleString("en")} is the most`);
  return { bytes: data.byteLength, triangles, images: images.length };
}
