"use client";

/**
 * Neon around every shop door and the marquee bulbs around every sign of an avenue, in one draw call. The effect a
 * tenant picked (steady, breathe, chase, rainbow; lib/rentals/door-style) runs in the shader from the clock.
 */
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { levelScale, type DoorEffect, type DoorStyle } from "@/lib/rentals/door-style";
import { unitFrame } from "../env/shop-interior";
import { SHOP_DOOR, type ShopUnit } from "../env/shops";
import { SIGN, roundedRect } from "./kit";
import { SIGN_Y } from "./shop-kit";

const EFFECT: Record<DoorEffect, number> = { off: 0, steady: 1, breathe: 2, chase: 3, rainbow: 4 };
const MARQUEE = 5;
const clock = { value: 0 };

function lightMaterial(): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ toneMapped: false });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = clock;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aLight;\nuniform float uTime;\nvarying vec3 vLight;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float t = uTime + aLight.w;
        float fx = aLight.y;
        float lv = 1.0;
        if (fx < 0.5) lv = 0.0;
        else if (fx > 1.5 && fx < 2.5) lv = 0.62 + 0.38 * sin(6.2831853 * t / 3.2);
        else if (fx > 2.5 && fx < 3.5) lv = 0.18 + 0.82 * exp(-mod(aLight.x - t * 0.32, 0.5) * 18.0);
        else if (fx > 4.5) lv = mod(aLight.x + floor(t * 6.0), 3.0) < 0.5 ? 1.5 : 0.34;
        vLight = vec3(lv * aLight.z, fract(aLight.x - t * 0.12), step(3.5, fx) * step(fx, 4.5));`,
      );
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLight;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        vec3 rainbow = clamp(abs(mod(vLight.y * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, rainbow, vLight.z) * max(0.1, vLight.x * 1.35);`,
      );
  };
  m.customProgramCacheKey = () => "mall-lights";
  return m;
}

export function ShopLights({ units, styleOf }: { units: readonly ShopUnit[]; styleOf: (u: ShopUnit) => DoorStyle }) {
  const mesh = useMemo(() => {
    const W = SHOP_DOOR.width / 2 + 0.14;
    const H = SHOP_DOOR.height + 0.1;
    // Door outline: up the left post, across, down the right one.
    const path: [number, number, number, number][] = []; // x, y, sx, sy
    const STEP = 0.24;
    const up = Math.round(H / STEP);
    const across = Math.round((2 * W) / STEP);
    for (let i = 0; i < up; i++) path.push([-W, ((i + 0.5) * H) / up, 0.05, H / up]);
    for (let i = 0; i < across; i++) path.push([-W + ((i + 0.5) * 2 * W) / across, H, (2 * W) / across, 0.05]);
    for (let i = 0; i < up; i++) path.push([W, H - ((i + 0.5) * H) / up, 0.05, H / up]);
    const bulbs = roundedRect(SIGN.w + 0.13, SIGN.h + 0.13, SIGN.r + 0.06).getSpacedPoints(54).slice(0, 54);
    const n = units.length * (path.length + bulbs.length);
    const g = new THREE.BoxGeometry(1, 1, 1);
    const light = new Float32Array(n * 4);
    const im = new THREE.InstancedMesh(g, lightMaterial(), n);
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    let i = 0;
    units.forEach((u, k) => {
      const f = unitFrame(u);
      const frame = new THREE.Matrix4().makeRotationY(f.rotationY).setPosition(...f.position);
      const style = styleOf(u);
      const level = levelScale(style.level);
      path.forEach(([x, y, sx, sy], j) => {
        im.setMatrixAt(i, m.makeScale(sx, sy, 0.04).setPosition(x, y, 0.17).premultiply(frame));
        im.setColorAt(i, c.set(style.light));
        light.set([j / path.length, EFFECT[style.effect], level, k * 1.37], i * 4);
        i++;
      });
      bulbs.forEach((p, j) => {
        im.setMatrixAt(i, m.makeScale(0.085, 0.085, 0.07).setPosition(p.x, p.y + SIGN_Y, 0.22).premultiply(frame));
        im.setColorAt(i, c.set("#fff0b8"));
        light.set([j, MARQUEE, 1, k * 0.7], i * 4);
        i++;
      });
    });
    g.setAttribute("aLight", new THREE.InstancedBufferAttribute(light, 4));
    im.computeBoundingSphere();
    return im;
  }, [units, styleOf]);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    },
    [mesh],
  );
  useFrame(({ clock: c }) => {
    clock.value = c.elapsedTime % 3600;
  });
  return <primitive object={mesh} />;
}
