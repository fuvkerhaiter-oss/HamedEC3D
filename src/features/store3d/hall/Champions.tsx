"use client";

/**
 * The champions' stage at the entrance (place: CHAMPIONS in ../env/hall): the three best members of the club as their own
 * characters, dancing in turn, and the next seven on the board. Only members who asked for it are shown. A place nobody
 * has taken yet holds a shop-window figure in a costume that can be won there, and says so.
 */
import { useFrame } from "@react-three/fiber";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useChampions } from "@/features/club/champions-store";
import type { ClubProgram } from "@/lib/club/program";
import { cleanLook, findPiece, PODIUM, pointsFor, type Champion, type DanceId, type Look } from "@/lib/club/wardrobe";
import { Character, newLife, type Life } from "../avatar/Character";
import { Baked } from "../Baked";
import { CHAMPIONS, HALL } from "../env/hall";
import { prefersReducedMotion } from "../input/device";
import { useInteractable } from "../interactables";
import { emoteMs } from "../multiplayer/emotes";
import type { InteractionTarget } from "../ui-store";
import { useProgram } from "../wardrobe/wearing";

const { board, drums, drumR, step, turn, scale } = CHAMPIONS;
/** The drums stand on the upper step. */
const FLOOR = step[1].y;
/** What stands on the free places: costumes for first, second and third. */
const PRIZES: Look[] = [
  cleanLook({ avatar: "woman", outfit: "legend", hat: "diamond", back: "wings", cut: 1 }),
  cleanLook({ avatar: "man", outfit: "hero", hat: "laurel", back: "cape", color: "#2e86ab" }),
  cleanLook({ avatar: "man", outfit: "royal", hat: "crown", back: "mantle", color: "#8c1c34" }),
];
const REST_S = 1.4; // between two dances

// ───────────────────────── lettering ─────────────────────────

const half = board.width / 2;
/** Outline of the board: how high it is at a distance from its middle. */
const topAt = (x: number) => board.spring + (board.top - board.spring) * Math.sqrt(Math.max(0, 1 - (x / half) ** 2));
/** The sides come forward a little. */
const bow = (x: number) => board.z + 0.05 * x * x;
const PANEL_H = board.top - board.y0;
/** Plaques on the drums, under the board in the same picture: arc length and height in metres. */
const PLAQUE = { arc: 1.8, h: drums.map((d) => d.h - 0.1) };
const SHEET_H = PANEL_H + 0.06 + Math.max(...PLAQUE.h);

const fontOf = (variable: string, fallback: string) => {
  const v = getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
  return v ? `${v}, ${fallback}` : fallback;
};
/** The biggest size (px) up to `most` at which a text fits a width. */
function fit(g: CanvasRenderingContext2D, text: string, font: string, weight: number, most: number, width: number): void {
  g.font = `${weight} ${most}px ${font}`;
  const w = g.measureText(text).width;
  if (w > width) g.font = `${weight} ${Math.floor((most * width) / w)}px ${font}`;
}
const points = (n: number) => `${n.toLocaleString("en")} points`;

function drawSheet(c: HTMLCanvasElement, champions: readonly Champion[], program: Pick<ClubProgram, "levels">): void {
  const g = c.getContext("2d")!;
  const s = c.width / board.width; // px per metre
  const X = (m: number) => (m + half) * s;
  const Y = (m: number) => (board.top - m) * s;
  const title = fontOf("--font-sign-yeseva", "Georgia, serif");
  const body = fontOf("--font-jakarta", "sans-serif");
  g.clearRect(0, 0, c.width, c.height);

  // Green lacquer with rays of gold behind the first place.
  const bg = g.createRadialGradient(X(0), Y(3.2), 0.1 * s, X(0), Y(2.8), 2.7 * s);
  bg.addColorStop(0, "#1f6a4b");
  bg.addColorStop(0.55, "#114330");
  bg.addColorStop(1, "#08251a");
  g.fillStyle = bg;
  g.fillRect(0, 0, c.width, PANEL_H * s);
  g.save();
  g.beginPath();
  g.rect(0, 0, c.width, PANEL_H * s);
  g.clip();
  g.fillStyle = "rgba(255, 214, 120, 0.085)";
  for (let i = 0; i < 28; i += 2) {
    const [a, b] = [i, i + 1].map((k) => (k / 28) * Math.PI * 2) as [number, number];
    g.beginPath();
    g.moveTo(X(0), Y(2.55));
    g.lineTo(X(0) + Math.cos(a) * 9 * s, Y(2.55) + Math.sin(a) * 9 * s);
    g.lineTo(X(0) + Math.cos(b) * 9 * s, Y(2.55) + Math.sin(b) * 9 * s);
    g.fill();
  }
  g.restore();

  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  const gold = g.createLinearGradient(0, Y(4.6), 0, Y(4.3));
  gold.addColorStop(0, "#fff0bd");
  gold.addColorStop(1, "#eab23f");
  g.fillStyle = gold;
  fit(g, "Best shoppers", title, 400, 0.31 * s, 2.15 * s);
  g.fillText("Best shoppers", X(0), Y(4.36));
  g.fillStyle = "#cfe3d4";
  g.font = `600 ${0.075 * s}px ${body}`;
  g.fillText("WEGO SHIIIP rewards club", X(0), Y(4.25));

  // Places 4 to 10 in two columns
  const rest = champions.slice(PODIUM);
  if (rest.length) {
    rest.forEach((r, i) => {
      const [col, row] = [Math.floor(i / 4), i % 4];
      const [l, y] = [-1.4 + col * 1.5, 4.14 - row * 0.093];
      g.textAlign = "left";
      g.fillStyle = "#f2c869";
      g.font = `400 ${0.09 * s}px ${title}`;
      g.fillText(String(i + PODIUM + 1), X(l), Y(y));
      g.fillStyle = "#fffaf0";
      fit(g, r.name, body, 700, 0.084 * s, 0.78 * s);
      g.fillText(r.name, X(l + 0.15), Y(y));
      g.textAlign = "right";
      g.fillStyle = "#cfe3d4";
      g.font = `600 ${0.068 * s}px ${body}`;
      g.fillText(r.points.toLocaleString("en"), X(l + 1.27), Y(y));
    });
  } else {
    g.fillStyle = "#fffaf0";
    g.font = `700 ${0.115 * s}px ${body}`;
    g.fillText("Shop, collect club points, stand up here.", X(0), Y(4.09));
    g.fillStyle = "#cfe3d4";
    g.font = `600 ${0.09 * s}px ${body}`;
    g.fillText("The ten members with the most points are shown.", X(0), Y(3.97));
  }

  // Name and points of the first three, over their heads
  drums.forEach((d, i) => {
    const who = champions[i];
    const x = X(d.x * 0.9);
    g.textAlign = "center";
    g.fillStyle = who ? "#ffe39a" : "#a9c7b4";
    fit(g, who?.name ?? "Free place", title, 400, (i ? 0.17 : 0.21) * s, 0.94 * s);
    g.fillText(who?.name ?? "Free place", x, Y(3.63));
    g.fillStyle = "#e8efe6";
    const line = who ? `${who.levelName} · ${points(who.points)}` : `${findPiece("outfit", PRIZES[i]!.outfit)!.name}: ${points(pointsFor(findPiece("outfit", PRIZES[i]!.outfit)!, program))}`;
    fit(g, line, body, 600, 0.085 * s, 0.94 * s);
    g.fillText(line, x, Y(3.515));
  });

  // Plaques of the drums
  drums.forEach((_, i) => {
    const who = champions[i];
    const h = PLAQUE.h[i]! * s;
    const w = c.width / 3;
    const [x0, y0] = [i * w, (PANEL_H + 0.06) * s];
    g.fillStyle = ["#e9b23c", "#cdd3d8", "#c98a55"][i]!;
    g.fillRect(x0, y0, w, h);
    g.fillStyle = "#1b150a";
    g.textAlign = "center";
    g.font = `400 ${Math.min(h * 0.92, w * 0.42)}px ${title}`;
    g.textBaseline = "middle";
    g.fillText(String(i + 1), x0 + w * 0.19, y0 + h * 0.54);
    g.textAlign = "left";
    const [left, wide, mid] = [x0 + w * 0.34, w * 0.61, y0 + h / 2];
    const name = who?.name ?? "Free place";
    fit(g, name, body, 800, Math.min(h * 0.38, 0.15 * s), wide);
    g.fillText(name, left, mid - Math.min(h * 0.17, 0.065 * s));
    const sub = who ? points(who.points) : "Could be you";
    fit(g, sub, body, 600, Math.min(h * 0.29, 0.092 * s), wide);
    g.fillText(sub, left, mid + Math.min(h * 0.24, 0.08 * s));
    g.textBaseline = "alphabetic";
  });
}

/** Board and plaques as one surface, all taken from the one picture. */
function letteredShape(): THREE.BufferGeometry {
  const [pos, uv, idx]: [number[], number[], number[]] = [[], [], []];
  const n = 44;
  const strip = (cols: number, f: (u: number, v: 0 | 1) => [number, number, number, number, number]) => {
    const base = pos.length / 3;
    for (let i = 0; i <= cols; i++) for (const v of [0, 1] as const) {
      const [x, y, z, a, b] = f(i / cols, v);
      pos.push(x, y, z);
      uv.push(a, 1 - b);
      if (i < cols && v === 0) idx.push(base + i * 2, base + i * 2 + 2, base + i * 2 + 1, base + i * 2 + 1, base + i * 2 + 2, base + i * 2 + 3);
    }
  };
  strip(n, (u, v) => {
    const x = -half * Math.cos(u * Math.PI); // closer together where the arch is steep
    const y = v ? topAt(x) : board.y0;
    return [x, y, bow(x), (x + half) / board.width, (board.top - y) / SHEET_H];
  });
  drums.forEach((d, i) => strip(18, (u, v) => {
    const a = (u - 0.5) * PLAQUE.arc + turn; // turned to the doors, like the figures
    const h = PLAQUE.h[i]!;
    return [d.x + Math.sin(a) * (drumR + 0.006), FLOOR + 0.05 + v * h, d.z + Math.cos(a) * (drumR + 0.006), (i + u) / 3, (PANEL_H + 0.06 + (1 - v) * h) / SHEET_H];
  }));
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function Lettering({ champions, lowPower }: { champions: readonly Champion[]; lowPower: boolean }) {
  const program = useProgram();
  const shape = useMemo(() => letteredShape(), []);
  const texture = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = lowPower ? 1024 : 1600;
    c.height = Math.round((c.width / board.width) * SHEET_H);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, [lowPower]);
  useEffect(() => () => shape.dispose(), [shape]);
  useEffect(() => () => texture.dispose(), [texture]);
  const drawn = useRef(texture);
  useLayoutEffect(() => {
    const t = (drawn.current = texture);
    const draw = () => {
      drawSheet(t.image as HTMLCanvasElement, champions, program);
      t.needsUpdate = true;
    };
    draw();
    let alive = true;
    const [a, b] = [fontOf("--font-sign-yeseva", "Georgia, serif"), fontOf("--font-jakarta", "sans-serif")];
    void Promise.all([document.fonts?.load(`400 40px ${a}`), document.fonts?.load(`600 40px ${b}`), document.fonts?.load(`800 40px ${b}`)]).then(() => alive && draw()).catch(() => {});
    return () => {
      alive = false;
    };
  }, [texture, champions, program]);
  return (
    <mesh geometry={shape} receiveShadow>
      <meshStandardMaterial map={texture} roughness={0.34} metalness={0.08} emissive="#ffffff" emissiveMap={texture} emissiveIntensity={0.3} />
    </mesh>
  );
}

// ───────────────────────── stage ─────────────────────────

function outline(grow: number): THREE.Vector3[] {
  const p: THREE.Vector3[] = [];
  for (let i = 0; i <= 5; i++) p.push(new THREE.Vector3(-half - grow, board.y0 + ((board.spring - board.y0) * i) / 6, bow(half)));
  for (let i = 0; i <= 30; i++) {
    const x = -half * Math.cos((i / 30) * Math.PI);
    p.push(new THREE.Vector3(x * (1 + grow / half), topAt(x) + grow * Math.sin((i / 30) * Math.PI), bow(x)));
  }
  for (let i = 5; i >= 0; i--) p.push(new THREE.Vector3(half + grow, board.y0 + ((board.spring - board.y0) * i) / 6, bow(half)));
  return p;
}

/** Lamps around the board; every third one is brighter, walking round. */
function Lamps() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const spots = useMemo(() => new THREE.CatmullRomCurve3(outline(0.005)).getSpacedPoints(54), []);
  const shades = useMemo(() => [new THREE.Color("#fff3cf"), new THREE.Color("#e89a2e"), new THREE.Color("#d9872a")], []);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const M = new THREE.Matrix4();
    spots.forEach((p, i) => {
      m.setMatrixAt(i, M.makeTranslation(p.x, p.y, p.z + 0.045));
      m.setColorAt(i, shades[i % 3]!);
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [spots, shades]);
  const last = useRef(0);
  const calm = useRef<boolean | null>(null);
  useFrame(({ clock, camera }) => {
    const m = ref.current;
    calm.current ??= prefersReducedMotion();
    const step = Math.floor(clock.elapsedTime * 3.2);
    if (!m?.instanceColor || calm.current || step === last.current || camera.position.x > HALL.x1) return;
    last.current = step;
    for (let i = 0; i < spots.length; i++) m.setColorAt(i, shades[(i + step) % 3]!);
    m.instanceColor.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, spots.length]} raycast={() => null}>
      <sphereGeometry args={[0.032, 10, 8]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}

/** Gold crown on top of the board. */
function Crown() {
  const spikes = [-2, -1, 0, 1, 2];
  const gold = { color: "#f3bd45", metalness: 0.9, roughness: 0.2, emissive: "#7a4d00", emissiveIntensity: 0.35 } as const;
  return (
    <group position={[0, board.top + 0.06, board.z + 0.05]}>
      <mesh position={[0, 0.05, 0]} castShadow><cylinderGeometry args={[0.36, 0.32, 0.12, 36, 1, true]} /><meshStandardMaterial {...gold} side={THREE.DoubleSide} /></mesh>
      {[0, 0.11].map((y) => <mesh key={y} position={[0, y, 0]} rotation-x={Math.PI / 2}><torusGeometry args={[y ? 0.365 : 0.325, 0.022, 10, 40]} /><meshStandardMaterial {...gold} /></mesh>)}
      {spikes.map((k) => {
        const a = (k / 2) * 1.25;
        const [x, z, h] = [Math.sin(a) * 0.36, Math.cos(a) * 0.36, k === 0 ? 0.4 : Math.abs(k) === 1 ? 0.32 : 0.27];
        return (
          <group key={k} position={[x, 0.11, z]} rotation-z={-a * 0.2}>
            <mesh position={[0, h / 2, 0]} castShadow><coneGeometry args={[0.085, h, 4]} /><meshStandardMaterial {...gold} /></mesh>
            <mesh position={[0, h + 0.03, 0]}><sphereGeometry args={[0.042, 14, 10]} /><meshStandardMaterial color={k === 0 ? "#d92b3a" : "#fff6e2"} roughness={0.2} /></mesh>
          </group>
        );
      })}
      {[-0.7, 0, 0.7].map((a, i) => <mesh key={a} position={[Math.sin(a) * 0.35, 0.055, Math.cos(a) * 0.35]}><sphereGeometry args={[0.03, 12, 8]} /><meshStandardMaterial color={["#2a8fd6", "#1fa06c", "#2a8fd6"][i]} roughness={0.15} /></mesh>)}
    </group>
  );
}

function Stand() {
  const made = useMemo(
    () => ({
      frame: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(outline(0.01)), 110, 0.048, 10),
      foot: new THREE.TubeGeometry(new THREE.CatmullRomCurve3([-1, -0.5, 0, 0.5, 1].map((k) => new THREE.Vector3(k * half, board.y0, bow(k * half)))), 24, 0.04, 8),
    }),
    [],
  );
  const back = useMemo(() => {
    const [pos, idx]: [number[], number[]] = [[], []];
    for (let i = 0; i <= 28; i++) {
      const x = -half * Math.cos((i / 28) * Math.PI);
      pos.push(x, board.y0, bow(x) - 0.035, x, topAt(x), bow(x) - 0.035);
      if (i < 28) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }, []);
  useEffect(
    () => () => {
      made.frame.dispose();
      made.foot.dispose();
      back.dispose();
    },
    [made, back],
  );
  const brass = { color: "#e0a94e", metalness: 0.85, roughness: 0.22 } as const;
  const lacquer = { color: "#123f2d", metalness: 0.1, roughness: 0.2 } as const;
  return (
    <Baked>
      <mesh geometry={back} castShadow><meshStandardMaterial {...lacquer} side={THREE.DoubleSide} /></mesh>
      <mesh geometry={made.frame} castShadow><meshStandardMaterial {...brass} /></mesh>
      <mesh geometry={made.foot} castShadow><meshStandardMaterial {...brass} /></mesh>
      {/* Two round marble steps out of the wall, edged in brass, light under the upper one */}
      {step.map(({ r, y }, i) => (
        <group key={y}>
          <mesh position={[0, y / 2, 0]} castShadow receiveShadow><cylinderGeometry args={[r, r, y, 72, 1, false, -Math.PI / 2, Math.PI]} /><meshStandardMaterial color={i ? "#1d5a42" : "#efe6d4"} roughness={0.18} metalness={0.05} /></mesh>
          <mesh position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[r, 0.016, 8, 72, Math.PI]} /><meshStandardMaterial {...brass} /></mesh>
        </group>
      ))}
      <mesh position={[0, step[0].y + 0.012, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[step[1].r + 0.012, 0.01, 6, 72, Math.PI]} /><meshBasicMaterial color="#ffe2a0" /></mesh>
      <Crown />
      {drums.map((d, i) => (
        <group key={i} position={[d.x, FLOOR, d.z]}>
          <mesh position={[0, d.h / 2, 0]} castShadow receiveShadow><cylinderGeometry args={[drumR, drumR, d.h, 48]} /><meshStandardMaterial {...lacquer} /></mesh>
          <mesh position={[0, d.h + 0.004, 0]} receiveShadow><cylinderGeometry args={[drumR - 0.03, drumR - 0.03, 0.01, 40]} /><meshStandardMaterial color="#f4ead6" roughness={0.3} /></mesh>
          {[0.03, d.h - 0.005].map((y) => <mesh key={y} position={[0, y, 0]} rotation-x={Math.PI / 2}><torusGeometry args={[drumR, 0.021, 10, 56]} /><meshStandardMaterial {...brass} /></mesh>)}
        </group>
      ))}
    </Baked>
  );
}

/** One of the three. It hands its `Life` to the stage, which says when it dances. */
function Winner({ look, dummy, q, shadow, place, meet }: { look: Look; dummy: boolean; q: number; shadow: boolean; place: number; meet: (place: number, life: Life) => void }) {
  const life = useRef<Life>(newLife());
  useLayoutEffect(() => meet(place, life.current), [meet, place]);
  return <Character look={look} dummy={dummy} life={life} q={q} shadow={shadow} />;
}

export function Champions({ lowPower }: { lowPower: boolean }) {
  const list = useChampions((s) => s.list);
  const champions = useMemo(() => list.slice(0, 10), [list]);
  const lives = useRef<Life[]>([]);
  const meet = useCallback((place: number, life: Life) => void (lives.current[place] = life), []);
  const show = useRef({ who: -1, left: 1 });
  const calm = useRef<boolean | null>(null);
  const hit = useRef<THREE.Mesh>(null);
  const target = useMemo<InteractionTarget>(() => ({ key: "champions", kind: "champions", label: "Best shoppers" }), []);
  useInteractable(hit, target);

  // One after the other they do the dance they chose.
  useFrame(({ camera }, delta) => {
    calm.current ??= prefersReducedMotion();
    const s = show.current;
    if (lives.current.length < drums.length) return;
    const far = camera.position.x > HALL.x1 + 2;
    const n = Math.min(PODIUM, champions.length);
    if (!far && !calm.current && n) {
      s.left -= Math.min(delta, 0.1);
      if (s.left <= 0) {
        const resting = s.who >= 0 && lives.current[s.who]!.dance === null;
        if (s.who < 0 || resting) {
          s.who = (s.who + 1) % n;
          const dance = champions[s.who]!.look.dance as DanceId;
          s.left = emoteMs(dance) / 1000;
          lives.current[s.who]!.dance = dance;
          lives.current[s.who]!.time = 0;
        } else {
          lives.current[s.who]!.dance = null;
          s.left = REST_S;
        }
      }
    }
    lives.current.forEach((l, i) => {
      l.asleep = far;
      l.proud = i >= n;
      if (i >= n) l.dance = null;
    });
  });
  useEffect(() => {
    lives.current.forEach((l) => void (l.dance = null));
    show.current = { who: -1, left: 1 };
  }, [champions]);

  return (
    <group name="champions" position={[CHAMPIONS.x, 0, CHAMPIONS.z]} rotation-y={CHAMPIONS.yaw}>
      <Stand />
      <Lettering champions={champions} lowPower={lowPower} />
      <Lamps />
      {drums.map((d, i) => {
        const who = champions[i];
        return (
          // Characters look along −z; here they look at whoever comes in.
          <group key={i} position={[d.x, FLOOR + d.h + 0.01, d.z]} rotation-y={Math.PI + turn - d.x * 0.06} scale={scale}>
            <Winner look={who?.look ?? PRIZES[i]!} dummy={!who} place={i} meet={meet} q={lowPower ? 0.5 : 0.75} shadow={!lowPower} />
          </group>
        );
      })}
      <mesh ref={hit} position={[0, 2.1, 1.1]} visible={false}>
        <boxGeometry args={[3.5, 4.2, 1.9]} />
      </mesh>
    </group>
  );
}
