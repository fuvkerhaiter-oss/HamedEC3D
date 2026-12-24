/**
 * Real-looking surfaces for the building kit: oak, limestone, brushed metal, canvas, plaster, terrazzo, bark, soil and
 * peg board, in one texture array (colour + height, made by scripts/assets/mall-textures.mjs). Each piece says which
 * one it is made of; the shader maps it in metres on every side, with the grain along the piece's longest edge, and
 * uses the height for fine relief. Boxes and cylinders also get softly rounded edges that catch the light.
 */
import * as THREE from "three";

/** Order of the squares in public/images/mall/surfaces.webp. */
export const SURFACES = ["paint", "wood", "stone", "metal", "fabric", "plaster", "terrazzo", "bark", "soil", "peg"] as const;
export type SurfaceId = (typeof SURFACES)[number];

/** Metres covered by one repeat, relief depth (m), and how much the height changes the gloss. */
const PROPS: Record<SurfaceId, { size: number; relief: number; gloss: number }> = {
  paint: { size: 0.6, relief: 0.0004, gloss: 0.12 },
  wood: { size: 1.3, relief: 0.0009, gloss: 0.3 },
  stone: { size: 1.5, relief: 0.0022, gloss: 0.25 },
  metal: { size: 0.7, relief: 0.00025, gloss: 0.35 },
  fabric: { size: 0.32, relief: 0.0012, gloss: 0.1 },
  plaster: { size: 2.2, relief: 0.0016, gloss: 0.15 },
  terrazzo: { size: 1.1, relief: 0.0001, gloss: 0.1 },
  bark: { size: 0.9, relief: 0.02, gloss: 0.1 },
  soil: { size: 0.7, relief: 0.02, gloss: 0.1 },
  peg: { size: 0.8, relief: 0.0025, gloss: 0 },
};

const cache = new Map<string, THREE.MeshStandardMaterial>();
let hall: THREE.Texture | null = null;
const N = SURFACES.length;
/** Until the pictures have loaded: plain white, flat. */
function blank(): THREE.DataArrayTexture {
  const d = new Uint8Array(N * 4);
  for (let i = 0; i < N; i++) d.set([255, 255, 255, 128], i * 4);
  const t = new THREE.DataArrayTexture(d, 1, 1, N);
  t.needsUpdate = true;
  return t;
}
const uniforms = {
  kitMap: { value: null as THREE.DataArrayTexture | null },
  kitProps: { value: SURFACES.map((s) => new THREE.Vector3(1 / PROPS[s].size, PROPS[s].relief, PROPS[s].gloss)) },
};

/** The hall that brass, lacquer and glass mirror (see reflection.ts). */
export function setKitEnvironment(env: THREE.Texture | null) {
  hall = env;
  for (const m of cache.values()) if (m.envMap !== env) {
    m.envMap = env;
    m.needsUpdate = true;
  }
}

let loading: Promise<void> | null = null;
/** Loads the surface pictures once (~0.8 MB; phones use them at half size). */
export function loadSurfaces(lowPower: boolean): Promise<void> {
  loading ??= (async () => {
    const L = new THREE.ImageLoader();
    const [col, hgt] = await Promise.all([L.loadAsync("/images/mall/surfaces.webp"), L.loadAsync("/images/mall/surfaces-height.webp")]);
    const S = lowPower ? 256 : 512;
    const c = document.createElement("canvas");
    c.width = S;
    c.height = S * N;
    const g = c.getContext("2d", { willReadFrequently: true });
    if (!g) return;
    g.drawImage(col, 0, 0, S, S * N);
    const px = g.getImageData(0, 0, S, S * N).data;
    g.drawImage(hgt, 0, 0, S, S * N);
    const h = g.getImageData(0, 0, S, S * N).data;
    for (let i = 0; i < px.length; i += 4) px[i + 3] = h[i]!;
    const t = new THREE.DataArrayTexture(new Uint8Array(px.buffer), S, S, N);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = lowPower ? 2 : 8;
    t.needsUpdate = true;
    uniforms.kitMap.value?.dispose();
    uniforms.kitMap.value = t;
  })().catch(() => {
    loading = null; // offline or blocked: plain colours stay, the next visit tries again
  });
  return loading;
}

export type KitShading = "box" | "round" | "free";

/**
 * One material per edge style: "box" (all edges rounded), "round" (cylinder with rounded rims), "free" (as modelled);
 * plus see-through versions for window panes.
 */
export function kitMaterial(shading: KitShading = "free", glass = false): THREE.MeshStandardMaterial {
  const key = `${shading}:${glass}`;
  const have = cache.get(key);
  if (have) return have;
  uniforms.kitMap.value ??= blank();
  const m = new THREE.MeshStandardMaterial({ color: "#ffffff", envMap: hall, envMapIntensity: glass ? 1.1 : 0.62, transparent: glass, opacity: glass ? 0.1 : 1, depthWrite: !glass });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute vec3 aSurf;
        attribute vec3 aTex;
        varying vec3 vSurf;
        varying vec3 vKitP;
        varying vec3 vKitN;
        varying vec3 vKitS;
        varying vec2 vKitT;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vec3 kitSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        ${
          shading === "free"
            ? ""
            : `float kitR = min(aTex.z, 0.24 * min(kitSize.x, min(kitSize.y, kitSize.z)));
        vec3 kitDir = ${shading === "box" ? "sign(position)" : "vec3(normalize(position.xz + vec2(1e-5)), sign(position.y)).xzy"};
        transformed -= kitDir * (kitR / kitSize) * (${shading === "box" ? "1.0 - abs(normal)" : "abs(normal.y) > 0.5 ? vec3(1.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0)"});`
        }
        vSurf = aSurf;
        vKitT = aTex.xy;
        vKitS = kitSize;
        vKitN = normal;
        vKitP = transformed * kitSize + fract(aTex.y * vec3(1.0, 7.31, 3.77)) * 3.0;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform sampler2DArray kitMap;
        uniform vec3 kitProps[${N}];
        varying vec3 vSurf;
        varying vec3 vKitP;
        varying vec3 vKitN;
        varying vec3 vKitS;
        varying vec2 vKitT;
        vec2 kitPick(vec3 v, vec3 n) {
          bool sw; vec2 r;
          if (n.x > n.y && n.x > n.z) { r = v.zy; sw = vKitS.y > vKitS.z; }
          else if (n.y > n.z) { r = v.xz; sw = vKitS.z > vKitS.x; }
          else { r = v.xy; sw = vKitS.y > vKitS.x; }
          return sw ? r.yx : r;
        }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        int kitLayer = int(vKitT.x + 0.5);
        vec3 kitK = kitProps[kitLayer];
        vec3 kitAN = abs(vKitN);
        vec2 kitUv = kitPick(vKitP, kitAN) * kitK.x;
        vec2 kitDx = kitPick(dFdx(vKitP), kitAN) * kitK.x;
        vec2 kitDy = kitPick(dFdy(vKitP), kitAN) * kitK.x;
        vec4 kitTex = textureGrad(kitMap, vec3(kitUv, vKitT.x), kitDx, kitDy);
        ${glass ? "" : "diffuseColor.rgb *= kitTex.rgb;"}`,
      )
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = clamp(vSurf.y + (0.5 - kitTex.a) * kitK.z, 0.03, 1.0);")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = vSurf.z;")
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        #ifndef KIT_FLAT
        float kitFar = max(length(kitDx), length(kitDy));
        float kitAmp = kitK.y * clamp(1.15 - kitFar * 60.0, 0.0, 1.0);
        if (kitAmp > 0.0) {
          float hx = textureGrad(kitMap, vec3(kitUv + kitDx, vKitT.x), kitDx, kitDy).a - kitTex.a;
          float hy = textureGrad(kitMap, vec3(kitUv + kitDy, vKitT.x), kitDx, kitDy).a - kitTex.a;
          vec3 sx = -dFdx(vViewPosition), sy = -dFdy(vViewPosition);
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1);
          vec3 bent = abs(det) * normal - sign(det) * kitAmp * (hx * r1 + hy * r2);
          float bl = dot(bent, bent);
          if (bl > 1e-30) normal = bent / sqrt(bl); // seen exactly edge-on there is no slope to work out
        }
        #endif`,
      )
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vSurf.x;");
    // Window panes: nearly invisible straight on, mirror-like at a grazing angle.
    if (glass)
      s.fragmentShader = s.fragmentShader.replace(
        "#include <opaque_fragment>",
        "diffuseColor.a = mix(diffuseColor.a, 0.62, pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0));\n#include <opaque_fragment>",
      );
  };
  if (glass) m.defines = { ...m.defines, KIT_FLAT: "" };
  m.customProgramCacheKey = () => `mall-kit:${key}`;
  cache.set(key, m);
  return m;
}
