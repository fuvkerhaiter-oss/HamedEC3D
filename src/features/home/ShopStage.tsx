"use client";

/**
 * One real shop of the mall, live on the landing page: the same front, room, sign and lights as in the 3D store
 * (store3d/mall), with the visitor's brand on the sign. Drag to look around, or step inside. Loaded on its own, only
 * when the section comes near (features/home/BrandShop).
 */
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import type { PublicShop } from "@/features/rentals/format";
import { MALL_UNITS } from "@/features/store3d/env/mall";
import { productSlots, unitFrame } from "@/features/store3d/env/shop-interior";
import { AvenueShops, useMallMaterials } from "@/features/store3d/mall/Mall";

const UNIT = MALL_UNITS.find((u) => u.id === "shop-9")!;
const UNITS = [UNIT];

export interface StageLook {
  board: string;
  light: string;
}

/** The shop as if this brand rented it. */
function rentedBy(brand: string, look: StageLook): PublicShop {
  return {
    id: UNIT.id, label: UNIT.label, where: "Golden Avenue", widthM: 10, depthM: 16, state: "rented", until: null, brand,
    storefront: { tenantId: "", brand, tagline: null, about: null, accent: look.light, logoUrl: null, website: null, instagram: null, products: [], signFont: "" },
    door: { frame: look.board, light: look.light, effect: "chase", level: 100 },
    logoUrl: null, signFont: null,
  };
}

/** Plain boxes in the brand's colours on the shelves (one draw call): where a tenant's own products go. */
function Goods({ look }: { look: StageLook }) {
  const mesh = useMemo(() => {
    const slots = productSlots(UNIT).slice(0, 60);
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.55 }), slots.length * 4);
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const colors = [look.board, "#fff3d6", look.light, "#f6f3ec"].map((c) => new THREE.Color(c));
    let i = 0;
    slots.forEach((s, k) => {
      q.setFromAxisAngle(up, s.yaw);
      for (let n = 0; n < 4; n++) {
        const h = 0.2 + ((k * 7 + n * 3) % 5) * 0.022;
        p.set((n - 1.5) * 0.21, h / 2, 0).applyQuaternion(q);
        p.x += s.position[0];
        p.y += s.position[1];
        p.z += s.position[2];
        im.setMatrixAt(i, m.compose(p, q, new THREE.Vector3(0.16, h, 0.18)));
        im.setColorAt(i++, colors[(k + (n >> 1)) % colors.length]!);
      }
    });
    im.computeBoundingSphere();
    return im;
  }, [look]);
  useEffect(() => () => {
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
    mesh.dispose();
  }, [mesh]);
  return <primitive object={mesh} />;
}

function Shop({ brand, look }: { brand: string; look: StageLook }) {
  const { mats } = useMallMaterials(true);
  const shops = useMemo(() => new Map([[UNIT.id, rentedBy(brand, look)]]), [brand, look]);
  // Bring the shop's door to the origin, facing the camera.
  const home = useMemo(() => {
    const f = unitFrame(UNIT);
    return new THREE.Matrix4().makeRotationY(f.rotationY).setPosition(...f.position).invert();
  }, []);
  const floor = useMemo(() => {
    const g = new THREE.CircleGeometry(9.5, 64);
    const at = g.getAttribute("position");
    const uv = g.getAttribute("uv");
    for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) / 4.8, at.getY(i) / 4.8);
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(at.count * 3).fill(1), 3));
    return g;
  }, []);
  useEffect(() => () => floor.dispose(), [floor]);
  return (
    <group>
      <group matrixAutoUpdate={false} matrix={home}>
        <AvenueShops units={UNITS} shops={shops} mats={mats} pictures={null} lowPower />
        <Goods look={look} />
      </group>
      <mesh geometry={floor} material={mats.court} rotation-x={-Math.PI / 2} position={[0, -0.004, 1.2]} receiveShadow />
      <mesh position={[0, -0.16, 1.2]}>
        <cylinderGeometry args={[9.5, 9.5, 0.3, 64, 1, true]} />
        <meshStandardMaterial color="#e0ad5c" metalness={0.7} roughness={0.3} emissive="#6a4a18" emissiveIntensity={0.3} />
      </mesh>
      <pointLight position={[0, 4.2, -3]} intensity={26} distance={13} decay={1.5} color="#ffe7bd" />
      <pointLight position={[0, 4.2, -10]} intensity={24} distance={13} decay={1.5} color="#ffe7bd" />
      <pointLight position={[0, 2.2, 1.6]} intensity={9} distance={7} decay={1.6} color={look.light} />
    </group>
  );
}

/** Turns with the pointer, breathes a little by itself, and walks in through the door. */
function Rig({ turn, inside }: { turn: React.RefObject<number>; inside: boolean }) {
  const camera = useThree((s) => s.camera as THREE.PerspectiveCamera);
  const size = useThree((s) => s.size);
  const at = useRef({ yaw: -0.3, walk: 0 });
  useFrame(({ clock }, dt) => {
    const s = at.current;
    const ease = 1 - Math.exp(-dt * 4);
    s.yaw += (turn.current + Math.sin(clock.elapsedTime * 0.35) * 0.05 - s.yaw) * ease;
    s.walk += ((inside ? 1 : 0) - s.walk) * (1 - Math.exp(-dt * 1.7));
    // Narrow screens stand further back so the whole sign fits.
    const back = Math.max(12.8, 9.8 / Math.min(1.5, size.width / size.height) + 5.2);
    const r = THREE.MathUtils.lerp(back, 4.6, s.walk);
    const cz = THREE.MathUtils.lerp(-1.2, -7.4, s.walk);
    camera.position.set(Math.sin(s.yaw) * r * (1 - s.walk * 0.55), THREE.MathUtils.lerp(2.5, 1.85, s.walk), cz + Math.cos(s.yaw) * r);
    camera.lookAt(Math.sin(s.yaw) * s.walk * -1.4, THREE.MathUtils.lerp(2.75, 1.75, s.walk), cz - s.walk * 3);
  });
  return null;
}

export default function ShopStage({ brand, look, inside, active, onReady }: { brand: string; look: StageLook; inside: boolean; active: boolean; onReady: () => void }) {
  const turn = useRef(-0.34);
  const drag = useRef<{ x: number; from: number } | null>(null);
  return (
    <div
      className="shop-stage absolute inset-0 cursor-grab touch-pan-y active:cursor-grabbing"
      onPointerDown={(e) => {
        drag.current = { x: e.clientX, from: turn.current };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        turn.current = THREE.MathUtils.clamp(drag.current.from - (e.clientX - drag.current.x) / 420, -0.72, 0.72);
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      <Canvas
        dpr={[1, 1.75]}
        frameloop={active ? "always" : "never"}
        camera={{ fov: 42, near: 0.1, far: 60, position: [-4, 2.5, 12] }}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        onCreated={() => window.setTimeout(onReady, 500)}
        aria-hidden
      >
        <hemisphereLight args={["#fffaf0", "#c9bda8", 1.7]} />
        <directionalLight position={[5, 9, 9]} intensity={1.15} color="#fff3df" />
        <Shop brand={brand} look={look} />
        <Rig turn={turn} inside={inside} />
      </Canvas>
    </div>
  );
}
