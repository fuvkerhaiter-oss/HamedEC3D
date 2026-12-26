"use client";

/** The way to the pin in the 3D view: arrows gliding along the floor and a tall pin at the destination. */
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { MALL_FLOOR_Y } from "../env/mall";
import { useStoreUi } from "../ui-store";
import { progress, type Point } from "./nav";
import { useRoute } from "./route-store";

const N = 22;
const GAP = 1.15; // m between arrows
const ARRIVED = 1.7; // m
const LOST = 3.2; // m off the way before it's worked out again

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const P = new THREE.Vector3();
const S = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function arrowGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0.34);
  s.lineTo(0.4, -0.06);
  s.lineTo(0.4, -0.3);
  s.lineTo(0, 0.1);
  s.lineTo(-0.4, -0.3);
  s.lineTo(-0.4, -0.06);
  s.closePath();
  return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2); // points along −z
}

/** Goldie's paw prints instead of arrows: heel and four toes, pointing along −z. */
function pawGeometry(): THREE.BufferGeometry {
  const oval = (x: number, y: number, rx: number, ry: number, turn: number) => new THREE.Shape().absellipse(x, y, rx, ry, 0, Math.PI * 2, false, turn);
  return new THREE.ShapeGeometry([oval(0, -0.13, 0.19, 0.15, 0), oval(-0.23, 0.06, 0.065, 0.1, 0.4), oval(-0.09, 0.2, 0.07, 0.11, 0.12), oval(0.09, 0.2, 0.07, 0.11, -0.12), oval(0.23, 0.06, 0.065, 0.1, -0.4)], 10).rotateX(-Math.PI / 2);
}

/** Fills `out` with the point `d` metres further along the route from (seg, t); returns the heading, or null past its end. */
function along(p: readonly Point[], seg: number, t: number, d: number, out: THREE.Vector3): number | null {
  let left = d;
  for (let i = seg; i < p.length - 1; i++) {
    const [ax, az] = p[i]!;
    const [bx, bz] = p[i + 1]!;
    const len = Math.hypot(bx - ax, bz - az);
    const from = i === seg ? t * len : 0;
    if (from + left <= len) {
      const k = len ? (from + left) / len : 0;
      out.set(ax + (bx - ax) * k, 0, az + (bz - az) * k);
      return Math.atan2(-(bx - ax), -(bz - az));
    }
    left -= len - from;
  }
  return null;
}

export function RouteGuide({ paws = false }: { paws?: boolean }) {
  const dest = useRoute((s) => s.dest);
  const arrows = useRef<THREE.InstancedMesh>(null);
  const pin = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const wait = useRef(0);
  const at = useRef({ off: 0, left: 0, seg: 0, t: 0 });
  const geo = useMemo(() => (paws ? pawGeometry() : arrowGeometry()), [paws]);
  useEffect(() => () => geo.dispose(), [geo]);

  useFrame(({ camera, clock }, dt) => {
    const { route, dest: goal, again, setLeft, clear } = useRoute.getState();
    if (!route || !goal) return;
    const { x, z } = camera.position;
    wait.current -= dt;
    if (wait.current <= 0) {
      wait.current = 0.2;
      at.current = progress(route.points, x, z);
      if (Math.hypot(goal.x - x, goal.z - z) < ARRIVED) {
        const { onArrive } = useRoute.getState();
        clear();
        if (onArrive) onArrive();
        else useStoreUi.getState().showToast(`You have arrived: ${goal.name}`);
        return;
      }
      if (at.current.off > LOST) {
        again();
        return;
      }
      setLeft(Math.round(at.current.left));
    }
    const im = arrows.current;
    if (im) {
      const shift = (clock.elapsedTime * 1.5) % GAP;
      const step = Math.floor((clock.elapsedTime * 1.5) / GAP);
      for (let i = 0; i < N; i++) {
        const d = 1.6 + i * GAP + shift;
        const yaw = along(route.points, at.current.seg, at.current.t, d, P);
        // Grow in close by, shrink away in the distance.
        const k = yaw === null ? 0 : Math.min(1, (d - 1.6) / 0.8, (1.6 + N * GAP - d) / 4);
        // Left paw, right paw: a print keeps its side while it glides on.
        if (paws && yaw !== null) {
          const side = (i - step) % 2 ? 0.2 : -0.2;
          P.x += Math.cos(yaw) * side;
          P.z -= Math.sin(yaw) * side;
        }
        P.y = MALL_FLOOR_Y + 0.03;
        im.setMatrixAt(i, M.compose(P, Q.setFromAxisAngle(UP, yaw ?? 0), S.setScalar(Math.max(0.0001, k))));
      }
      im.instanceMatrix.needsUpdate = true;
    }
    if (pin.current) {
      pin.current.position.y = 2.35 + Math.sin(clock.elapsedTime * 2.2) * 0.14;
      pin.current.rotation.y = clock.elapsedTime * 1.1;
    }
    if (ring.current) {
      const k = (clock.elapsedTime * 0.6) % 1;
      ring.current.scale.setScalar(0.5 + k * 1.6);
      (ring.current.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - k);
    }
  });

  if (!dest) return null;
  return (
    <>
      <instancedMesh ref={arrows} args={[geo, undefined, N]} frustumCulled={false} renderOrder={5}>
        <meshBasicMaterial color="#f7c416" transparent opacity={0.94} toneMapped={false} depthWrite={false} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-6} polygonOffsetUnits={-6} />
      </instancedMesh>
      <group position={[dest.x, 0, dest.z]}>
        <group ref={pin} position-y={2.35}>
          <mesh>
            <sphereGeometry args={[0.36, 28, 20]} />
            <meshStandardMaterial color="#e4342b" roughness={0.25} emissive="#e4342b" emissiveIntensity={0.45} />
          </mesh>
          <mesh position-y={-0.5} rotation-x={Math.PI}>
            <coneGeometry args={[0.305, 0.74, 28]} />
            <meshStandardMaterial color="#e4342b" roughness={0.25} emissive="#e4342b" emissiveIntensity={0.45} />
          </mesh>
          <mesh>
            <torusGeometry args={[0.2, 0.09, 12, 28]} />
            <meshStandardMaterial color="#ffffff" roughness={0.3} emissive="#ffffff" emissiveIntensity={0.4} />
          </mesh>
        </group>
        <mesh ref={ring} position-y={MALL_FLOOR_Y + 0.035} rotation-x={-Math.PI / 2} renderOrder={5}>
          <ringGeometry args={[0.46, 0.56, 48]} />
          <meshBasicMaterial color="#e4342b" transparent toneMapped={false} depthWrite={false} />
        </mesh>
        {/* Column of light: seen from far away over planters and trolleys. */}
        <mesh position-y={4.4} renderOrder={6}>
          <cylinderGeometry args={[0.12, 0.12, 8.6, 16, 1, true]} />
          <meshBasicMaterial color="#ff8a5c" transparent opacity={0.26} blending={THREE.AdditiveBlending} toneMapped={false} depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </>
  );
}
