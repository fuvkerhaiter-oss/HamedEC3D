"use client";

/** The turntable in front of the velvet curtain. Drag (or arrow keys) to turn; the camera goes to what is being changed. */
import { Environment, Lightformer } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { DanceId, Look } from "@/lib/club/wardrobe";
import { Character, newLife, type Life } from "../avatar/Character";
import { isCoarsePrimaryPointer, isIOS } from "../input/device";
import { useStoreUi } from "../ui-store";

export type View = "full" | "head" | "back" | "dance";
const FOV = 28;
/** Camera height, what it looks at, how wide and high the picture is (m), how the turntable stands. */
const VIEWS: Record<View, { eye: number; at: number; w: number; h: number; turn: number }> = {
  full: { eye: 1.2, at: 0.93, w: 1.35, h: 2.4, turn: 0.38 },
  head: { eye: 1.62, at: 1.56, w: 0.8, h: 0.95, turn: 0.42 },
  back: { eye: 1.35, at: 0.97, w: 1.5, h: 2.4, turn: Math.PI - 0.6 },
  dance: { eye: 1.15, at: 1.02, w: 1.9, h: 2.65, turn: 0 },
};
/** How the visitor's hand turns the turntable. There is one fitting room, so one of these is enough. */
const drag = { turn: 0, speed: 0, held: false };
const smooth = (k: number) => k * k * (3 - 2 * k);

/** Heavy velvet in folds, darker where it turns away. */
function curtain(): THREE.BufferGeometry {
  const [nu, nv, R, H] = [260, 10, 2.7, 4.6];
  const [pos, col, idx]: [number[], number[], number[]] = [[], [], []];
  const [deep, light] = [new THREE.Color("#0a3322"), new THREE.Color("#2f9468")];
  const c = new THREE.Color();
  for (let i = 0; i <= nu; i++) {
    const u = i / nu;
    const a = Math.PI * (-0.12 + u * 1.24);
    const wave = Math.sin(u * 118) * 0.6 + Math.sin(u * 47 + 1.4) * 0.4;
    for (let j = 0; j <= nv; j++) {
      const v = j / nv;
      const r = R + wave * (0.07 + 0.07 * v);
      pos.push(Math.cos(a) * r, H * (1 - v), -Math.sin(a) * r);
      c.copy(deep).lerp(light, THREE.MathUtils.clamp(0.45 - wave * 0.55, 0, 1));
      col.push(c.r, c.g, c.b);
      if (i < nu && j < nv) {
        const p = i * (nv + 1) + j;
        idx.push(p, p + 1, p + nv + 1, p + 1, p + nv + 2, p + nv + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** On phones a painted shadow stands in for the lamp's real one. */
function shade(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  r.addColorStop(0, "rgba(0,0,0,0.75)");
  r.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function Room({ light }: { light: boolean }) {
  const velvet = useMemo(() => curtain(), []);
  const blob = useMemo(() => (light ? shade() : null), [light]);
  useEffect(() => () => velvet.dispose(), [velvet]);
  return (
    <>
      <mesh geometry={velvet} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.92} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.13} receiveShadow>
        <circleGeometry args={[4, 64]} />
        <meshStandardMaterial color="#1b2a20" roughness={0.28} metalness={0.15} />
      </mesh>
      {/* Turntable: dark wood with a brass edge and a line of light under it */}
      <mesh position-y={-0.065} receiveShadow castShadow>
        <cylinderGeometry args={[0.92, 0.95, 0.13, 72]} />
        <meshStandardMaterial color="#26180f" roughness={0.35} />
      </mesh>
      {blob && (
        <mesh position-y={0.004} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[1.05, 0.8]} />
          <meshBasicMaterial map={blob} transparent depthWrite={false} />
        </mesh>
      )}
      <mesh position-y={-0.006} rotation-x={Math.PI / 2}>
        <torusGeometry args={[0.92, 0.018, 10, 90]} />
        <meshStandardMaterial color="#e2ad49" metalness={1} roughness={0.22} />
      </mesh>
      <mesh position-y={-0.122} rotation-x={Math.PI / 2}>
        <torusGeometry args={[0.965, 0.012, 8, 90]} />
        <meshBasicMaterial color="#ffd98a" toneMapped={false} />
      </mesh>
    </>
  );
}

function Figure({ look, view, still, light }: { look: Look; view: View; still: boolean; light: boolean }) {
  const table = useRef<THREE.Group>(null);
  const life = useRef<Life>(newLife());
  const st = useRef({ twirl: 1, base: VIEWS[view].turn, set: false });
  const at = useRef(new THREE.Vector3(0, VIEWS[view].at, 0));
  const worn = `${look.outfit}|${look.hat}|${look.back}|${look.avatar}`;
  const last = useRef(worn);
  // Something new on: once round, to be seen from all sides.
  useEffect(() => {
    if (last.current === worn) return;
    last.current = worn;
    if (!still) st.current.twirl = 0;
    drag.turn = 0;
  }, [worn, still]);
  useEffect(() => {
    drag.turn = 0;
    life.current.dance = view === "dance" ? (look.dance as DanceId) : null;
    life.current.time = 0;
  }, [view, look.dance]);
  useFrame(({ camera, size }, delta) => {
    const dt = Math.min(delta, 0.1);
    const v = VIEWS[view];
    const s = st.current;
    const k = s.set && !still ? 1 - Math.exp(-4.2 * dt) : 1;
    const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const far = Math.max(v.h / 2 / tan, v.w / 2 / (tan * (size.width / size.height)));
    camera.position.x += (0 - camera.position.x) * k;
    camera.position.y += (v.eye - camera.position.y) * k;
    camera.position.z += (far - camera.position.z) * k;
    at.current.y += (v.at - at.current.y) * k;
    camera.lookAt(at.current);
    if (!drag.held) {
      drag.turn += drag.speed * dt;
      drag.speed *= Math.exp(-3 * dt);
    }
    s.base += Math.atan2(Math.sin(v.turn - s.base), Math.cos(v.turn - s.base)) * k;
    s.twirl = Math.min(1, s.twirl + dt / 0.85);
    s.set = true;
    if (table.current) table.current.rotation.y = Math.PI + s.base + drag.turn + smooth(s.twirl) * Math.PI * 2;
  });
  return (
    <group ref={table}>
      <Character look={look} life={life} q={light ? 0.7 : 1} shadow={!light} />
    </group>
  );
}

/** Tells the store when the first pictures are on screen. */
function FirstPicture() {
  const drawn = useRef(0);
  useFrame(() => {
    if (drawn.current < 4 && ++drawn.current === 4) useStoreUi.setState({ fittingReady: true });
  });
  return null;
}

export function FittingStage({ look, view }: { look: Look; view: View }) {
  const from = useRef({ x: 0, t: 0 });
  const [light] = useState(() => isIOS() || isCoarsePrimaryPointer());
  const [still] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  return (
    <div
      role="group"
      tabIndex={0}
      aria-label="Your character in 3D. Drag it or use the arrow keys to turn it."
      className="absolute inset-0 cursor-grab touch-none outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-amber active:cursor-grabbing"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.held = true;
        drag.speed = 0;
        from.current = { x: e.clientX, t: e.timeStamp };
      }}
      onPointerMove={(e) => {
        if (!drag.held) return;
        const step = (e.clientX - from.current.x) * 0.0095;
        drag.turn += step;
        drag.speed = step / Math.max(0.008, (e.timeStamp - from.current.t) / 1000);
        from.current = { x: e.clientX, t: e.timeStamp };
      }}
      onPointerUp={() => void (drag.held = false)}
      onPointerCancel={() => void (drag.held = false)}
      onKeyDown={(e) => {
        const step = e.key === "ArrowLeft" ? -2.2 : e.key === "ArrowRight" ? 2.2 : 0;
        if (!step) return;
        e.preventDefault();
        drag.speed = step;
      }}
    >
      <Canvas shadows={light ? false : "percentage"} dpr={[1, light ? 1.5 : 1.75]} camera={{ fov: FOV, position: [0, 1.22, 5], near: 0.1, far: 30 }} gl={{ antialias: true }} fallback={<p className="p-6 text-center text-sm text-white">Your clothes can&apos;t be shown in 3D on this device.</p>}>
        <color attach="background" args={["#04120c"]} />
        <hemisphereLight args={["#fff6e6", "#4a5a44", 1.15]} />
        <spotLight position={[1.5, 3.9, 4.2]} angle={0.55} penumbra={0.75} intensity={58} color="#fff0d2" castShadow={!light} shadow-mapSize={[1024, 1024]} shadow-bias={-0.0004} shadow-normalBias={0.04} />
        <directionalLight position={[-2.2, 1.4, 4]} intensity={0.85} color="#ffe9cf" />
        <directionalLight position={[-3, 2.4, -2.4]} intensity={1.1} color="#8fd8ff" />
        <Environment resolution={128} frames={1}>
          <color attach="background" args={["#1d2620"]} />
          <Lightformer intensity={3.2} position={[0, 4, 2.4]} rotation-x={Math.PI / 2.4} scale={[4, 3, 1]} color="#fff3dc" />
          <Lightformer intensity={2.2} position={[-4, 1.6, 1.6]} rotation-y={Math.PI / 2} scale={[1.2, 4, 1]} />
          <Lightformer intensity={2.2} position={[4, 1.6, 1.6]} rotation-y={-Math.PI / 2} scale={[1.2, 4, 1]} />
        </Environment>
        <Room light={light} />
        <FirstPicture />
        <Figure look={look} view={view} still={still} light={light} />
      </Canvas>
    </div>
  );
}
