"use client";

/** The rubber duck on its little stage behind velvet ropes (place: DUCKY in ../env/hall). */
import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import { Text } from "../Text";
import { DUCKY } from "../env/hall";
import { Baked } from "../Baked";

function useDuckyMaterials() {
  const m = useMemo(
    () => ({
      brass: new THREE.MeshStandardMaterial({ color: "#e0ad5c", metalness: 0.8, roughness: 0.24 }),
      steel: new THREE.MeshStandardMaterial({ color: "#1f5241", metalness: 0.1, roughness: 0.28 }),
      amberGlow: new THREE.MeshBasicMaterial({ color: "#ffcf7a", toneMapped: false }),
      velvet: new THREE.MeshStandardMaterial({ color: "#8f2a22", roughness: 0.75 }),
      white: new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.35 }),
      duckYellow: new THREE.MeshPhysicalMaterial({ color: "#ffcf1f", roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.18 }),
      duckOrange: new THREE.MeshPhysicalMaterial({ color: "#ff7a12", roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
      eye: new THREE.MeshPhysicalMaterial({ color: "#0a0a0b", roughness: 0.05, clearcoat: 1 }),
      ink: new THREE.MeshStandardMaterial({ color: "#14181c", roughness: 0.6 }),
    }),
    [],
  );
  useLayoutEffect(() => () => Object.values(m).forEach((x) => x.dispose()), [m]);
  return m;
}
type Mats = ReturnType<typeof useDuckyMaterials>;

/** Giant glossy rubber-duck sculpture slowly turning on a VIP stage with velvet ropes. */
function Stage({ mats }: { mats: Mats }) {
  const { x, z, radius } = DUCKY;
  const duck = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (duck.current) {
      // turntable + a gentle "floating on water" rock
      duck.current.rotation.y = t * 0.3;
      duck.current.rotation.z = Math.sin(t * 1.1) * 0.025;
      duck.current.rotation.x = Math.sin(t * 0.8) * 0.02;
    }
  });
  const posts = [0, 1, 2, 3].map((i) => {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    return [Math.cos(a) * (radius - 0.12), Math.sin(a) * (radius - 0.12)] as const;
  });
  return (
    <group position={[x, 0, z]}>
      {/* glowing stage */}
      <mesh position={[0, 0.1, 0]} material={mats.steel} castShadow receiveShadow>
        <cylinderGeometry args={[radius, radius + 0.08, 0.2, 40]} />
      </mesh>
      <mesh position={[0, 0.205, 0]} rotation-x={Math.PI / 2} material={mats.amberGlow}>
        <torusGeometry args={[radius - 0.05, 0.024, 10, 40]} />
      </mesh>
      {/* brass VIP stanchion posts + velvet rope ring */}
      {posts.map(([px, pz], i) => (
        <group key={i} position={[px, 0.2, pz]}>
          <mesh position={[0, 0.26, 0]} material={mats.brass}>
            <cylinderGeometry args={[0.025, 0.03, 0.52, 12]} />
          </mesh>
          <mesh position={[0, 0.54, 0]} material={mats.brass}>
            <sphereGeometry args={[0.045, 12, 10]} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 0.64, 0]} rotation-x={Math.PI / 2} material={mats.velvet}>
        <torusGeometry args={[radius - 0.12, 0.022, 8, 40]} />
      </mesh>
      {/* sleek open-through arch with VIP DUCKY badge */}
      <mesh position={[0, 0.2, 0]} material={mats.amberGlow}>
        <torusGeometry args={[radius - 0.1, 0.032, 10, 36, Math.PI]} />
      </mesh>
      <group position={[0, radius + 0.12, 0]}>
        <RoundedBox args={[0.92, 0.24, 0.08]} radius={0.03} smoothness={2} material={mats.ink} />
        {[-1, 1].map((s) => (
          <Text key={s} position={[0, 0, s * 0.045]} rotation-y={s < 0 ? Math.PI : 0} fontSize={0.11} letterSpacing={0.14} color="#ffd22b" anchorX="center" anchorY="middle" fontWeight={800}>
            VIP DUCKY
          </Text>
        ))}
      </group>
      {/* classic rubber duck: rounded hull, raised tail, moulded wings, two-part bill, glossy eyes (+z = front) */}
      <group ref={duck} position={[0, 0.2, 0]} userData={{ live: true }}>
        <Baked>
        {/* hull: wide flat-bottomed body + rounded chest */}
        <mesh position={[0, 0.36, -0.06]} scale={[0.92, 0.66, 1.2]} material={mats.duckYellow} castShadow>
          <sphereGeometry args={[0.5, 40, 28]} />
        </mesh>
        <mesh position={[0, 0.42, 0.24]} scale={[0.86, 0.84, 0.78]} material={mats.duckYellow} castShadow>
          <sphereGeometry args={[0.4, 36, 24]} />
        </mesh>
        {/* upswept tail */}
        <mesh position={[0, 0.56, -0.56]} rotation-x={0.75} scale={[0.5, 0.36, 0.62]} material={mats.duckYellow} castShadow>
          <sphereGeometry args={[0.34, 28, 20]} />
        </mesh>
        {/* moulded wings, flush with the hull */}
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.4, 0.48, -0.14]} rotation={[0.35, s * 0.12, s * -0.12]} scale={[0.16, 0.42, 0.78]} material={mats.duckYellow}>
            <sphereGeometry args={[0.4, 24, 18]} />
          </mesh>
        ))}
        {/* neck + head */}
        <mesh position={[0, 0.78, 0.16]} scale={[1, 0.8, 1]} material={mats.duckYellow}>
          <sphereGeometry args={[0.27, 28, 20]} />
        </mesh>
        <mesh position={[0, 1.0, 0.2]} scale={[1, 0.96, 1.02]} material={mats.duckYellow} castShadow>
          <sphereGeometry args={[0.32, 40, 28]} />
        </mesh>
        {/* bill: upper and lower mandible */}
        <mesh position={[0, 0.95, 0.5]} rotation-x={-0.12} scale={[1.2, 0.34, 1.15]} material={mats.duckOrange} castShadow>
          <sphereGeometry args={[0.15, 28, 18]} />
        </mesh>
        <mesh position={[0, 0.9, 0.46]} rotation-x={0.1} scale={[1.0, 0.26, 0.95]} material={mats.duckOrange}>
          <sphereGeometry args={[0.14, 24, 14]} />
        </mesh>
        {/* glossy oval eyes with a catch-light */}
        {[-1, 1].map((s) => (
          <group key={s} position={[s * 0.15, 1.08, 0.44]} rotation-y={s * 0.42}>
            <mesh scale={[0.75, 1, 0.38]} material={mats.eye}>
              <sphereGeometry args={[0.055, 20, 14]} />
            </mesh>
            <mesh position={[s * -0.012, 0.022, 0.02]} material={mats.white}>
              <sphereGeometry args={[0.012, 10, 8]} />
            </mesh>
          </group>
        ))}
        </Baked>
      </group>
    </group>
  );
}

export function Ducky() {
  const mats = useDuckyMaterials();
  return (
    <Baked>
      <Stage mats={mats} />
    </Baked>
  );
}
