"use client";

import Link from "@/components/SmartLink";
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { KeyboardControls, PointerLockControls, useGLTF } from "@react-three/drei";
import { useChampions } from "@/features/club/champions-store";
import { ASSETS } from "./assets/registry";
import { useAgent } from "@/features/agent/agent-store";
import { useCart } from "@/features/cart/cart-store";
import { BotShoppers } from "./bots/BotShoppers";
import { botsEnabled } from "./bots/bots";
import { KEYMAP } from "./controls";
import { arrival, STORE_CONFIG, STORE_ENV } from "./env/hall";
import { Goldie } from "./goldie/Goldie";
import { setWorld, useGoldie } from "./goldie/goldie-store";
import { mapLive } from "./map/map-live";
import { shelfLabels } from "./map/map-geometry";
import { allPlaces } from "./map/places";
import { MapTracker } from "./map/MapTracker";
import { RouteGuide } from "./map/RouteGuide";
import { setNavObstacles, useRoute } from "./map/route-store";
import { startFromLink, wantsGoldie, wantsMap, wantsWardrobe } from "./map/deep-link";
import { MiniMap } from "./hud/MiniMap";
import { Hud } from "./hud/Hud";
import { LoadingScreen } from "./hud/LoadingScreen";
import { RotateHint } from "./hud/RotateHint";
import { isCoarsePrimaryPointer, isIOS, prefersTouchControls } from "./input/device";
import { TouchLook } from "./input/TouchLook";
import { interactionRegistry } from "./interactables";
import { Interactor } from "./Interactor";
import { PeekTracker } from "./peek/PeekTracker";
import { buildStoreLayout } from "./layout";
import { CinematicCamera } from "./CinematicCamera";
import { Player } from "./Player";
import { SelfView } from "./avatar/SelfView";
import { playFov, startSharpness } from "./picture";
import { ViewQuality } from "./ViewQuality";
import { RemotePlayers } from "./multiplayer/RemotePlayers";
import { RoomHud } from "./multiplayer/RoomHud";
import { roomsUrl } from "./multiplayer/rooms";
import { compileAhead } from "./Backstage";
import { StoreScene, type StoreCatalog } from "./StoreScene";
import { FlightLayer } from "./trolley/FlightLayer";
import { Trolley } from "./trolley/Trolley";
import { useTrolley } from "./trolley/trolley-store";
import { buildTrolleyCatalog } from "./trolley/visuals";
import { LOCK_ERROR_MESSAGE, useStoreUi } from "./ui-store";
import { hallObstacles, mallObstaclesFor } from "./obstacles";

/** Demo bot shoppers: on in `next dev`, off in production unless NEXT_PUBLIC_STORE_BOTS=on (see ./bots/bots). */
const BOTS = botsEnabled(process.env.NEXT_PUBLIC_STORE_BOTS, process.env.NODE_ENV);
const BOT_SPAWN: [number, number] = [STORE_CONFIG.spawn[0], STORE_CONFIG.spawn[2]];

// Start downloading the trolley as soon as this bundle loads.
useGLTF.preload(ASSETS.trolley.url);

/** Dev-only visual testing: /store?cam=x,y,z,yawDeg,pitchDeg fixes the camera and hides the overlay. */
function InspectCamera() {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    // Dev-only handle for browser testing (touch input can't be driven by a real thumb in automation).
    (window as unknown as { __vsw?: unknown }).__vsw = { camera, gl, scene, ui: useStoreUi, registry: interactionRegistry, champions: useChampions, route: useRoute, goldie: useGoldie };
    const cam = new URLSearchParams(window.location.search).get("cam");
    if (!cam) return;
    const [x = 0, y = 1.6, z = 0, yaw = 0, pitch = 0] = cam.split(",").map(Number);
    camera.position.set(x, y, z);
    camera.rotation.set((pitch * Math.PI) / 180, (yaw * Math.PI) / 180, 0, "YXZ");
    useStoreUi.setState({ inspect: true });
  }, [camera, gl, scene]);
  return null;
}

/** Where Goldie waits: a few steps ahead of where the visit starts, a little to the left so the view stays free. */
function goldieHome(start: { spawn: readonly number[]; yaw: number } | null): [number, number] {
  const [x, z, yaw] = start ? [start.spawn[0]!, start.spawn[2]!, start.yaw] : [STORE_CONFIG.spawn[0], STORE_CONFIG.spawn[2], STORE_CONFIG.spawnYaw];
  const [fx, fz] = [-Math.sin(yaw), -Math.cos(yaw)];
  const side = window.innerWidth < window.innerHeight ? 0.45 : 1.15; // a phone held upright sees less to the sides
  return [x + fx * 3.4 + fz * side, z + fz * 3.4 - fx * side];
}

function ContextLostNotice() {
  return (
    <div role="alertdialog" aria-labelledby="vsw-ctx-lost" className="fixed inset-0 z-50 flex items-center justify-center bg-ink/90 p-6 text-center text-cream">
      <div className="max-w-sm">
        <h2 id="vsw-ctx-lost" className="font-display text-2xl">The 3D view was paused</h2>
        <p className="mt-3 text-sm text-cream/75">
          Your device ran short on graphics memory. Your cart is safe. Reload the store, or keep shopping from the catalog.
        </p>
        <div className="mt-6 flex flex-col items-center gap-3">
          <button type="button" onClick={() => window.location.reload()} className="rounded-full bg-amber px-7 py-3 font-medium text-ink">
            Reload the store
          </button>
          <Link href="/catalog" className="text-sm underline">Open the catalog</Link>
        </div>
      </div>
    </div>
  );
}

/**
 * Starts the picture: first every program the hall needs is built (nothing is drawn meanwhile, so the page stays
 * smooth), then a few pictures are drawn behind the closed doors, then the store is `ready`. A link that starts in an
 * avenue also waits for the mall.
 */
function SceneReady({ inMall, onCompiled }: { inMall: boolean; onCompiled: () => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const drawn = useRef(0);
  useEffect(() => {
    let alive = true;
    // One moment later: effects of everything around (reflections, merged parts) have run by then.
    const built = (v: number) => useStoreUi.setState((s) => ({ built: Math.max(s.built, v) }));
    built(0.3); // everything stands; now it needs its programs
    const id = window.setTimeout(() => {
      compileAhead(gl, scene, camera, scene, (done) => built(0.3 + 0.5 * done))
        .catch(() => {})
        .then(() => {
          if (alive) onCompiled();
        });
    }, 0);
    return () => {
      alive = false;
      window.clearTimeout(id);
    };
  }, [gl, scene, camera, onCompiled]);
  useFrame(() => {
    if (drawn.current > 3) return;
    if (drawn.current === 2) useStoreUi.setState({ hallReady: true, built: 1 });
    if (drawn.current === 3 && inMall && !useStoreUi.getState().mallReady) return;
    if (drawn.current++ === 3) useStoreUi.getState().setReady(true);
  });
  return null;
}

/**
 * The 3D store. `embedded` = homepage hero: starts as a live "picture" (preview stage, cinematic camera, no
 * HUD), expands to full screen with a 3D fly-in on enter, then plays exactly like /store.
 */
export default function StoreExperience({ catalog, embedded = false }: { catalog: StoreCatalog; embedded?: boolean }) {
  const layout = useMemo(
    () => buildStoreLayout(catalog.categories, catalog.products, STORE_ENV, "all"),
    [catalog],
  );
  const trolleyCatalog = useMemo(() => buildTrolleyCatalog(catalog, layout.colors), [catalog, layout.colors]);
  const shutKey = (catalog.shops ?? []).filter((s) => s.state === "rented" && !s.storefront).map((s) => s.id).join(",");
  const storeObstacles = useMemo(() => hallObstacles(), []);
  const obstacles = useMemo(() => [...storeObstacles, ...mallObstaclesFor(shutKey.split(","))], [storeObstacles, shutKey]);
  useEffect(() => setNavObstacles(obstacles), [obstacles]);
  // What Goldie knows about the store: shelves, shops and prices as they are on screen.
  useEffect(() => {
    const shops = new Map((catalog.shops ?? []).map((s) => [s.id, s]));
    const places = allPlaces(shops, shelfLabels(layout.signs));
    setWorld(() => ({ products: catalog.products, layout, shops, places, market: useCart.getState().market, from: [mapLive.player.x, mapLive.player.z] }));
    return () => setWorld(null);
  }, [catalog, layout]);
  const setLocked = useStoreUi((s) => s.setLocked);
  const [spawn] = useState(() => (!embedded && roomsUrl(window.location.hostname) ? arrival(Math.random(), Math.random()) : STORE_CONFIG.spawn));
  // Phones/tablets: render budget decided once at mount (GL context options can't change later).
  // iOS (all browsers there are WebKit) gets the tightest budget: Safari kills a WebGL tab at a much lower
  // memory level than Android Chrome, and iPhones report a 3× pixel ratio.
  // Before the hall is built, so nobody is dressed twice.
  useState(() => useChampions.setState({ list: catalog.champions ?? [] }));
  const [ios] = useState(isIOS);
  const [lowPower] = useState(() => ios || isCoarsePrimaryPointer());
  const [sharpness, setSharpness] = useState(() => startSharpness({ width: window.innerWidth, height: window.innerHeight, density: window.devicePixelRatio || 1, kind: ios ? "iphone" : lowPower ? "phone" : "computer" }));
  const contextLost = useStoreUi((s) => s.contextLost);
  const covered = useStoreUi((s) => s.modelOpen || s.avatarPickerOpen);
  const stage = useStoreUi((s) => s.stage);
  const ready = useStoreUi((s) => s.ready);
  const root = useRef<HTMLDivElement>(null);
  const [start] = useState(() => (embedded ? null : startFromLink(window.location.search)));
  const [inView, setInView] = useState(true);
  const [compiled, setCompiled] = useState(false);
  const onCompiled = useCallback(() => setCompiled(true), []);
  useEffect(() => {
    if (!ready || embedded) return;
    const goldie = catalog.dog ? wantsGoldie(window.location.search) : null;
    if (goldie) {
      useAgent.getState().setOpen(false); // they came from the chat: now the dog does the talking
      useGoldie.getState().ask(goldie);
    }
    const tab = wantsWardrobe(window.location.search);
    if (tab) useStoreUi.getState().openAvatarPicker(true, tab);
    else if (wantsMap(window.location.search)) useStoreUi.getState().openDirectory(true);
  }, [ready, embedded, catalog.dog]);
  const preview = embedded && stage === "preview";
  const playing = !embedded || stage === "play";

  // Homepage embed starts as the live preview (before any child effect reads the stage).
  useLayoutEffect(() => {
    if (embedded) useStoreUi.setState({ stage: "preview" });
  }, [embedded]);

  // Enter: grow from the hero frame to full screen (clip-path, GPU only) while the camera flies in.
  useLayoutEffect(() => {
    const el = root.current;
    const frame = el?.parentElement?.getBoundingClientRect();
    if (!embedded || stage !== "entering" || !el || !frame) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const from = `inset(${Math.max(0, frame.top)}px ${Math.max(0, vw - frame.right)}px ${Math.max(0, vh - frame.bottom)}px ${Math.max(0, frame.left)}px round 28px)`;
    el.animate([{ clipPath: from }, { clipPath: "inset(0px 0px 0px 0px round 0px)" }], { duration: 950, easing: "cubic-bezier(0.65, 0, 0.2, 1)" });
  }, [embedded, stage]);

  // Don't render the hero preview while it's scrolled out of view (battery, other tabs' GPU).
  useEffect(() => {
    if (!embedded || !root.current) return;
    const io = new IntersectionObserver(([e]) => setInView(e?.isIntersecting ?? true));
    io.observe(root.current.parentElement ?? root.current);
    return () => io.disconnect();
  }, [embedded]);

  useEffect(() => {
    useStoreUi.getState().setTouchMode(prefersTouchControls());
    // Browsers that don't return a Promise from requestPointerLock report refusals via this event.
    const onLockError = () => useStoreUi.getState().setLockError(LOCK_ERROR_MESSAGE);
    // Hybrid devices: the first touch switches to touch controls; a mouse click (while paused) switches back.
    const onPointerDown = (e: PointerEvent) => {
      const s = useStoreUi.getState();
      if (e.pointerType === "touch" || e.pointerType === "pen") {
        if (!s.touchMode && !s.locked) s.setTouchMode(true);
      } else if (e.pointerType === "mouse" && s.touchMode && !s.locked) {
        s.setTouchMode(false);
      }
    };
    // Touch has no Esc: pause when the app is backgrounded (call, app switch, screen off).
    const onVisibility = () => {
      const s = useStoreUi.getState();
      if (document.hidden && s.touchMode && s.locked) s.releaseLock();
    };
    // iOS Safari pinch-zoom gestures inside the game.
    const stopGesture = (e: Event) => {
      if (useStoreUi.getState().stage === "play") e.preventDefault(); // homepage preview keeps normal page zoom
    };
    document.addEventListener("pointerlockerror", onLockError);
    window.addEventListener("pointerdown", onPointerDown, { capture: true });
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("gesturestart", stopGesture);
    return () => {
      document.removeEventListener("pointerlockerror", onLockError);
      window.removeEventListener("pointerdown", onPointerDown, { capture: true });
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("gesturestart", stopGesture);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      useStoreUi.getState().reset();
      useTrolley.getState().clear();
    };
  }, []);

  return (
    <div
      ref={root}
      className={`${preview ? "pointer-events-none absolute inset-0" : embedded ? "fixed inset-0 z-[70]" : "fixed inset-0"} select-none overscroll-none bg-ink transition-opacity duration-700 ${embedded && !ready ? "opacity-0" : "opacity-100"}`}
    >
      <KeyboardControls map={KEYMAP}>
        <Canvas
          // Not plain `shadows`: three.js replaces that (removed) type at the first picture and builds every program again.
          shadows="percentage"
          dpr={sharpness.ratio}
          // The preview rests while it is scrolled out of view, but only once it is ready: it can be entered from anywhere on the page.
          frameloop={!compiled || (preview && ready && !inView) || covered ? "never" : "always"}
          style={{ touchAction: "none" }}
          camera={{ fov: playFov(window.innerWidth / Math.max(1, window.innerHeight)), near: 0.05, far: 200, position: STORE_CONFIG.spawn }}
          gl={{ antialias: true, powerPreference: "high-performance" }}
          onCreated={({ gl }) => {
            // iOS drops the GL context under memory pressure / after backgrounding. three.js keeps the
            // context restorable; pause play and show a notice instead of a frozen or black screen.
            gl.domElement.addEventListener("webglcontextlost", () => {
              const s = useStoreUi.getState();
              if (s.locked) s.releaseLock();
              useStoreUi.setState({ contextLost: true });
            });
            gl.domElement.addEventListener("webglcontextrestored", () => useStoreUi.setState({ contextLost: false }));
            useStoreUi.setState({
              requestLock: () => {
                // Touch mode has no pointer lock: entering play just activates the touch controls.
                if (useStoreUi.getState().touchMode) return useStoreUi.getState().setLocked(true);
                // Some browsers reject (e.g. right after Esc, in embedded frames, or when the API is missing):
                // keep the overlay and tell the visitor instead of failing silently.
                const fail = () => useStoreUi.getState().setLockError(LOCK_ERROR_MESSAGE);
                useStoreUi.getState().setLockError(null);
                try {
                  const result = gl.domElement.requestPointerLock?.() as unknown;
                  if (!gl.domElement.requestPointerLock) fail();
                  else if (result instanceof Promise) result.catch(fail);
                } catch {
                  fail();
                }
              },
            });
          }}
        >
          <ViewQuality sharpness={sharpness} onChange={setSharpness} />
          <color attach="background" args={["#e9e4da"]} />
          <fog attach="fog" args={["#e9e4da", 70, 195]} />
          <Suspense fallback={null}>
            <StoreScene env={STORE_ENV} layout={layout} catalog={catalog} lowPower={lowPower} inMall={!!start}>
              <SceneReady inMall={!!start} onCompiled={onCompiled} />
            </StoreScene>
            <Player spawn={start?.spawn ?? spawn} spawnYaw={start?.yaw ?? STORE_CONFIG.spawnYaw} obstacles={obstacles} trolley={<Trolley tc={trolleyCatalog} />} />
            <SelfView q={lowPower ? 0.55 : 0.85} shadow={!lowPower} />
            <RemotePlayers tc={trolleyCatalog} lowPower={lowPower} />
            {BOTS && playing && <BotShoppers env={STORE_ENV} obstacles={storeObstacles} spawn={BOT_SPAWN} lowPower={lowPower} />}
            <FlightLayer tc={trolleyCatalog} />
            <Interactor />
            <PeekTracker />
            <TouchLook />
            <InspectCamera />
            <MapTracker />
            {playing && <RouteGuide paws={!!catalog.dog} />}
            {playing && catalog.dog && <Goldie home={goldieHome(start)} talks={!!catalog.assistant} lowPower={lowPower} />}
            {embedded && <CinematicCamera />}
          </Suspense>
          {/* Selector matches nothing on purpose: locking is triggered only by our own buttons. */}
          <PointerLockControls selector="#vsw-no-auto-lock" onLock={() => setLocked(true)} onUnlock={() => setLocked(false)} />
        </Canvas>
      </KeyboardControls>
      {/* The hero preview is a picture: no HUD, no rooms, no loading screen (the hero shows the still image). */}
      {playing && <Hud catalog={catalog} signs={layout.signs} />}
      {playing && <RoomHud />}
      {playing && <MiniMap signs={layout.signs} shops={catalog.shops} />}
      {!embedded && <LoadingScreen />}
      {playing && <RotateHint />}
      {playing && contextLost && <ContextLostNotice />}
    </div>
  );
}
