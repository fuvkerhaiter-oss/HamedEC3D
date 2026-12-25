"use client";

/** The shopper's own character, seen while they dance (Player moves the camera in front of them). */
import { useFrame } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import type * as THREE from "three";
import { MALL_FLOOR_Y } from "../env/mall";
import { useNet } from "../multiplayer/net";
import { self } from "../self";
import { Character, newLife, type Life } from "./Character";

export function SelfView({ q, shadow }: { q: number; shadow: boolean }) {
  const look = useNet((s) => s.me.look);
  const dance = useNet((s) => s.myEmote);
  const [made, setMade] = useState(false);
  const place = useRef<THREE.Group>(null);
  const life = useRef<Life>(newLife());
  if (dance && !made) setMade(true); // built for the first dance, kept for the next
  useEffect(() => {
    life.current.dance = dance;
    if (dance) life.current.time = 0;
  }, [dance]);
  useFrame(() => {
    const g = place.current;
    if (!g) return;
    // Not before the camera has left their head.
    g.visible = self.shown > 0.3;
    if (!g.visible) return;
    g.position.set(self.danceX, self.floor + MALL_FLOOR_Y, self.danceZ);
    g.rotation.y = self.face;
  });
  return <group ref={place} visible={false}>{made && <Character look={look} life={life} q={q} shadow={shadow} />}</group>;
}
