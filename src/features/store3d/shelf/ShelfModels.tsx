"use client";
/** Products with a real 3D model stand on the shelf as that model once the shopper is near; photo boxes otherwise. */
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Suspense, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Backstage } from "../Backstage";
import type { ShelfRun } from "../layout";
import { HIDE_AT, modelSpots, shelfScale, SHELF_TRIANGLES, SHOW_AT } from "./shelf-models";

/** True while the camera is near one of the runs (checked twice a second). */
export function useNearShelf(runs: readonly ShelfRun[] | undefined, active: boolean): boolean {
  const [near, setNear] = useState(false);
  const wait = useRef(((runs?.[0]?.position[0] ?? 0) & 7) * 0.06); // products don't all check in the same frame
  useFrame(({ camera }, dt) => {
    if (!active || !runs || (wait.current -= dt) > 0) return;
    wait.current = 0.5;
    const limit = near ? HIDE_AT : SHOW_AT;
    let is = false;
    for (const r of runs) {
      const dx = r.position[0] - camera.position.x;
      const dz = r.position[2] - camera.position.z;
      if (dx * dx + dz * dz < limit * limit) {
        is = true;
        break;
      }
    }
    if (is !== near) setNear(is);
  });
  return active && near;
}

export function ShelfModels(props: { url: string; heightM: number; runs: readonly ShelfRun[]; lowPower: boolean; highlighted: boolean; onReady: (ready: boolean) => void }) {
  return <Suspense fallback={null}><Backstage><Models {...props} /></Backstage></Suspense>;
}

function Models({ url, heightM, runs, lowPower, highlighted, onReady }: Parameters<typeof ShelfModels>[0]) {
  const { scene } = useGLTF(url);
  const { parts, matrices } = useMemo(() => {
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(scene);
    const size = box.getSize(new THREE.Vector3());
    const mid = box.getCenter(new THREE.Vector3());
    const k = shelfScale(size, heightM, runs);
    const parts: { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial; local: THREE.Matrix4 }[] = [];
    let triangles = 0;
    const settle = new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-mid.x, -box.min.y, -mid.z));
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      triangles += (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute("position").count) / 3;
      parts.push({ geometry: m.geometry, material: (m.material as THREE.MeshStandardMaterial).clone(), local: settle.clone().multiply(m.matrixWorld) });
    });
    const spots = modelSpots(runs, size.x * k, size.z * k, triangles, lowPower ? SHELF_TRIANGLES.lowPower : SHELF_TRIANGLES.desktop);
    const up = new THREE.Vector3(0, 1, 0);
    const matrices = spots.map((s) => {
      const r = runs[s.run]!;
      return new THREE.Matrix4().makeRotationAxis(up, r.rotationY).setPosition(...r.position).multiply(new THREE.Matrix4().makeTranslation(s.along, 0, -s.into));
    });
    return { parts, matrices };
  }, [scene, heightM, runs, lowPower]);

  useLayoutEffect(() => {
    onReady(true);
    return () => {
      onReady(false);
      parts.forEach((p) => p.material.dispose());
    };
  }, [parts, onReady]);
  useLayoutEffect(() => {
    parts.forEach((p) => glow(p.material, highlighted));
  }, [parts, highlighted]);
  return <>{parts.map((p, i) => <Part key={i} part={p} matrices={matrices} />)}</>;
}

function glow(m: THREE.MeshStandardMaterial, on: boolean) {
  if (!m.emissive) return;
  m.emissive.set(on ? "#f7c416" : "#000000");
  m.emissiveIntensity = on ? 0.28 : 0;
}

function Part({ part, matrices }: { part: { geometry: THREE.BufferGeometry; material: THREE.Material; local: THREE.Matrix4 }; matrices: THREE.Matrix4[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    matrices.forEach((at, i) => mesh.setMatrixAt(i, m.multiplyMatrices(at, part.local)));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [part, matrices]);
  // The geometry belongs to the shared model (the viewer uses it too). The invisible boxes behind it catch the crosshair.
  return <instancedMesh ref={ref} args={[part.geometry, part.material, matrices.length]} castShadow receiveShadow dispose={null} raycast={() => null} />;
}
