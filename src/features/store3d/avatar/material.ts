/** One material for every character: colour, gloss, metal and glow travel with the points (see sculpt.ts). */
import * as THREE from "three";

let shared: THREE.MeshStandardMaterial | null = null;
export function avatarMaterial(): THREE.MeshStandardMaterial {
  if (shared) return shared;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, shadowSide: THREE.BackSide, envMapIntensity: 1.1 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 aFinish;\nvarying vec3 vFinish;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFinish = aFinish;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vFinish;")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = vFinish.x;")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = vFinish.y;")
      .replace(
        "#include <emissivemap_fragment>",
        // Cloth and skin catch a little light along their edges; metal keeps some of its own colour where the room is dark.
        `#include <emissivemap_fragment>
float edge = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.2);
totalEmissiveRadiance += diffuseColor.rgb * (vFinish.z + 0.2 * vFinish.y + edge * 0.42 * smoothstep(0.3, 0.8, vFinish.x) * (1.0 - vFinish.y));`,
      );
  };
  m.customProgramCacheKey = () => "avatar";
  return (shared = m);
}
