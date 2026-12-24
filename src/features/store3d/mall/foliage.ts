/**
 * Real leaves: twigs of oak, ficus, ivy and flowers (and palm fronds) as cut-out cards, thousands of them in one draw
 * call per kind. Each card is lit as part of the plant's round shape, so crowns look full and soft instead of like
 * paper, gets darker towards the inside, and sways a little.
 */
import * as THREE from "three";

export type Leaf = "oak" | "ficus" | "ivy" | "flower";
const CELL: Record<Leaf, readonly [number, number]> = { oak: [0, 0.5], ficus: [0.5, 0.5], ivy: [0, 0], flower: [0.5, 0] };

const M = new THREE.Matrix4();
const UP = new THREE.Vector3();
const SIDE = new THREE.Vector3();
const FACE = new THREE.Vector3();
const TMP = new THREE.Vector3();
const COL = new THREE.Color();
const time = { value: 0 };
export const setFoliageTime = (t: number) => {
  time.value = t % 3600;
};

/** Square card standing on its stem (0,0), cupped a little; `long` = palm frond bending down along its length. */
function cardGeometry(long: boolean): THREE.BufferGeometry {
  const g = long ? new THREE.PlaneGeometry(1, 1, 2, 9) : new THREE.PlaneGeometry(1, 1, 2, 2);
  g.translate(0, 0.5, 0);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    if (long) {
      const a = y * 1.5; // bends along a quarter circle
      p.setXYZ(i, x * 0.34, Math.sin(a) / 1.5, (Math.cos(a) - 1) / 1.5 - Math.abs(x) * 0.16);
    } else p.setZ(i, -(x * x * 0.5 + (y - 0.4) * (y - 0.4) * 0.25));
  }
  return g;
}

export class Foliage {
  private m: number[] = [];
  private c: number[] = [];
  private n: number[] = [];
  private cell: number[] = [];

  constructor(private readonly long = false) {}
  get empty() {
    return this.m.length === 0;
  }

  /**
   * One card: stem position, size, the way it grows (`ux,uy,uz`), the way it is lit (`nx,ny,nz`, usually away from the
   * middle of the plant), a turn around its own stem, colour and brightness.
   */
  add(leaf: Leaf, x: number, y: number, z: number, size: number, up: readonly [number, number, number], lit: readonly [number, number, number], turn: number, tint: THREE.ColorRepresentation = "#ffffff", k = 1): this {
    UP.set(...up).normalize();
    FACE.set(...lit).normalize();
    // Face as much towards `lit` as growing along `up` allows, then turn around the stem.
    SIDE.crossVectors(UP, FACE);
    if (SIDE.lengthSq() < 1e-4) SIDE.crossVectors(UP, TMP.set(1, 0, 0.3));
    SIDE.normalize().applyAxisAngle(UP, turn);
    TMP.crossVectors(SIDE, UP);
    M.makeBasis(SIDE, UP, TMP).scale(TMP.set(size, size, size)).setPosition(x, y, z);
    this.m.push(...M.elements);
    COL.set(tint).multiplyScalar(k);
    this.c.push(COL.r, COL.g, COL.b);
    this.n.push(FACE.x, FACE.y, FACE.z);
    this.cell.push(...CELL[leaf]);
    return this;
  }

  mesh(material: THREE.Material, depth: THREE.Material): THREE.InstancedMesh {
    const n = this.c.length / 3;
    const g = cardGeometry(this.long);
    g.setAttribute("aLit", new THREE.InstancedBufferAttribute(new Float32Array(this.n), 3));
    g.setAttribute("aCell", new THREE.InstancedBufferAttribute(new Float32Array(this.cell), 2));
    const im = new THREE.InstancedMesh(g, material, n);
    (im.instanceMatrix.array as Float32Array).set(this.m);
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.c), 3);
    im.castShadow = true;
    im.receiveShadow = true;
    im.customDepthMaterial = depth;
    im.computeBoundingSphere();
    return im;
  }
}

/** Leaf material + the matching shadow material (`cells` = the 2 × 2 leaf sheet, otherwise one whole picture). */
export function foliageMaterials(map: THREE.Texture, cells: boolean): { leaf: THREE.MeshStandardMaterial; depth: THREE.MeshDepthMaterial } {
  const uv = cells ? "vMapUv = aCell + (vec2(0.004) + uv * 0.992) * 0.5;" : "vMapUv = uv;";
  const leaf = new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.42, roughness: 0.62, envMapIntensity: 0.55 });
  leaf.onBeforeCompile = (s) => {
    s.uniforms.uTime = time;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aLit;\nattribute vec2 aCell;\nuniform float uTime;")
      .replace("#include <uv_vertex>", `#include <uv_vertex>\n${uv}`)
      .replace("#include <defaultnormal_vertex>", "vec3 transformedNormal = normalMatrix * normalize(aLit + mat3(instanceMatrix) * normal * 0.35);")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nfloat sway = uTime * 1.1 + instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 1.3;\ntransformed.x += sin(sway) * 0.022 * position.y;\ntransformed.z += cos(sway * 0.8) * 0.022 * position.y;",
      );
    s.fragmentShader = s.fragmentShader
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal);")
      // Light shining through the leaves.
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * diffuseColor.rgb * 0.42;");
  };
  leaf.customProgramCacheKey = () => `mall-leaf:${cells}`;
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.5, side: THREE.DoubleSide });
  depth.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aCell;").replace("#include <uv_vertex>", `#include <uv_vertex>\n${uv}`);
  };
  depth.customProgramCacheKey = () => `mall-leaf-depth:${cells}`;
  return { leaf, depth };
}
