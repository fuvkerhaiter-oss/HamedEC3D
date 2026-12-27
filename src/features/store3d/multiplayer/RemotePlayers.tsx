"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { Billboard, useGLTF } from "@react-three/drei";
import { Text } from "../Text";
import { ASSETS } from "../assets/registry";
import { MALL_FLOOR_Y } from "../env/mall";
import { Character, newLife, type Life } from "../avatar/Character";
import { self } from "../self";
import { basketSlot, TROLLEY, unitJitter } from "../trolley/geometry";
import { ITEM_BOX, itemMaterial, useBasketUnits, type TrolleyCatalog } from "../trolley/visuals";
import { emoteDef, emoteMs, type EmoteId } from "./emotes";
import { remoteEmotes, remotePoses, sendPose, setListener, setMyBasket, setVoicePosition, STEP_MS, useNet, voiceLevel, type Member } from "./net";

/** Nearer than this (m) somebody stands in my place: I would look out of their head. They are not drawn then. */
const TOO_CLOSE = 0.85;
const EYE_HEIGHT = 1.6; // poses are camera positions; feet are this far below
/** Same place as my own trolley: in front of the shopper, origin on the floor (avatar-local, front = -Z). */
export const TROLLEY_Z = TROLLEY.offsetFromPlayer[2];
const dir = new THREE.Vector3();
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

const RING = new THREE.TorusGeometry(0.34, 0.025, 6, 32);
const DOT = new THREE.SphereGeometry(0.03, 8, 6);
const MIC = new THREE.MeshBasicMaterial({ color: "#3bdc7a" });

/** Other shoppers in my room (each pushing a trolley with what they picked) + sends my own pose and basket. */
export function RemotePlayers({ tc, lowPower = false }: { tc: TrolleyCatalog; lowPower?: boolean }) {
  const members = useNet((s) => s.members);
  const camera = useThree((s) => s.camera);
  const { scene } = useGLTF(ASSETS.trolley.url);
  const units = useBasketUnits(tc);
  useEffect(() => setMyBasket(units.map((u) => u.productId)), [units]);
  useFrame(() => {
    camera.getWorldDirection(dir);
    // While they dance, the camera stands in front of the shopper: the others get where the shopper is.
    const seen = self.shown > 0;
    const { x, y, z } = seen ? self : camera.position;
    sendPose(x, y, z, seen ? self.yaw : Math.atan2(-dir.x, -dir.z), performance.now());
    setListener(x, y, z, dir.x, dir.z);
  });
  return <>{members.map((m) => <Avatar key={m.id} member={m} trolley={scene} tc={tc} lowPower={lowPower} />)}</>;
}

function Avatar({ member, trolley, tc, lowPower }: { member: Member; trolley: THREE.Object3D; tc: TrolleyCatalog; lowPower: boolean }) {
  const root = useRef<THREE.Group>(null);
  const life = useRef<Life>(newLife({ push: true }));
  const emoteBadge = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const cart = useRef<THREE.Group>(null);
  const plus = useRef<THREE.Group>(null);
  const placed = useRef(false);
  const motion = useRef({ step: 0, left: 0, speed: 0, jiggle: 0, popId: 0, popAt: -10, since: 0, away: 0 });
  const [activeEmote, setActiveEmote] = useState<EmoteId | null>(null);
  const ringMat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#3bdc7a", transparent: true, opacity: 0 }), []);
  const model = useMemo(() => {
    const s = trolley.clone(true);
    s.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.castShadow = ASSETS.trolley.castShadow;
    });
    return s;
  }, [trolley]);

  // "+N" pops over their head when they grab something (state adjusted during render, React's documented pattern).
  const count = member.basket.length;
  const [prevCount, setPrevCount] = useState(count);
  const [pop, setPop] = useState<{ n: number; id: number } | null>(null);
  if (count !== prevCount) {
    setPrevCount(count);
    if (count > prevCount) setPop((p) => ({ n: count - prevCount, id: (p?.id ?? 0) + 1 }));
  }

  // Unit keys stay stable as items are added, so only the new ones drop in.
  const items = useMemo(() => {
    const seen = new Map<string, number>();
    return member.basket.map((productId) => {
      const n = seen.get(productId) ?? 0;
      seen.set(productId, n + 1);
      return { key: `${productId}#${n}`, productId };
    });
  }, [member.basket]);

  useFrame((state, delta) => {
    const g = root.current;
    const r = remotePoses.get(member.id);
    if (!g) return;
    g.visible = !!r;
    if (!r) return;
    const [x, y, z, yaw] = r.pose;
    const feet = y - EYE_HEIGHT + MALL_FLOOR_Y; // the floor one sees lies a little above the one one walks on
    const mo = motion.current;
    const dt = Math.min(delta, 0.1);
    if (!placed.current) {
      g.position.set(x, feet, z);
      g.rotation.y = yaw;
      placed.current = true;
    } else {
      // A new place comes five times a second; they walk there evenly until the next one (a little longer, so nobody stutters).
      if (mo.step !== r.at) {
        mo.step = r.at;
        mo.left = (STEP_MS * 1.25) / 1000;
      }
      const far = Math.hypot(x - g.position.x, z - g.position.z) > 6; // the lift, the map: not a walk
      const k = far ? 1 : Math.min(1, dt / Math.max(dt, mo.left));
      mo.left = Math.max(0, mo.left - dt);
      const dx = (x - g.position.x) * k;
      const dz = (z - g.position.z) * k;
      g.position.x += dx;
      g.position.y += (feet - g.position.y) * k;
      g.position.z += dz;
      g.rotation.y += wrap(yaw - g.rotation.y) * k;
      mo.speed += ((far ? 0 : Math.hypot(dx, dz) / Math.max(dt, 1e-3)) - mo.speed) * 0.2;
    }
    const { x: cx, z: cz } = state.camera.position;
    g.visible = Math.hypot(g.position.x - cx, g.position.z - cz) > TOO_CLOSE;
    setVoicePosition(member.id, g.position.x, g.position.y + EYE_HEIGHT, g.position.z);
    const level = voiceLevel(member.id);
    const rm = ring.current?.material as THREE.MeshBasicMaterial | undefined;
    if (rm) rm.opacity += ((level > 0.08 ? 0.9 : 0) - rm.opacity) * 0.3;
    ring.current?.scale.setScalar(1 + level * 0.4);

    // Trolley rattle while rolling + a bounce whenever something lands in it.
    const t = state.clock.elapsedTime;
    if (pop && pop.id !== mo.popId) {
      mo.popId = pop.id;
      mo.popAt = t;
      mo.jiggle = 1;
    }
    mo.jiggle *= Math.exp(-4 * dt);
    const rolling = Math.min(1, mo.speed / 2);
    const c = cart.current;
    if (c) {
      c.rotation.z = Math.sin(t * 38) * 0.04 * mo.jiggle + Math.sin(t * 9) * 0.008 * rolling;
      c.rotation.x = Math.sin(t * 31) * 0.02 * mo.jiggle;
      c.position.y = Math.abs(Math.sin(t * 14)) * 0.06 * mo.jiggle + Math.abs(Math.sin(t * 17)) * 0.004 * rolling;
    }
    const p = plus.current;
    if (p) {
      const a = t - mo.popAt;
      p.visible = a < 1.3;
      p.position.y = 2.15 + a * 0.45;
      p.scale.setScalar(a < 0.18 ? (a / 0.18) * 1.3 : 1.3 - Math.min(0.3, (a - 0.18) * 1.5));
    }

    // Dances are seen by everyone in the room; the trolley rolls out of the way.
    const em = remoteEmotes.get(member.id);
    const dance = em && performance.now() - em.startedAt < emoteMs(em.emote) ? em.emote : null;
    if (dance !== activeEmote) setActiveEmote(dance);
    const l = life.current;
    if (em && dance && mo.since !== em.startedAt) {
      mo.since = em.startedAt;
      l.time = 0;
    }
    l.dance = dance;
    l.speed = mo.speed;
    mo.away += ((dance ? 0.75 : 0) - mo.away) * (1 - Math.exp(-6 * dt));
    if (c) c.position.z = TROLLEY_Z - mo.away;
    l.push = mo.away < 0.15;
    const eb = emoteBadge.current;
    if (eb) {
      eb.visible = !!dance;
      if (dance) eb.position.y = 2.12 + Math.sin(t * 5) * 0.04;
    }
  });

  return (
    <group ref={root} visible={false}>
      <Character look={member.look} life={life} q={lowPower ? 0.45 : 0.7} shadow={!lowPower} />
      <group ref={cart} position={[0, 0, TROLLEY_Z]}>
        <primitive object={model} scale={ASSETS.trolley.scale} rotation={ASSETS.trolley.rotation} position={ASSETS.trolley.position} />
        {items.map((it, i) => (
          <BasketItem key={it.key} unitKey={it.key} index={i} visual={tc.visuals.get(it.productId)} />
        ))}
      </group>
      <mesh ref={ring} geometry={RING} material={ringMat} position={[0, 0.03, 0]} rotation-x={Math.PI / 2} />
      <Billboard position={[0, 1.88, 0]}>
        <Text fontSize={0.13} color="#ffffff" outlineWidth={0.012} outlineColor="#111513" anchorX="center" anchorY="middle">
          {member.name}
        </Text>
        {count > 0 && (
          <Text position={[0, -0.13, 0]} fontSize={0.085} color="#ffc94d" outlineWidth={0.01} outlineColor="#111513" anchorX="center" anchorY="middle">
            {`${count}${count >= TROLLEY.maxVisibleItems ? "+" : ""} item${count === 1 ? "" : "s"} in trolley`}
          </Text>
        )}
        {/* Mic-open badge (troika's default font has no emoji). */}
        {member.mic && <mesh geometry={DOT} material={MIC} position={[0, 0.15, 0]} scale={1.6} />}
      </Billboard>
      <Billboard ref={plus} visible={false}>
        {pop && (
          <Text fontSize={0.2} color="#3bdc7a" outlineWidth={0.018} outlineColor="#111513" anchorX="center" anchorY="middle">
            {`+${pop.n}`}
          </Text>
        )}
      </Billboard>
      <Billboard ref={emoteBadge} visible={false} position={[0, 2.12, 0]}>
        {activeEmote && (
          <Text fontSize={0.16} color="#ffd22b" outlineWidth={0.016} outlineColor="#111513" anchorX="center" anchorY="middle" fontWeight={800}>
            {emoteDef(activeEmote).badge}
          </Text>
        )}
      </Billboard>
    </group>
  );
}

/** One unit in another shopper's basket: drops in from above with a squashy bounce, then rests. */
function BasketItem({ unitKey, index, visual }: { unitKey: string; index: number; visual: { color: string; h: number; w: number } | undefined }) {
  const ref = useRef<THREE.Mesh>(null);
  const born = useRef<number | null>(null);
  const slot = basketSlot(index);
  useFrame((state) => {
    const m = ref.current;
    if (!m || !slot || !visual) return;
    born.current ??= state.clock.elapsedTime;
    const a = state.clock.elapsedTime - born.current;
    if (a > 1) return; // settled: no per-frame work
    const h = visual.h * TROLLEY.itemScale;
    const w = visual.w * TROLLEY.itemScale;
    const fall = Math.min(1, a / 0.35);
    const drop = (1 - fall * fall) * 0.9; // accelerate down from 0.9 m above the basket
    const bounce = fall < 1 ? 0 : Math.exp(-7 * (a - 0.35)) * Math.sin((a - 0.35) * 22); // landing wobble
    m.position.y = slot[1] + h / 2 + drop;
    m.scale.set(w * (1 + bounce * 0.25), h * (1 - bounce * 0.3), w * (1 + bounce * 0.25));
    m.rotation.y = unitJitter(unitKey) + (1 - fall) * 3;
  });
  if (!slot || !visual) return null;
  const h = visual.h * TROLLEY.itemScale;
  const w = visual.w * TROLLEY.itemScale;
  return (
    <mesh
      ref={ref}
      geometry={ITEM_BOX}
      material={itemMaterial(visual.color)}
      position={[slot[0], slot[1] + h / 2, slot[2]]}
      rotation-y={unitJitter(unitKey)}
      scale={[w, h, w]}
    />
  );
}
