"use client";

/** Inside the Canvas: measures how smoothly the store runs, adjusts how sharp it is drawn (./picture) and how wide one sees. */
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef } from "react";
import type * as THREE from "three";
import { nextSharpness, playFov, usualMs, type Sharpness } from "./picture";
import { useStoreUi } from "./ui-store";

const WINDOW = 80; // pictures per measurement
const SETTLE = 25; // pictures left out after a change
/** Building the avenues and the decoration stutters on every device and says nothing about it. */
const AFTER_MALL_MS = 3500;

export function ViewQuality({ sharpness, onChange }: { sharpness: Sharpness; onChange: (s: Sharpness) => void }) {
  const st = useRef({ times: new Float32Array(WINDOW), n: -SETTLE, readyAt: 0 });
  const now = useRef(sharpness);
  useEffect(() => {
    if (now.current.ratio !== sharpness.ratio) st.current.n = -SETTLE;
    now.current = sharpness;
  }, [sharpness]);
  useFrame((_, delta) => {
    const m = st.current;
    const ui = useStoreUi.getState();
    if (!ui.mallReady || ui.stage !== "play" || document.hidden) return;
    const t = performance.now();
    m.readyAt ||= t + AFTER_MALL_MS;
    if (t < m.readyAt || delta > 0.25) return;
    if (m.n >= 0) m.times[m.n] = delta * 1000;
    if (++m.n < WINDOW) return;
    m.n = 0;
    const next = nextSharpness(now.current, usualMs(Array.from(m.times)));
    if (next !== now.current) {
      now.current = next;
      onChange(next);
    }
  });

  const get = useThree((s) => s.get);
  const size = useThree((s) => s.size);
  const stage = useStoreUi((s) => s.stage);
  useLayoutEffect(() => {
    if (stage !== "play") return;
    const camera = get().camera as THREE.PerspectiveCamera;
    camera.fov = playFov(size.width / Math.max(1, size.height));
    camera.updateProjectionMatrix();
  }, [get, size, stage]);
  return null;
}
