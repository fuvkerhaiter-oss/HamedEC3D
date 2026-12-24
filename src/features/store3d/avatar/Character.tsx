"use client";

/**
 * One character: a skinned shape (build.ts) that stands, walks, pushes a trolley or dances (dances.ts). What it does is
 * written into a `Life` by whoever owns it, so nothing here causes a render while it moves.
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import type { DanceId, Look } from "@/lib/club/wardrobe";
import { borrowShape, returnShape } from "./build";
import { dancePose, proudPose, standPose, walkPose } from "./dances";
import { avatarMaterial } from "./material";
import { applyPose, J, makeRig, mixPose, newPose, type Rig } from "./rig";
import { Confetti, GoldCup } from "./Sparkle";

export interface Life {
  /** Metres per second over the floor (walking). */
  speed: number;
  /** Both hands on a trolley. */
  push: boolean;
  dance: DanceId | null;
  /** Seconds the dance has been going on; the owner may set it to 0 to start again. */
  time: number;
  /** Stands like a figure in a shop window. */
  proud?: boolean;
  /** Nobody can see it: it keeps still and costs nothing. */
  asleep?: boolean;
}
export const newLife = (more: Partial<Life> = {}): Life => ({ speed: 0, push: false, dance: null, time: 0, ...more });

const HERE = new THREE.Matrix4();
/** Room for jumps and wings, so a character never disappears at the edge of the picture. */
const ROOM = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.5);
const FADE = 0.3; // seconds from one way of moving to the next
const STRIDE = 0.72; // metres per step
const NOTHING = () => null;

export function Character({ look, life, q = 1, dummy = false, shadow = true }: { look: Look; life: RefObject<Life>; q?: number; dummy?: boolean; shadow?: boolean }) {
  // Everything about how it looks except the dance decides the shape.
  const key = `${look.avatar}|${look.outfit}|${look.hat}|${look.back}|${look.skin}|${look.hair}|${look.cut}|${look.color}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for the look
  const worn = useMemo(() => look, [key]);
  const mesh = useRef<THREE.SkinnedMesh | null>(null);
  const holder = useRef<THREE.Group>(null);
  const rig = useRef<Rig | null>(null);
  const [now, from] = useMemo(() => [newPose(), newPose()], []);
  const state = useRef({ mode: "", fade: 1, steps: 0, much: 0, wait: 0, blinkAt: 1, blink: 0 });
  const party = useRef<{ dance: DanceId | null; time: number }>({ dance: null, time: 0 });

  useLayoutEffect(() => {
    const shape = borrowShape(worn, q, dummy);
    const r = makeRig(worn.avatar, shape.wings);
    const m = new THREE.SkinnedMesh(shape.geometry, avatarMaterial());
    m.add(r.bones[J.root]!);
    m.bind(r.skeleton, HERE);
    m.boundingSphere = ROOM;
    m.raycast = NOTHING; // the crosshair goes through
    m.castShadow = shadow;
    m.receiveShadow = true;
    holder.current?.add(m);
    mesh.current = m;
    rig.current = r;
    const st = state.current;
    if (!st.wait) st.wait = 1 + ((worn.skin * 7 + worn.hair * 3 + worn.outfit.length) % 11) * 0.7;
    if (st.mode === "") standPose(now, st.wait);
    applyPose(r, now, 0);
    return () => {
      m.removeFromParent();
      r.skeleton.dispose();
      mesh.current = null;
      rig.current = null;
      returnShape(worn, q, dummy);
    };
  }, [worn, q, dummy, shadow, now]);

  useFrame(({ clock }, delta) => {
    const [r, l] = [rig.current, life.current];
    if (!r || !l || l.asleep) return;
    const dt = Math.min(delta, 0.1);
    const st = state.current;
    const t = clock.elapsedTime + st.wait;
    const mode = l.dance ?? (l.proud ? "proud" : l.push ? "push" : "walk");
    if (mode !== st.mode) {
      from.set(now);
      st.fade = st.mode === "" ? 1 : 0;
      st.mode = mode;
    }
    const much = Math.min(1, l.speed / 1.6);
    st.much += (much - st.much) * (1 - Math.exp(-9 * dt));
    st.steps += (l.speed * dt * Math.PI) / STRIDE;
    if (l.dance) {
      l.time += dt;
      dancePose(now, l.dance, l.time);
    } else if (l.proud) proudPose(now);
    else walkPose(now, st.steps, st.much, l.push, t);
    if (st.fade < 1) {
      st.fade = Math.min(1, st.fade + dt / FADE);
      mixPose(now, from, now, st.fade * st.fade * (3 - 2 * st.fade));
    }
    // Eyes close for a moment every few seconds.
    if (t > st.blinkAt) {
      st.blink = 1;
      st.blinkAt = t + 1.8 + ((t * 7.3) % 1) * 3.4;
    }
    st.blink = Math.max(0, st.blink - dt / 0.14);
    applyPose(r, now, dummy ? 0 : Math.sin(Math.min(1, st.blink) * Math.PI));
    party.current.dance = l.dance;
    party.current.time = l.time;
  });
  useEffect(() => () => void (state.current.mode = ""), []);

  return (
    <group ref={holder}>
      <Confetti party={party} />
      <GoldCup party={party} rig={rig} />
    </group>
  );
}
