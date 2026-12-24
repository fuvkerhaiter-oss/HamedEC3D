"use client";

/**
 * Everything on screen needs a small program on the graphics card. Built at the moment something is first drawn, they
 * stop the picture (15 seconds on a first visit, one after the other). Asked for ahead, the browser builds them side
 * by side in the background and the picture keeps moving.
 *
 * Two rules keep this working:
 * - the number of lights in the scene never changes (a different number means other programs for everything);
 * - new parts are hung up behind the scenes with <Backstage> and shown once their programs are there.
 */
import { useThree } from "@react-three/fiber";
import { useEffect, useRef, type ReactNode } from "react";
import * as THREE from "three";

/** After this the part is shown anyway; the browser then finishes the rest on the spot. */
const PATIENCE_MS = 20_000;

/**
 * Builds the programs for `what` as it will look in `scene`: on screen, and in reflections (drawn without tone
 * mapping). `onProgress`: share of all programs that are finished, 0–1.
 */
export async function compileAhead(gl: THREE.WebGLRenderer, what: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene, onProgress?: (done: number) => void): Promise<void> {
  const before = gl.getRenderTarget();
  const offscreen = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  try {
    for (const target of [null, offscreen]) {
      gl.setRenderTarget(target);
      gl.compile(what, camera, scene);
    }
  } finally {
    gl.setRenderTarget(before);
    offscreen.dispose();
  }
  const until = performance.now() + PATIENCE_MS;
  for (;;) {
    const programs = (gl.info.programs ?? []) as unknown as { isReady?: () => boolean }[];
    const done = programs.filter((p) => !p.isReady || p.isReady()).length;
    onProgress?.(programs.length ? done / programs.length : 1);
    if (done === programs.length || performance.now() > until) return;
    await new Promise((r) => setTimeout(r, 16));
  }
}

/** Hangs its contents up out of sight and shows them when they can be drawn without a stutter. No lights inside. */
export function Backstage({ children }: { children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    const g = ref.current;
    if (!g) return;
    let alive = true;
    compileAhead(gl, g, camera, scene)
      .catch(() => {})
      .then(() => {
        if (alive) g.visible = true;
      });
    return () => {
      alive = false;
    };
  }, [gl, scene, camera]);
  return <group ref={ref} visible={false}>{children}</group>;
}
