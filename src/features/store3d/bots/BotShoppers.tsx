"use client";

/**
 * 5 demo bot shoppers (dev by default, see `botsEnabled` in ./bots). The same characters as real shoppers
 * (avatar/Character) plus a little antenna and a "Bot · name" tag so nobody mistakes them for real
 * customers. One useFrame drives all of them; geometry and materials are shared; nothing here touches the
 * cart, orders, stock, prices or the network.
 */
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { Text } from "../Text";
import { mapLive } from "../map/map-live";
import { Billboard, useGLTF } from "@react-three/drei";
import { ASSETS } from "../assets/registry";
import { Near } from "../Baked";
import type { Rect } from "../collision";
import { MALL_FLOOR_Y } from "../env/mall";
import type { EnvLayout } from "../env/types";
import { cleanLook, type DanceId, type Look } from "@/lib/club/wardrobe";
import { Character, newLife, type Life } from "../avatar/Character";
import { TROLLEY_Z } from "../multiplayer/RemotePlayers";
import { BOT_COUNT, PERSONAS, botLabel, botPose, buildBotWorld, createBots, newPose, stepBots, type Bot, type BotPose, type BotWorld, type PlayerSpot } from "./bots";

const ANTENNA = {
  stick: new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6),
  ball: new THREE.SphereGeometry(0.045, 10, 8),
  stickMat: new THREE.MeshStandardMaterial({ color: "#3a3f3c", roughness: 0.5 }),
};
/** Bots show off the wardrobe: from simple to pro. */
const WEARS: Partial<Look>[] = [
  { outfit: "summer", hat: "shades", cut: 2, hair: 4, dance: "cheer" },
  { outfit: "hoodie", hat: "headphones", cut: 3, hair: 0, skin: 4, dance: "robot" },
  { outfit: "sport", hat: "cap", hair: 2, dance: "shuffle" },
  { outfit: "gala", cut: 1, hair: 1, skin: 3, dance: "spin" },
  { outfit: "explorer", hat: "explorer", back: "pack", cut: 2, hair: 5, dance: "dance" },
];

type TroikaText = THREE.Mesh & { text: string; sync: () => void };

interface BotRefs {
  root: THREE.Group | null;
  body: THREE.Group | null;
  cart: THREE.Group | null;
  bulb: THREE.Mesh | null;
  say: TroikaText | null;
  said: string;
}

/** A bot's character. It hands its `Life` to the simulation, which moves it. */
function BotBody({ look, shadow, at, meet }: { look: Look; shadow: boolean; at: number; meet: (at: number, life: Life) => void }) {
  const life = useRef<Life>(newLife({ push: true }));
  useLayoutEffect(() => meet(at, life.current), [meet, at]);
  return <Character look={look} life={life} q={0.45} shadow={shadow} />;
}

export function BotShoppers({ env, obstacles, spawn, lowPower = false }: { env: EnvLayout; obstacles: readonly Rect[]; spawn: [number, number]; lowPower?: boolean }) {
  const { scene } = useGLTF(ASSETS.trolley.url);
  // Mutable simulation state lives in refs and is only touched inside useFrame / ref callbacks.
  const sim = useRef<{ world: BotWorld; bots: Bot[]; pose: BotPose; player: PlayerSpot } | null>(null);
  const parts = useRef<BotRefs[]>(PERSONAS.slice(0, BOT_COUNT).map(() => ({ root: null, body: null, cart: null, bulb: null, say: null, said: "" })));
  const lives = useRef<Life[]>([]);
  const meet = useCallback((at: number, life: Life) => void (lives.current[at] = life), []);
  const looks = useMemo(
    () =>
      PERSONAS.slice(0, BOT_COUNT).map((p, i) => {
        const look = cleanLook({ ...WEARS[i % WEARS.length], avatar: p.avatar, color: p.color });
        const bulb = new THREE.MeshStandardMaterial({ color: p.color, emissive: p.color, emissiveIntensity: 0.8 });
        const trolley = scene.clone(true);
        trolley.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) m.castShadow = false; // thin wire: hardly any shadow, but six more trolleys to draw
        });
        return { look, bulb, trolley };
      }),
    [scene],
  );

  useFrame((state, delta) => {
    // Built on the first frame (grid + paths, a few ms), then only stepped.
    if (!sim.current) {
      const world = buildBotWorld(env, obstacles, spawn);
      sim.current = { world, bots: createBots(world, (Date.now() % 100000) + 1), pose: newPose(), player: { x: 0, z: 0, active: true } };
    }
    const { world, bots, pose, player } = sim.current;
    player.x = state.camera.position.x;
    player.z = state.camera.position.z;
    stepBots(bots, world, delta, player);
    // Minimap dots (same array every frame).
    for (let i = 0; i < bots.length; i++) {
      const b = bots[i]!;
      const d = (mapLive.bots[i] ??= { x: 0, z: 0, color: b.persona.color, name: b.persona.name });
      d.x = b.motion.x;
      d.z = b.motion.z;
    }
    mapLive.bots.length = bots.length;
    const t = state.clock.elapsedTime;
    for (let i = 0; i < bots.length; i++) {
      const b = bots[i]!;
      const r = parts.current[i];
      if (!r) continue;
      botPose(b, t, pose);
      if (r.root) {
        r.root.visible = true;
        r.root.position.set(b.motion.x, MALL_FLOOR_Y, b.motion.z);
        r.root.rotation.y = b.yaw;
      }
      const l = lives.current[i];
      if (!l) continue;
      const dance = b.mode === "dance" ? (looks[i]!.look.dance as DanceId) : b.mode === "spin" || b.mode === "hop" ? "cheer" : null;
      if (dance && !l.dance) l.time = 0;
      l.dance = dance;
      l.push = pose.arms < 0.3;
      l.speed = Math.hypot(b.motion.vx, b.motion.vz);
      if (r.body) {
        // The character brings its own steps and jumps; the bot only adds leaning and turning.
        r.body.position.y = dance ? 0 : pose.lift * 0.4;
        r.body.rotation.set(-pose.lean * 0.6, pose.turn, dance ? 0 : pose.sway * 0.4, "YXZ");
      }
      if (r.cart) {
        r.cart.rotation.z = Math.sin(t * 9 + i) * 0.012 * pose.rattle;
        r.cart.position.y = Math.abs(Math.sin(t * 17 + i)) * 0.006 * pose.rattle;
      }
      if (r.bulb) r.bulb.scale.setScalar(1 + Math.max(0, Math.sin(t * 3 + i * 1.3)) * 0.35);
      if (r.say && pose.say !== r.said) {
        r.said = pose.say;
        r.say.text = pose.say;
        r.say.visible = pose.say !== "";
        r.say.sync();
      }
    }
  });

  // Ref callbacks write into the parts table (read by useFrame).
  const bind =
    (i: number, k: Exclude<keyof BotRefs, "said">) =>
    (v: unknown) => {
      const p = parts.current[i];
      if (p) (p as unknown as Record<string, unknown>)[k] = v;
    };

  return (
    <>
      {looks.map((look, i) => {
        const persona = PERSONAS[i]!;
        return (
          <group key={persona.name} name="shopper-bot" ref={bind(i, "root")} visible={false}>
            <group ref={bind(i, "body")}>
              <BotBody look={look.look} at={i} meet={meet} shadow={!lowPower} />
              <mesh geometry={ANTENNA.stick} material={ANTENNA.stickMat} position={[0, 1.8, 0]} />
              <mesh ref={bind(i, "bulb")} geometry={ANTENNA.ball} material={look.bulb} position={[0, 1.9, 0]} />
              {/* Readable from about 12 m; further away the antenna marks them. */}
              <Near within={14}>
              <Billboard position={[0, 2.08, 0]}>
                <Text fontSize={0.12} color="#ffffff" outlineWidth={0.012} outlineColor="#111513" anchorX="center" anchorY="middle">
                  {botLabel(persona)}
                </Text>
                <Text position={[0, -0.11, 0]} fontSize={0.065} color="#ffc94d" outlineWidth={0.008} outlineColor="#111513" anchorX="center" anchorY="middle">
                  demo bot · not a real shopper
                </Text>
                <Text
                  ref={bind(i, "say")}
                  position={[0, 0.2, 0]}
                  fontSize={0.14}
                  color="#111513"
                  outlineWidth={0.02}
                  outlineColor="#ffffff"
                  anchorX="center"
                  anchorY="middle"
                  visible={false}
                >
                  {" "}
                </Text>
              </Billboard>
              </Near>
            </group>
            <group ref={bind(i, "cart")} position={[0, 0, TROLLEY_Z]}>
              <primitive object={look.trolley} scale={ASSETS.trolley.scale} rotation={ASSETS.trolley.rotation} position={ASSETS.trolley.position} />
            </group>
          </group>
        );
      })}
    </>
  );
}
