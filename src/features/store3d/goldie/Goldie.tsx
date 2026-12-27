"use client";

/**
 * Goldie in the 3D store: a golden balloon dog that is always at the shopper's side (heel.ts) and, when the assistant (or
 * the map) has a goal for them, trots ahead along the way, waits when they fall behind, and sits down beside the goal.
 */
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { MALL_FLOOR_Y } from "../env/mall";
import { stagePicture } from "../hall/stage-picture";
import { prefersReducedMotion } from "../input/device";
import { useInteractable } from "../interactables";
import { forwardXZ, mapLive } from "../map/map-live";
import { pathLength, pointAt, progress, type Point } from "../map/nav";
import { freeSpot, stepsBetween, useRoute } from "../map/route-store";
import { playWoof } from "../sfx";
import { useStoreUi, type InteractionTarget } from "../ui-store";
import { useAgent } from "@/features/agent/agent-store";
import { bubble, placeBubble, type Screen } from "./bubble";
import { at, between, disposeDog, dogParts, JOINT, pose, type Pose, S, stride } from "./dog";
import { around, comfortable, heelSpot } from "./heel";
import { RESTING, useGoldie } from "./goldie-store";

const TOP_SPEED = 5.4; // m/s, faster than a running shopper
const AHEAD = 3.9; // m in front of the shopper on the way: well before the trolley
const TOO_FAR = 7; // m: then he stops and calls
const CLOSE_AGAIN = 4.4;
const LOST = 16; // m: the shopper took the map or a lift; he appears behind them and catches up
const LEFT_BEHIND = 6.5; // m from the goal: the shopper has moved on

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));
const GOLD = "#ffbf3a";
/** The same mirror picture as the big golden dog on the stage, as soon as it hangs there. */
function mirrorStage(gold: THREE.MeshStandardMaterial) {
  if (gold.envMap === stagePicture.texture) return;
  gold.envMap = stagePicture.texture;
  gold.needsUpdate = true;
}
const ears = new THREE.Vector3();
const screen: Screen = { w: 0, h: 0, top: 0, bottom: 0, map: [0, 0, 0, 0] };
/** What is left free around the bubble: the map (right on a computer, left on a phone) and the buttons. */
function readScreen(touch: boolean): Screen {
  const [w, h] = [window.innerWidth, window.innerHeight];
  const pinned = !!useRoute.getState().dest;
  const map = Math.round(touch ? Math.max(92, Math.min(140, w * 0.3, h * 0.26)) : Math.max(132, Math.min(220, w * 0.2, h * 0.235))) + 28;
  Object.assign(screen, { w, h, top: touch ? 60 : 56, bottom: touch ? 16 : 84, map: touch ? [0, 0, pinned ? 280 : map, map + (pinned ? 104 : 42)] : [w - map - 24, 0, w, map + (pinned ? 110 : 44)] });
  return screen;
}

export function Goldie({ home, talks, lowPower }: { home: Point; talks: boolean; lowPower: boolean }) {
  const parts = useMemo(() => dogParts(lowPower ? 0.42 : 0.62), [lowPower]);
  useEffect(() => () => disposeDog(parts), [parts]);
  const mats = useMemo(() => ({
    gold: new THREE.MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: 0.09, envMapIntensity: 1.55, emissive: "#ff9d1e", emissiveIntensity: 0.14 }),
    dark: new THREE.MeshStandardMaterial({ color: "#14110d", roughness: 0.12, metalness: 0.1 }),
    shine: new THREE.MeshBasicMaterial({ color: "#ffffff" }),
    green: new THREE.MeshStandardMaterial({ color: "#1f6a50", roughness: 0.2, metalness: 0.4 }),
  }), []);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);

  const root = useRef<THREE.Group>(null);
  const hips = useRef<THREE.Group>(null);
  const torso = useRef<THREE.Group>(null);
  const neck = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const tail = useRef<THREE.Group>(null);
  const eyes = useRef<THREE.Group>(null);
  const legs = useRef<(THREE.Group | null)[]>([]);
  const hit = useRef<THREE.Mesh>(null);
  const target = useMemo<InteractionTarget>(() => ({ key: "goldie", kind: "goldie", label: "Goldie" }), []);
  useInteractable(hit, target);

  const me = useRef({
    x: home[0], z: home[1], yaw: Math.PI, speed: 0, gait: 0, sit: 1, still: 0,
    steps: [] as Point[], plan: 0, spot: null as Point | null, spotFor: "", waiting: false, heel: 0, lastX: 0, lastZ: 0, vx: 0, vz: 0, calm: null as boolean | null,
    neckYaw: 0, neckPitch: 0, blink: 2, greeted: false, called: 0, bx: 0, by: 0,
  });
  const p = useRef<Pose>({ hipY: 0, tilt: 0, legs: [0, 0, 0, 0], bob: 0 });

  useEffect(() => {
    useGoldie.setState({ on: true, talks });
    return () => {
      useGoldie.getState().stop();
      useGoldie.setState({ on: false });
    };
  }, [talks]);

  useFrame(({ clock, camera }, delta) => {
    const m = me.current;
    const g = useGoldie.getState();
    const ui = useStoreUi.getState();
    const dt = Math.min(delta, 0.05);
    const you = mapLive.player;
    m.calm ??= prefersReducedMotion();
    const t = clock.elapsedTime;
    const gap = you.valid ? Math.hypot(you.x - m.x, you.z - m.z) : 0;
    const walking = ui.locked && ui.ready && !ui.avatarPickerOpen;
    // The shopper is typing to him: he sits down in front of them and listens.
    const listening = m.greeted && !ui.locked && useAgent.getState().open && g.phase === "free";
    if (!listening && m.spotFor === "listen") m.spotFor = "";

    if (g.phase === "calling" && walking && you.valid) g.begin();
    if (walking && !m.greeted) {
      m.greeted = true;
      if (g.phase === "free") g.tell({ text: !talks ? RESTING : ui.touchMode ? "Hi, I'm Goldie and I stay with you! Tap my button and ask me anything." : "Hi, I'm Goldie and I stay with you! Press T and ask me anything." });
      m.called = t + 14;
      playWoof();
    }
    // A greeting or a short note goes after a while; what he tells at a shelf stays.
    if (m.called && t > m.called) {
      m.called = 0;
      if (useGoldie.getState().phase === "free") g.tell(null);
    }

    // A phone held upright sees less to the sides.
    const tall = window.innerWidth < window.innerHeight;
    const room = tall ? 0.4 : 1;
    // How the shopper walks, evened out.
    if (you.valid && dt > 0) {
      const jump = Math.hypot(you.x - m.lastX, you.z - m.lastZ) > 2;
      m.vx = ease(m.vx, jump ? 0 : (you.x - m.lastX) / dt, 8, dt);
      m.vz = ease(m.vz, jump ? 0 : (you.z - m.lastZ) / dt, 8, dt);
      m.lastX = you.x;
      m.lastZ = you.z;
    }

    // ── where to
    const { route, dest } = useRoute.getState();
    let want: Point = [m.x, m.z];
    let lookX = you.x;
    let lookZ = you.z;
    let lookY = 1.5;
    if (g.phase === "calling" && you.valid) {
      if (m.spotFor !== `call:${g.wanted}`) {
        m.spotFor = `call:${g.wanted}`;
        const [fx, fz] = forwardXZ(you.yaw);
        m.spot = freeSpot(you.x + fx * 2.9 + fz * 0.5 * room, you.z + fz * 2.9 - fx * 0.5 * room);
        playWoof();
      }
      want = m.spot ?? want;
    } else if (listening && you.valid) {
      if (m.spotFor !== "listen") {
        m.spotFor = "listen";
        const [fx, fz] = forwardXZ(you.yaw);
        m.spot = freeSpot(you.x + fx * 3 + fz * 1.1 * room, you.z + fz * 3 - fx * 1.1 * room);
      }
      want = m.spot ?? want;
    } else if (route && dest && you.valid) {
      const seat = `${dest.id}:${dest.x}:${dest.z}`;
      if (m.spotFor !== seat) {
        // His place beside the goal: on whichever side there is room, close to it, so both are in the picture.
        m.spotFor = seat;
        const [fx, fz] = forwardXZ(dest.yaw);
        const sides = [1, -1].map((s) => freeSpot(dest.x - fz * 1.0 * s + fx * 1.3, dest.z + fx * 1.0 * s + fz * 1.3)).filter((q): q is Point => !!q && Math.hypot(q[0] - dest.x, q[1] - dest.z) > 0.8);
        m.spot = sides[0] ?? [dest.x, dest.z];
      }
      const total = pathLength(route.points);
      const done = total - progress(route.points, you.x, you.z).left;
      // Only someone who is ahead can wait; when the shopper is nearer to the goal he runs.
      const first = Math.hypot(dest.x - m.x, dest.z - m.z) < Math.hypot(dest.x - you.x, dest.z - you.z) - 1;
      if (first && (m.waiting ? gap > CLOSE_AGAIN : gap > TOO_FAR)) {
        if (!m.waiting) {
          g.tell({ text: "Over here! I'll wait for you." });
          playWoof();
        }
        m.waiting = true;
      } else {
        if (m.waiting && g.goal) g.tell({ text: `Follow me to “${g.goal.title}”!` });
        m.waiting = false;
        want = done + AHEAD >= total - 0.4 && m.spot ? m.spot : pointAt(route.points, done + AHEAD);
      }
    } else if (g.phase === "there" && g.goal) {
      want = m.spot ?? want;
      // Looks at the goal, then at the shopper, and back.
      if (t % 5 < 2) [lookX, lookY, lookZ] = g.goal.look;
      if (you.valid && Math.hypot(you.x - g.goal.place.x, you.z - g.goal.place.z) > LEFT_BEHIND) g.stop();
    } else if (walking && you.valid) {
      // Always at their side: where they see him, wherever they walk and turn.
      m.waiting = false;
      if (gap > LOST) {
        const [fx, fz] = forwardXZ(you.yaw);
        [m.x, m.z] = freeSpot(you.x - fx * 2.2 - fz * 0.8, you.z - fz * 2.2 + fx * 0.8) ?? [you.x, you.z];
        m.steps = [];
        m.spot = null;
      }
      m.heel -= dt;
      const going = Math.hypot(m.vx, m.vz);
      if (m.spotFor !== "heel") {
        m.spotFor = "heel";
        m.spot = null;
      }
      if (m.heel <= 0) {
        m.heel = 0.12;
        if (going > 0.5 || !comfortable(you, m.x, m.z, tall)) m.spot = heelSpot(you, [m.x, m.z], [m.vx, m.vz], tall, freeSpot);
        else m.spot = null;
      }
      if (m.spot) want = around(you, [m.x, m.z], m.spot);
    }
    // The trolley rolls towards him: a step to the side he is on (on the way he simply runs on).
    if (you.valid && walking && gap < 2.6 && (g.phase !== "leading" || m.waiting)) {
      const [fx, fz] = forwardXZ(you.yaw);
      const ahead = (m.x - you.x) * fx + (m.z - you.z) * fz;
      const beside = -(m.x - you.x) * fz + (m.z - you.z) * fx;
      if (ahead > -0.7 && ahead < 2.1 && Math.abs(beside) < 0.95) {
        for (const s of beside >= 0 ? [1, -1] : [-1, 1]) {
          const away = freeSpot(you.x + fx * ahead - fz * 1.25 * s, you.z + fz * ahead + fx * 1.25 * s);
          if (!away || Math.hypot(away[0] - you.x, away[1] - you.z) < 0.8) continue;
          want = away;
          break;
        }
      }
    }

    // ── his own way there, around everything that stands in between
    m.plan -= dt;
    const goalMoved = m.steps.length ? Math.hypot(m.steps[m.steps.length - 1]![0] - want[0], m.steps[m.steps.length - 1]![1] - want[1]) : Infinity;
    if (m.plan <= 0 && goalMoved > 0.12) {
      m.steps = stepsBetween([m.x, m.z], want);
      m.plan = m.steps.length > 1 ? 0.5 : 0.12;
    }
    let left = 0;
    for (let i = 0, [ax, az] = [m.x, m.z]; i < m.steps.length; i++) {
      left += Math.hypot(m.steps[i]![0] - ax, m.steps[i]![1] - az);
      [ax, az] = m.steps[i]!;
    }
    m.speed = ease(m.speed, left > 0.12 ? Math.min(TOP_SPEED, 0.5 + left * 2.4) : 0, 9, dt);
    const next = m.steps[0];
    if (next && left > 0.05) {
      const d = Math.hypot(next[0] - m.x, next[1] - m.z);
      const go = Math.min(d, m.speed * dt);
      if (d > 1e-4) {
        m.x += ((next[0] - m.x) / d) * go;
        m.z += ((next[1] - m.z) / d) * go;
        m.gait += stride(go);
      }
      if (d - go < 0.08 && m.steps.length > 1) m.steps.shift();
      if (m.speed > 0.25 && d > 0.05) m.yaw += wrap(Math.atan2(-(next[1] - m.z), next[0] - m.x) - m.yaw) * (1 - Math.exp(-11 * dt));
    }
    const still = left <= 0.12;
    m.still = still ? m.still + dt : 0;
    const facing = Math.atan2(-(lookZ - m.z), lookX - m.x);
    if (still && you.valid) {
      // Turns his body only when what he looks at is behind him; the rest is done by the head.
      const off = wrap(facing - m.yaw);
      if (Math.abs(off) > 0.75) m.yaw += off * (1 - Math.exp(-4 * dt));
    }
    m.sit = ease(m.sit, still && (m.still > 0.55 || g.phase === "there") ? 1 : 0, still ? 5.5 : 12, dt);

    mirrorStage(mats.gold);

    // ── the body
    const r = root.current;
    if (!r) return;
    const trot = Math.min(1, m.speed / 2.4) * (still ? 0 : 1);
    const q = pose(m.sit, m.gait, trot, p.current);
    r.position.set(m.x, MALL_FLOOR_Y + (m.calm ? 0 : q.bob), m.z);
    r.rotation.y = m.yaw;
    hips.current!.position.y = q.hipY;
    torso.current!.rotation.z = q.tilt + (m.calm ? 0 : Math.sin(m.gait * 2) * 0.03 * trot);
    legs.current.forEach((l, i) => l && (l.rotation.z = q.legs[i]!));
    const happy = g.phase !== "free" || m.called > 0;
    const wag = m.calm ? 0 : Math.sin(t * (happy ? 15 : 7)) * (happy ? 0.55 : 0.25);
    tail.current!.rotation.set(wag, 0, -0.15);
    // Head: towards what he looks at, as far as a neck turns; while running, ahead with a glance back now and then.
    const glance = still || (trot > 0 && Math.sin(t * 1.3) > 0.75);
    const side = glance ? Math.max(-1.15, Math.min(1.15, wrap(facing - m.yaw))) : 0;
    const up = glance ? Math.max(-0.35, Math.min(0.55, Math.atan2(lookY - 0.85, Math.max(0.7, Math.hypot(lookX - m.x, lookZ - m.z))))) : 0;
    m.neckYaw = ease(m.neckYaw, side, 7, dt);
    m.neckPitch = ease(m.neckPitch, up, 7, dt);
    const nod = m.calm ? 0 : Math.sin(t * 2.1) * 0.03 + (g.say && still ? Math.sin(t * 7.5) * 0.035 : 0);
    neck.current!.rotation.set(0, m.neckYaw * 0.45, -q.tilt * 0.75);
    head.current!.rotation.set(m.neckYaw * 0.12, m.neckYaw * 0.55, m.neckPitch - q.tilt * 0.25 + nod, "YZX");
    // ── his words, at his ears
    const el = bubble.el;
    if (el && bubble.w) {
      camera.updateMatrixWorld();
      head.current!.getWorldPosition(ears);
      ears.y += 0.3;
      const right = (ears.x - camera.position.x) * Math.cos(you.yaw) - (ears.z - camera.position.z) * Math.sin(you.yaw) > 0;
      ears.project(camera);
      const s = readScreen(ui.touchMode);
      const b = placeBubble(ears.z < 1 ? { x: (ears.x * 0.5 + 0.5) * s.w, y: (0.5 - ears.y * 0.5) * s.h } : null, right, bubble.w, bubble.h, s);
      m.bx = bubble.fresh ? b.left : ease(m.bx, b.left, 16, dt);
      m.by = bubble.fresh ? b.top : ease(m.by, b.top, 16, dt);
      bubble.fresh = false;
      el.style.transform = `translate3d(${m.bx.toFixed(1)}px, ${m.by.toFixed(1)}px, 0)`;
      el.style.setProperty("--tail", `${(b.side === "down" ? b.tail + b.left - m.bx : b.tail).toFixed(1)}px`);
      if (el.dataset.side !== b.side) el.dataset.side = b.side;
      if (el.style.visibility) el.style.visibility = "";
    }
    m.blink -= dt;
    if (m.blink < -0.12) m.blink = 2.2 + ((t * 7.3) % 1) * 3;
    eyes.current!.scale.y = m.blink < 0 ? 0.12 : 1;
  });

  const { hip, shoulder, neck: nk, head: hd, tail: tl } = JOINT;
  const eye = (s: 1 | -1) => (
    <group key={s} position={at([1.56, 3.13, s * 0.21], hd)}>
      <mesh material={mats.dark}><sphereGeometry args={[0.115 * S, 18, 14]} /></mesh>
      <mesh material={mats.shine} position={[0.075 * S, 0.055 * S, s * 0.02 * S]}><sphereGeometry args={[0.036 * S, 8, 6]} /></mesh>
    </group>
  );
  return (
    <group ref={root} position={[home[0], MALL_FLOOR_Y, home[1]]} rotation-y={Math.PI} name="goldie">
      {/* What the crosshair catches: "Talk to Goldie". */}
      <mesh ref={hit} position-y={0.5} visible={false}><boxGeometry args={[1, 1, 0.5]} /></mesh>
      <group ref={hips} position={[hip[0] * S, hip[1] * S, 0]}>
        <group ref={torso}>
          <mesh geometry={parts.body} material={mats.gold} castShadow />
          <group ref={neck} position={between(hip, nk)}>
            <mesh geometry={parts.neck} material={mats.gold} castShadow />
            <mesh material={mats.green} position={at([0.9, 2.04, 0], nk)} rotation={[Math.PI / 2, -0.3, 0]}><torusGeometry args={[0.32 * S, 0.055 * S, 10, 28]} /></mesh>
            <mesh material={mats.gold} position={at([1.27, 1.87, 0], nk)} rotation={[0, 0, Math.PI / 2 - 0.25]}><cylinderGeometry args={[0.15 * S, 0.15 * S, 0.04 * S, 20]} /></mesh>
            <group ref={head} position={between(nk, hd)}>
              <mesh geometry={parts.head} material={mats.gold} castShadow />
              <group ref={eyes} position={at([1.56, 3.13, 0], hd)}><group position={at(hd, [1.56, 3.13, 0])}>{eye(1)}{eye(-1)}</group></group>
              <mesh material={mats.dark} position={at([2.2, 2.72, 0], hd)} scale={[0.8, 0.8, 1.15]}><sphereGeometry args={[0.105 * S, 16, 12]} /></mesh>
            </group>
          </group>
          <group ref={tail} position={between(hip, tl)}><mesh geometry={parts.tail} material={mats.gold} castShadow /></group>
          {parts.front.map((geo, i) => <group key={i} ref={(el) => { legs.current[i] = el; }} position={between(hip, shoulder)}><mesh geometry={geo} material={mats.gold} castShadow /></group>)}
        </group>
        {parts.back.map((geo, i) => <group key={i} ref={(el) => { legs.current[i + 2] = el; }}><mesh geometry={geo} material={mats.gold} castShadow /></group>)}
      </group>
    </group>
  );
}
