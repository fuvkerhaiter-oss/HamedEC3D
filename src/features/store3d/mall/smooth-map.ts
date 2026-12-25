/**
 * The bands and lines laid into the marble come from a picture. Close to the feet one point of it covers several points
 * of the screen, and slanted edges turned into little stairs. There it is read with a smooth (cubic) curve instead.
 */
import type * as THREE from "three";

const READ = `
vec4 smoothTexel(sampler2D t, vec2 uv) {
  vec2 size = vec2(textureSize(t, 0));
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  float across = max(length(dx * size), length(dy * size));
  vec4 plain = textureGrad(t, uv, dx, dy);
  if (across > 1.9) return plain;
  vec2 p = uv * size - 0.5;
  vec2 f = fract(p);
  p -= f;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0;
  vec2 w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3;
  vec2 a = (p - 0.5 + w1 / g0) / size, b = (p + 1.5 + w3 / g1) / size;
  vec4 c = g0.y * (g0.x * textureLod(t, vec2(a.x, a.y) , 0.0) + g1.x * textureLod(t, vec2(b.x, a.y), 0.0))
         + g1.y * (g0.x * textureLod(t, vec2(a.x, b.y), 0.0) + g1.x * textureLod(t, vec2(b.x, b.y), 0.0));
  return mix(c, plain, smoothstep(1.0, 1.9, across));
}`;

/** Call after everything else that changes the material's program. */
export function smoothInlays(m: THREE.MeshStandardMaterial): void {
  const before = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (s, gl) => {
    before(s, gl);
    s.fragmentShader = s.fragmentShader
      .replace("#include <map_pars_fragment>", `#include <map_pars_fragment>\n${READ}`)
      .replace("#include <map_fragment>", "diffuseColor *= smoothTexel(map, vMapUv);");
  };
  m.customProgramCacheKey = () => "smooth-inlays";
}
