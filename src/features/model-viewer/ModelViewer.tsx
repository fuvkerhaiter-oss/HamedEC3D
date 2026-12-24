"use client";
/** Turn a product around: its real 3D model on a small stage. Drag, pinch, scroll, arrow keys or the buttons. */
import { ContactShadows, Environment, Lightformer, OrbitControls, useGLTF } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { Component, Suspense, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from "react";
import * as THREE from "three";

type Controls = ComponentRef<typeof OrbitControls>;
const STAGE = 1; // every model is shown 1 unit big, whatever its real size

function Model({ url, onReady }: { url: string; onReady: () => void }) {
  const { scene } = useGLTF(url);
  const { object, scale, floor } = useMemo(() => {
    const object = scene.clone(true);
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    const mid = box.getCenter(new THREE.Vector3());
    object.position.sub(new THREE.Vector3(mid.x, mid.y, mid.z));
    object.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    const scale = STAGE / Math.max(size.x, size.y, size.z, 1e-6);
    return { object, scale, floor: (-size.y * scale) / 2 };
  }, [scene]);
  useEffect(onReady, [onReady, object]);
  return (
    <group position-y={0.06}>
      <group scale={scale}><primitive object={object} /></group>
      <ContactShadows position={[0, floor - 0.005, 0]} scale={2.6} blur={2.4} opacity={0.45} far={1.1} resolution={256} />
    </group>
  );
}

function Stage({ url, controls, onReady }: { url: string; controls: RefObject<Controls | null>; onReady: () => void }) {
  const still = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  const [spin, setSpin] = useState(!still);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [spin, invalidate]);
  return (
    <>
      <color attach="background" args={["#f3efe6"]} />
      <directionalLight position={[2.5, 4, 3]} intensity={1.6} />
      <Environment resolution={128} frames={1}>
        <color attach="background" args={["#8d8a84"]} />
        <Lightformer intensity={3} position={[0, 4, 1]} rotation-x={Math.PI / 2} scale={[6, 4, 1]} />
        <Lightformer intensity={1.6} position={[-4, 1.5, 2]} rotation-y={Math.PI / 2} scale={[4, 3, 1]} color="#fff3dc" />
        <Lightformer intensity={1.2} position={[4, 1, -1]} rotation-y={-Math.PI / 2} scale={[4, 3, 1]} color="#e4eeff" />
      </Environment>
      <Model url={url} onReady={onReady} />
      <OrbitControls
        ref={controls}
        makeDefault
        enablePan={false}
        minDistance={0.9}
        maxDistance={3.2}
        maxPolarAngle={Math.PI * 0.62}
        autoRotate={spin}
        autoRotateSpeed={1.6}
        onStart={() => setSpin(false)}
      />
    </>
  );
}

/** A model that can't load must not take the page down with it. */
class Safe extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const BTN = "grid h-11 w-11 place-items-center rounded-full bg-white/90 text-lg font-semibold text-ink shadow ring-1 ring-black/10 hover:bg-white";

export default function ModelViewer({ url, name }: { url: string; name: string }) {
  const controls = useRef<Controls | null>(null);
  const [ready, setReady] = useState(false);
  const onReady = useMemo(() => () => setReady(true), []);
  useEffect(() => () => useGLTF.clear(url), [url]);

  const turn = (angle: number, tilt = 0) => {
    const c = controls.current;
    if (!c) return;
    c.autoRotate = false;
    c.setAzimuthalAngle(c.getAzimuthalAngle() + angle);
    if (tilt) c.setPolarAngle(c.getPolarAngle() + tilt);
    c.update();
  };
  const zoom = (k: number) => {
    const c = controls.current;
    if (!c) return;
    const cam = c.object;
    cam.position.setLength(THREE.MathUtils.clamp(cam.position.length() * k, c.minDistance, c.maxDistance));
    c.update();
  };
  const failed = (
    <p role="alert" className="absolute inset-0 grid place-items-center bg-sand p-6 text-center text-sm text-ink-soft">The 3D view can&apos;t be shown on this device. The photos are still here.</p>
  );
  return (
    <div
      className="absolute inset-0 outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-amber"
      role="group"
      aria-label={`3D view of ${name}. Use the arrow keys to turn it, plus and minus to zoom.`}
      tabIndex={0}
      data-model-viewer
      onKeyDown={(e) => {
        const act = { ArrowLeft: () => turn(-0.25), ArrowRight: () => turn(0.25), ArrowUp: () => turn(0, -0.15), ArrowDown: () => turn(0, 0.15), "+": () => zoom(0.85), "=": () => zoom(0.85), "-": () => zoom(1.18) }[e.key];
        if (!act) return;
        e.preventDefault();
        e.stopPropagation();
        act();
      }}
    >
      <Safe fallback={failed}>
        <Canvas frameloop="demand" dpr={[1, 2]} camera={{ fov: 35, position: [1.1, 0.55, 1.75], near: 0.05, far: 20 }} style={{ touchAction: "none" }} gl={{ antialias: true }} fallback={failed}>
          <Suspense fallback={null}><Stage url={url} controls={controls} onReady={onReady} /></Suspense>
        </Canvas>
      </Safe>
      {!ready && <p role="status" className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-ink-soft">Loading the 3D view…</p>}
      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-2">
        <button type="button" className={BTN} aria-label="Turn left" onClick={() => turn(-0.5)}>↺</button>
        <button type="button" className={BTN} aria-label="Turn right" onClick={() => turn(0.5)}>↻</button>
        <button type="button" className={BTN} aria-label="Closer" onClick={() => zoom(0.8)}>+</button>
        <button type="button" className={BTN} aria-label="Further away" onClick={() => zoom(1.25)}>−</button>
      </div>
    </div>
  );
}
