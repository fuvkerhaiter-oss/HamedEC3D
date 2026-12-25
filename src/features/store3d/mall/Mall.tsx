"use client";

/**
 * The mall behind the entrance hall (layout: ../env/mall). Built from procedural pieces only: nothing to download. Its
 * zones (two avenues, three courts, the gate) are mounted one after the other once the entrance hall is on screen, and only
 * the zones that can be seen from where the visitor stands are drawn.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import type { PublicShop } from "@/features/rentals/format";
import { DEFAULT_DOOR_STYLE, type DoorStyle } from "@/lib/rentals/door-style";
import { AVENUES, BONE_MONUMENT, COURTS, DIRECTORIES, FOUNTAIN, GIFTS, MALL, MALL_FLOOR_Y, MALL_UNITS, PAW_MONUMENT, mallViewAt, unitLook, type AvenueId, type MallView } from "../env/mall";
import { brandPanel, counterLayout, roomDims, unitFrame } from "../env/shop-interior";
import { SHOP_DOOR, type ShopUnit } from "../env/shops";
import { useInteractable } from "../interactables";
import { signColor } from "../wing/sign-color";
import { ShopTv } from "../wing/ShopTv";
import { TenantShelves } from "../wing/TenantProducts";
import { buildAvenue, buildCourt, buildGate, newZone, type ZoneParts } from "./building";
import { Foliage, foliageMaterials, setFoliageTime } from "./foliage";
import { Kit, Quads } from "./kit";
import { mallPictures, shopSigns, type Atlas, type PictureId, type SignCell } from "./lettering";
import { Backstage, compileAhead } from "../Backstage";
import { useStoreUi, type InteractionTarget } from "../ui-store";
import { mallGate } from "./gate";
import { ShopLights } from "./ShopLights";
import { BADGE, SIGN_FACE_Z, SIGN_TEXT, buildShop, type ShopLook } from "./shop-kit";
import { FloorMirror, hallEnvironment } from "./reflection";
import { smoothInlays } from "./smooth-map";
import { loadSurfaces, setKitEnvironment } from "./surfaces";
import { edgeTexture, imageTexture, softTexture, waterTexture } from "./textures";

// ───────────────────────────── shared materials ─────────────────────────────

/** Scrolls a repeating texture (falling water, drifting clouds). */
function drift(t: THREE.Texture | null, du: number, dv: number) {
  t?.offset.set((t.offset.x + du) % 1, (t.offset.y + dv) % 1);
}

export function useMallMaterials(lowPower: boolean) {
  const gl = useThree((s) => s.gl);
  const mirror = useMemo(() => new FloorMirror(MALL_FLOOR_Y), []);
  const mats = useMemo(() => {
    const hall = hallEnvironment(gl);
    setKitEnvironment(hall);
    void loadSurfaces(lowPower);
    const soft = softTexture();
    const water = waterTexture();
    const q = lowPower ? 4 : 12;
    const small = lowPower ? "-sm" : "";
    const flat = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 } as const;
    // Polished marble: a clear gloss over the stone.
    const floor = (map: THREE.Texture) => {
      const m = new THREE.MeshStandardMaterial({ map, color: "#d9d4cc", vertexColors: true, roughness: 0.3, metalness: 0, envMap: hall, envMapIntensity: 0.5 });
      if (!lowPower) {
        mirror.polish(m);
        smoothInlays(m);
      }
      return m;
    };
    const leaves = foliageMaterials(imageTexture("leaves", 4, false), true);
    const fronds = foliageMaterials(imageTexture("frond", 4, false), false);
    return {
      golden: floor(imageTexture(`floor-golden${small}`, q)),
      garden: floor(imageTexture(`floor-garden${small}`, q)),
      court: floor(imageTexture(`floor-court${small}`, q)),
      rosette: Object.assign(floor(imageTexture(`floor-rosette${small}`, q)), { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
      boards: new THREE.MeshStandardMaterial({ map: imageTexture("parquet", q), color: "#d6d0c8", vertexColors: true, roughness: 0.4, envMap: hall, envMapIntensity: 0.4 }),
      lawn: new THREE.MeshStandardMaterial({ map: imageTexture("lawn", 4), vertexColors: true, roughness: 1, envMapIntensity: 0.4 }),
      leaf: leaves.leaf,
      leafDepth: leaves.depth,
      frond: fronds.leaf,
      frondDepth: fronds.depth,
      shade: new THREE.MeshBasicMaterial({ map: soft, color: "#1c1206", opacity: 0.6, ...flat }),
      edge: new THREE.MeshBasicMaterial({ map: edgeTexture(), color: "#1c1206", vertexColors: false, opacity: 0.42, side: THREE.DoubleSide, ...flat }),
      glow: new THREE.MeshBasicMaterial({ map: soft, vertexColors: true, blending: THREE.AdditiveBlending, toneMapped: false, ...flat }),
      sky: new THREE.MeshBasicMaterial({ map: imageTexture("sky", 2), side: THREE.DoubleSide, toneMapped: false, fog: false }),
      water: new THREE.MeshBasicMaterial({ map: water, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
    };
  }, [gl, lowPower, mirror]);
  useEffect(
    () => () => {
      mirror.dispose();
      mats.golden.envMap?.dispose();
      setKitEnvironment(null);
      for (const m of Object.values(mats)) {
        (m as THREE.MeshBasicMaterial).map?.dispose();
        m.dispose();
      }
    },
    [mats, mirror],
  );
  useFrame(({ clock }, dt) => {
    drift(mats.water.map, 0, dt * 0.55);
    drift(mats.sky.map, dt * 0.0016, 0);
    setFoliageTime(clock.elapsedTime);
  });
  return { mats, mirror };
}
export type MallMats = ReturnType<typeof useMallMaterials>["mats"];

// ───────────────────────────── kit → meshes ─────────────────────────────

export function KitMeshes({ kit, cast = false, glass = false }: { kit: Kit; cast?: boolean; glass?: boolean }) {
  const meshes = useMemo(() => kit.meshes(cast, glass), [kit, cast, glass]);
  useEffect(
    () => () =>
      meshes.forEach((m) => {
        m.geometry.dispose();
        m.dispose();
      }),
    [meshes],
  );
  return (
    <>
      {meshes.map((m) => (
        <primitive key={m.uuid} object={m} />
      ))}
    </>
  );
}

function Plants({ plants, material, depth }: { plants: Foliage; material: THREE.Material; depth: THREE.Material }) {
  const mesh = useMemo(() => (plants.empty ? null : plants.mesh(material, depth)), [plants, material, depth]);
  useEffect(
    () => () => {
      mesh?.geometry.dispose();
      mesh?.dispose();
    },
    [mesh],
  );
  return mesh && <primitive object={mesh} />;
}

const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
/** Pieces that only throw shadows. */
function Shades({ kit }: { kit: Kit }) {
  const meshes = useMemo(() => {
    const list = kit.meshes(true);
    for (const m of list) m.material = unseen;
    return list;
  }, [kit]);
  useEffect(() => () => meshes.forEach((m) => { m.geometry.dispose(); m.dispose(); }), [meshes]);
  return meshes.map((m) => <primitive key={m.uuid} object={m} />);
}

function QuadMesh({ quads, material, shadows = false, order = 0, floor = false }: { quads: Quads; material: THREE.Material; shadows?: boolean; order?: number; floor?: boolean }) {
  const g = useMemo(() => (quads.empty ? null : quads.geometry()), [quads]);
  useEffect(() => () => g?.dispose(), [g]);
  return g ? <mesh name={floor ? "mall-floor" : ""} geometry={g} material={material} receiveShadow={shadows} renderOrder={order} /> : null;
}

function PictureMesh<K extends string>({ atlas, quads }: { atlas: Atlas<K> | null; quads: Quads | null }) {
  const material = useMemo(
    () => (atlas ? new THREE.MeshBasicMaterial({ map: atlas.texture, transparent: true, toneMapped: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }) : null),
    [atlas],
  );
  useEffect(() => () => material?.dispose(), [material]);
  return quads && material ? <QuadMesh quads={quads} material={material} order={1} /> : null;
}

export function Zone({ parts, floor, mats, pictures }: { parts: ZoneParts; floor: THREE.Material; mats: MallMats; pictures: Atlas<PictureId> | null }) {
  const quads = useMemo(() => {
    if (!pictures) return null;
    const q = new Quads();
    for (const p of parts.pictures) q.wall(p.x, p.y, p.z, p.w, p.h, p.yaw, pictures.uv.get(p.id));
    return q;
  }, [parts, pictures]);
  return (
    <group>
      <KitMeshes kit={parts.kit} />
      <KitMeshes kit={parts.props} cast />
      <KitMeshes kit={parts.glass} glass />
      <Shades kit={parts.roof} />
      <QuadMesh quads={parts.floor} material={floor} shadows floor />
      <QuadMesh quads={parts.lawn} material={mats.lawn} shadows />
      <Plants plants={parts.leaf} material={mats.leaf} depth={mats.leafDepth} />
      <Plants plants={parts.frond} material={mats.frond} depth={mats.frondDepth} />
      <QuadMesh quads={parts.edge} material={mats.edge} order={1} />
      <QuadMesh quads={parts.shade} material={mats.shade} order={1} />
      <QuadMesh quads={parts.glow} material={mats.glow} order={2} />
      {parts.sky.map((g) => (
        <mesh key={g.uuid} geometry={g} material={mats.sky} />
      ))}
      <PictureMesh atlas={pictures} quads={quads} />
    </group>
  );
}

// ───────────────────────────── shops ─────────────────────────────

const unitsOf: Record<AvenueId, ShopUnit[]> = {
  golden: MALL_UNITS.filter((u) => u.avenue === "golden"),
  garden: MALL_UNITS.filter((u) => u.avenue === "garden"),
};

/** A tenant's own colours while they rent; the mall's cheerful defaults otherwise. */
function lookOf(u: ShopUnit, shop: PublicShop | undefined): ShopLook {
  const base = unitLook(u);
  if (shop?.state !== "rented") return base;
  const door = shop.door ?? DEFAULT_DOOR_STYLE;
  return { frame: signColor(door.frame), light: door.light, clad: base.clad };
}
function styleOf(u: ShopUnit, shop: PublicShop | undefined): DoorStyle {
  if (shop?.state === "rented") return shop.door ?? DEFAULT_DOOR_STYLE;
  return { frame: unitLook(u).frame, light: unitLook(u).light, effect: Number(u.id.slice(5)) % 3 ? "breathe" : "chase", level: 90 };
}

/** Shop fronts with their rooms, signs and door lights (an avenue's, or the single one on the landing page). */
export function AvenueShops({ units, shops, mats, pictures, lowPower }: { units: readonly ShopUnit[]; shops: ReadonlyMap<string, PublicShop>; mats: MallMats; pictures: Atlas<PictureId> | null; lowPower: boolean }) {
  const parts = useMemo(() => {
    const kit = new Kit();
    const glass = new Kit();
    const boards = new Quads();
    const glow = new Quads();
    const edge = new Quads();
    const leaf = new Foliage();
    for (const u of units) {
      const f = unitFrame(u);
      const m = new THREE.Matrix4().makeRotationY(f.rotationY).setPosition(...f.position);
      kit.frame = glass.frame = boards.frame = glow.frame = edge.frame = m;
      const shop = shops.get(u.id);
      const look = lookOf(u, shop);
      const rented = shop?.state === "rented";
      buildShop({ kit, glass, boards, leaf, edge }, f, look, Number(u.id.slice(5)), { open: !rented || !!shop?.storefront, rented });
      // The door light and the lit room spill onto the polished floor.
      glow.floor(-4.2, 4.2, -0.6, 3.6, 0.014, null, look.light, 0.15);
      glow.floor(-3.2, 3.2, -9, -1.5, 0.012, null, "#fff0cf", 0.09);
    }
    return { kit, glass, boards, glow, edge, leaf };
  }, [units, shops]);

  const [signs, setSigns] = useState<Atlas<SignCell> | null>(null);
  useEffect(() => {
    let alive = true;
    let made: Atlas<SignCell> | null = null;
    shopSigns(units, shops, (u) => lookOf(u, shops.get(u.id)).frame, lowPower).then((a) => {
      made = a;
      if (alive) setSigns(a);
      else a.texture.dispose();
    });
    return () => {
      alive = false;
      made?.texture.dispose();
    };
  }, [units, shops, lowPower]);

  const signQuads = useMemo(() => {
    if (!signs) return null;
    const q = new Quads();
    for (const u of units) {
      const f = unitFrame(u);
      q.frame = new THREE.Matrix4().makeRotationY(f.rotationY).setPosition(...f.position);
      q.wall(SIGN_TEXT.x, SIGN_TEXT.y, SIGN_FACE_Z, SIGN_TEXT.w, SIGN_TEXT.h, 0, signs.uv.get(`sign:${u.id}`));
      q.wall(BADGE.x, BADGE.y, BADGE.z + 0.005, BADGE.r * 1.9, BADGE.r * 1.9, 0, signs.uv.get(`badge:${u.id}`));
      if (shops.get(u.id)?.state === "rented") {
        const { zb } = roomDims(f);
        q.wall(0, 2.75, zb + 0.13, 6.6, 1.32, 0, signs.uv.get(`sign:${u.id}`));
      }
    }
    return q;
  }, [signs, units, shops]);

  // Empty shops: the invitation on the brand wall and two demo ad screens.
  const freeQuads = useMemo(() => {
    if (!pictures) return null;
    const q = new Quads();
    for (const u of units) {
      if (shops.get(u.id)?.state === "rented") continue;
      const f = unitFrame(u);
      const { xl, xr, zb, zf } = roomDims(f);
      q.frame = new THREE.Matrix4().makeRotationY(f.rotationY).setPosition(...f.position);
      q.wall(0, 2.6, zb + 0.13, 6.7, 2.59, 0, pictures.uv.get("vacant"));
      for (const s of [-1, 1]) q.wall((s < 0 ? xl : xr) - s * 0.05, 4.05, (zb + zf) / 2, 2.7, 1.52, s < 0 ? Math.PI / 2 : -Math.PI / 2, pictures.uv.get("screen"));
    }
    return q;
  }, [pictures, units, shops]);

  const styles = useMemo(() => (u: ShopUnit) => styleOf(u, shops.get(u.id)), [shops]);
  return (
    <group>
      <KitMeshes kit={parts.kit} />
      <KitMeshes kit={parts.glass} glass />
      <QuadMesh quads={parts.boards} material={mats.boards} shadows />
      <Plants plants={parts.leaf} material={mats.leaf} depth={mats.leafDepth} />
      <QuadMesh quads={parts.edge} material={mats.edge} order={1} />
      <QuadMesh quads={parts.glow} material={mats.glow} order={2} />
      <PictureMesh atlas={signs} quads={signQuads} />
      <PictureMesh atlas={pictures} quads={freeQuads} />
      <ShopLights units={units} styleOf={styles} />
    </group>
  );
}

const hiddenMaterial = new THREE.MeshBasicMaterial();

/** What the crosshair can hit on a shop (never drawn): sign band, windows, counter, brand wall and a closed door. */
function shopTargetGeometry(open: boolean): THREE.BufferGeometry {
  const f = unitFrame(MALL_UNITS[0]!);
  const { zb, w } = roomDims(f);
  const c = counterLayout(f);
  const { pw } = brandPanel(w);
  const x0 = SHOP_DOOR.width / 2 + 0.28;
  const boxes: [number, number, number, number, number, number][] = [
    [0, 5.0, 0.1, 8, 1.6, 0.4],
    [-(x0 + 5) / 2, 1.9, -0.15, 5 - x0, 3.6, 0.3],
    [(x0 + 5) / 2, 1.9, -0.15, 5 - x0, 3.6, 0.3],
    [c.ccx, 0.6, c.ccz, c.hx * 2, 1.2, c.hz * 2],
    [0, 2.5, zb + 0.1, pw, 3.4, 0.2],
  ];
  if (!open) boxes.push([0, 2, -0.15, SHOP_DOOR.width, 4, 0.2]);
  const pos: number[] = [];
  for (const [x, y, z, sx, sy, sz] of boxes) {
    const g = new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z).toNonIndexed();
    pos.push(...(g.getAttribute("position").array as Float32Array));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

function ShopTarget({ unit, shop, geometry }: { unit: ShopUnit; shop: PublicShop | undefined; geometry: THREE.BufferGeometry }) {
  const ref = useRef<THREE.Mesh>(null);
  const rented = shop?.state === "rented";
  const f = useMemo(() => unitFrame(unit), [unit]);
  const target = useMemo<InteractionTarget>(() => ({ key: `shop:${unit.id}`, kind: "shop", shopId: unit.id, label: unit.label, rented }), [unit, rented]);
  useInteractable(ref, target);
  return <mesh ref={ref} geometry={geometry} material={hiddenMaterial} position={f.position} rotation-y={f.rotationY} visible={false} />;
}

function DirectoryTarget({ x, z, yaw }: { x: number; z: number; yaw: number }) {
  const ref = useRef<THREE.Mesh>(null);
  const target = useMemo<InteractionTarget>(() => ({ key: "directory", kind: "directory", label: "Shop directory" }), []);
  useInteractable(ref, target);
  return (
    <mesh ref={ref} position={[x, 1.3, z]} rotation-y={yaw} visible={false}>
      <boxGeometry args={[1.2, 2.6, 0.4]} />
    </mesh>
  );
}

/** Products and ad screens of the open shops close to the visitor (they load photos, so only when near). */
function NearShops({ shops }: { shops: ReadonlyMap<string, PublicShop> }) {
  const open = useMemo(() => MALL_UNITS.filter((u) => shops.get(u.id)?.state === "rented"), [shops]);
  const [near, setNear] = useState("");
  const wait = useRef(0);
  useFrame(({ camera }, dt) => {
    wait.current -= dt;
    if (wait.current > 0) return;
    wait.current = 0.4;
    const { x, z } = camera.position;
    let key = "";
    let n = 0;
    for (const u of open) {
      const dz = z - u.planes.inner;
      if (n < 3 && Math.abs(x - u.x) < 15 && Math.abs(dz) < 20) {
        key += (key ? "," : "") + u.id;
        n++;
      }
    }
    if (key !== near) setNear(key);
  });
  const ids = near ? near.split(",") : [];
  return (
    <>
      {ids.map((id) => {
        const u = MALL_UNITS.find((m) => m.id === id)!;
        const shop = shops.get(id);
        if (!shop) return null;
        const f = unitFrame(u);
        const { xl, xr, zb, zf } = roomDims(f);
        const accent = shop.storefront?.accent ?? lookOf(u, shop).frame;
        return (
          <group key={id}>
            {shop.storefront && <Backstage><TenantShelves shopId={id} store={shop.storefront} /></Backstage>}
            <group position={f.position} rotation-y={f.rotationY}>
              {[-1, 1].map((s) => (
                <ShopTv key={s} position={[(s < 0 ? xl : xr) - s * 0.05, 4.05, (zb + zf) / 2]} rotationY={s < 0 ? Math.PI / 2 : -Math.PI / 2} slides={shop.adSlides ?? []} brand={shop.brand} accent={accent} width={2.7} />
              ))}
            </group>
          </group>
        );
      })}
    </>
  );
}

// ───────────────────────────── moving pieces ─────────────────────────────

const GOLD_SURF = { c: "#e2ae52", m: "metal", rough: 0.24, metal: 1, glow: 0.06, edge: 0.008 } as const;

function Statues() {
  const pawKit = useMemo(() => {
    const k = new Kit();
    k.add("sph", 0, -0.35, 0, 1.75, 1.45, 0.62, GOLD_SURF);
    for (const [x, y, s, a] of [[-0.98, 0.42, 0.66, 0.35], [-0.36, 0.95, 0.74, 0.1], [0.36, 0.95, 0.74, -0.1], [0.98, 0.42, 0.66, -0.35]] as const) k.add("sph", x, y, 0, s, s * 1.34, 0.5, GOLD_SURF, 0, 0, a);
    return k;
  }, []);
  const boneKit = useMemo(() => {
    const k = new Kit();
    const white = { c: "#f6efe0", m: "stone", rough: 0.22, glow: 0.05 } as const;
    k.add("cyl", 0, 0, 0, 0.62, 2.0, 0.62, white);
    for (const sy of [-1, 1]) for (const sx of [-1, 1]) k.add("sph", sx * 0.38, sy * 1.12, 0, 0.86, 0.86, 0.72, white);
    k.add("torus", 0, 0, 0, 0.72, 0.72, 2.4, GOLD_SURF, Math.PI / 2);
    return k;
  }, []);
  const pawRef = useRef<THREE.Group>(null);
  const boneRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (pawRef.current) {
      pawRef.current.rotation.y = t * 0.35 + Math.PI / 2;
      pawRef.current.position.y = 2.75 + Math.sin(t * 0.9) * 0.08;
    }
    if (boneRef.current) {
      boneRef.current.rotation.set(0, t * 0.4, 0.62);
      boneRef.current.position.y = 2.9 + Math.sin(t * 0.8) * 0.08;
    }
  });
  return (
    <>
      <group ref={pawRef} position={[PAW_MONUMENT.x, 2.75, PAW_MONUMENT.z]}>
        <KitMeshes kit={pawKit} cast />
      </group>
      <group ref={boneRef} position={[BONE_MONUMENT.x, 2.9, BONE_MONUMENT.z]}>
        <KitMeshes kit={boneKit} cast />
      </group>
    </>
  );
}

/** Water: still surfaces, two falls and a ring of jets (streaks scroll down in the material). */
function FountainWater({ mats }: { mats: MallMats }) {
  const falls = useMemo(() => {
    const lathe = (r0: number, y0: number, r1: number, y1: number) => {
      const pts = Array.from({ length: 9 }, (_, i) => {
        const t = i / 8;
        return new THREE.Vector2(r0 + (r1 - r0) * t, y0 + (y1 - y0) * t * t);
      });
      const g = new THREE.LatheGeometry(pts, 40);
      const uv = g.getAttribute("uv");
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 12, 1 - uv.getY(i));
      return g;
    };
    const jets = Array.from({ length: 12 }, (_, k) => {
      const a = (k / 12) * Math.PI * 2;
      const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(3.0, 0.4, 0), new THREE.Vector3(2.55, 2.2, 0), new THREE.Vector3(2.1, 0.4, 0));
      return new THREE.TubeGeometry(c, 14, 0.045, 6, false).rotateY(a);
    });
    return [lathe(0.99, 3.04, 1.42, 1.72), lathe(1.89, 1.84, 2.3, 0.36), ...jets];
  }, []);
  useEffect(() => () => falls.forEach((g) => g.dispose()), [falls]);
  return (
    <group position={[FOUNTAIN.x, 0, FOUNTAIN.z]}>
      {falls.map((g) => (
        <mesh key={g.uuid} geometry={g} material={mats.water} renderOrder={3} />
      ))}
      <mesh rotation-x={-Math.PI / 2} position-y={0.4}>
        <circleGeometry args={[FOUNTAIN.r - 0.38, 48]} />
        <meshStandardMaterial color="#6fd0ee" roughness={0.08} metalness={0.1} transparent opacity={0.72} emissive="#2aa5d2" emissiveIntensity={0.25} />
      </mesh>
    </group>
  );
}

const BALLOONS = ["#e4572e", "#ffc52e", "#2fa79a", "#4a86e8", "#ef5da8", "#ffffff", "#8bc34a"];
function Balloons() {
  const ref = useRef<THREE.Group>(null);
  const kit = useMemo(() => {
    const k = new Kit();
    BALLOONS.forEach((c, i) => {
      const a = (i / BALLOONS.length) * Math.PI * 2;
      const r = i ? 0.75 : 0;
      const y = 3.1 + (i % 3) * 0.42;
      k.add("sph", Math.cos(a) * r, y, Math.sin(a) * r, 0.62, 0.76, 0.62, { c, rough: 0.18, glow: 0.24 });
      k.add("cone", Math.cos(a) * r, y - 0.4, Math.sin(a) * r, 0.09, 0.08, 0.09, { c, glow: 0.2 });
      const len = y - 0.4;
      k.add("cyl", (Math.cos(a) * r) / 2, len / 2, (Math.sin(a) * r) / 2, 0.012, Math.hypot(len, r), 0.012, { c: "#ffffff", glow: 0.3 }, (Math.sin(a) * r) / len, 0, -(Math.cos(a) * r) / len);
    });
    return k;
  }, []);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    g.rotation.x = Math.sin(clock.elapsedTime * 0.7) * 0.05;
    g.rotation.z = Math.cos(clock.elapsedTime * 0.55) * 0.05;
  });
  return (
    <group ref={ref} position={[GIFTS.x + 1.05, 1.6, GIFTS.z - 0.55]}>
      <KitMeshes kit={kit} cast />
    </group>
  );
}

/** Sliding doors between the entrance hall and the mall. They open by themselves well before anyone reaches them. */
function GateDoors() {
  const g = MALL.gate;
  const W = (g.z1 - g.z0) / 4;
  const leaf = useMemo(() => {
    const frame = new Kit();
    const pane = new Kit();
    const h = g.height - 0.06;
    for (const s of [-1, 1]) frame.add("box", 0, h / 2, s * (W / 2 - 0.05), 0.08, h, 0.1, GOLD_SURF);
    for (const y of [0.09, h * 0.36, h - 0.06]) frame.add("box", 0, y, 0, 0.08, y < 0.1 ? 0.18 : 0.1, W, GOLD_SURF);
    // Not see-through on purpose: whatever is behind closed doors isn't drawn.
    pane.add("box", 0, h / 2, 0, 0.03, h - 0.1, W - 0.12, { c: "#1f5241", rough: 0.16, metal: 0.3, glow: 0.12 });
    for (const x of [-0.03, 0.03]) {
      pane.add("sph", x, h * 0.62, 0, 0.03, 0.62, 0.78, { c: "#e2ae52", m: "metal", rough: 0.3, metal: 1, glow: 0.2 });
      for (const [z, y, s] of [[-0.42, 0.3, 0.26], [-0.15, 0.48, 0.3], [0.15, 0.48, 0.3], [0.42, 0.3, 0.26]] as const) pane.add("sph", x, h * 0.62 + y, z, 0.03, s * 1.25, s, { c: "#e2ae52", m: "metal", rough: 0.3, metal: 1, glow: 0.2 });
    }
    return { frame, pane };
  }, [g.height, W]);
  const refs = useRef<(THREE.Group | null)[]>([]);
  const zc = (g.z0 + g.z1) / 2;
  useFrame((_, dt) => {
    const goal = mallGate.want ? 1 : 0;
    const step = Math.min(dt, 0.1) / 1.5;
    mallGate.open = goal > mallGate.open ? Math.min(1, mallGate.open + step) : Math.max(0, mallGate.open - step);
    const e = mallGate.open * mallGate.open * (3 - 2 * mallGate.open);
    refs.current.forEach((r, i) => {
      if (!r) return;
      const side = i < 2 ? -1 : 1;
      const outer = i % 2; // the outer leaf slides one width, the inner one two
      r.position.z = zc + side * (W * (outer ? 1.5 : 0.5) + e * W * (outer ? 1 : 2) * 0.995);
    });
  });
  return (
    <>
      {[0, 1, 2, 3].map((i) => (
        <group key={i} ref={(r) => { refs.current[i] = r; }} position={[g.x1 - (i % 2 ? 0.2 : 0.31), 0, zc]}>
          <KitMeshes kit={leaf.frame} />
          <KitMeshes kit={leaf.pane} />
        </group>
      ))}
    </>
  );
}

// ───────────────────────────── the mall ─────────────────────────────

/** Mounts parts one by one (~10 per second), so building the mall never freezes the picture. */
function useStages(total: number, on: boolean): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!on || n >= total) return;
    const id = setTimeout(() => setN(n + 1), 90);
    return () => clearTimeout(id);
  }, [n, total, on]);
  return n;
}

const LIGHT_POOL = [0, 1, 2, 3];
const WARM_EVERY = 4;

/** Posters, signs and plans, painted once. `settled`: painted, or it turned out they can't be. */
export function useMallPictures(lowPower: boolean): { pictures: Atlas<PictureId> | null; settled: boolean } {
  const [pictures, setPictures] = useState<Atlas<PictureId> | null>(null);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    let alive = true;
    let made: Atlas<PictureId> | null = null;
    mallPictures(lowPower)
      .then((a) => {
        made = a;
        if (alive) setPictures(a);
        else a.texture.dispose();
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setSettled(true);
      });
    return () => {
      alive = false;
      made?.texture.dispose();
    };
  }, [lowPower]);
  return { pictures, settled };
}

/** `build`: start on the avenues (the gate, part of the hall's view, is there from the start). */
export function Mall({ shops, lowPower, storeRef, kit, pictures, build }: { shops?: PublicShop[]; lowPower: boolean; storeRef: RefObject<THREE.Group | null>; kit: ReturnType<typeof useMallMaterials>; pictures: Atlas<PictureId> | null; build: boolean }) {
  const { mats, mirror } = kit;
  const root = useRef<THREE.Group>(null);
  const byId = useMemo(() => new Map((shops ?? []).map((s) => [s.id, s])), [shops]);
  const stage = useStages(9, build);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);

  const gate = useMemo(() => {
    const z = newZone();
    buildGate(z);
    return z;
  }, []);
  const targetGeo = useMemo(() => ({ open: shopTargetGeometry(true), closed: shopTargetGeometry(false) }), []);
  useEffect(() => () => {
    targetGeo.open.dispose();
    targetGeo.closed.dispose();
  }, [targetGeo]);

  const refs = useRef<Record<string, THREE.Group | null>>({});
  const points = useRef<(THREE.PointLight | null)[]>([]);
  const spots = useRef<(THREE.SpotLight | null)[]>([]);
  const view = useRef<MallView>({ store: true, golden: false, garden: false, courts: { welcome: false, fountain: false, park: false } });
  /** Frames since every program is there; −1 before that. */
  const warm = useRef(-1);

  // Leaving the page: doors shut again for the next visit.
  useLayoutEffect(() => () => {
    mallGate.open = 0;
    mallGate.want = false;
  }, []);

  // All parts are hung up: build their programs in the background, then warm up.
  useEffect(() => {
    if (stage < 9 || !root.current) return;
    let alive = true;
    compileAhead(gl, root.current, camera, scene)
      .catch(() => {})
      .then(() => {
        if (alive) warm.current = 0;
      });
    return () => {
      alive = false;
    };
  }, [stage, gl, scene, camera]);

  // Not drawn in the floor's reflection: the floors, and small things nobody could make out in it.
  const noMirror = useRef<THREE.Object3D[]>([]);
  useEffect(() => {
    noMirror.current = [root.current, storeRef.current].flatMap((g) => ["mall-floor", "no-mirror"].flatMap((name) => g?.getObjectsByProperty("name", name) ?? []));
  }, [stage, storeRef]);

  useFrame(({ camera, gl, scene }, dt) => {
    const { x, z } = camera.position;
    const v = mallViewAt(x, z, mallGate.open > 0, view.current);
    // Each part is drawn once behind the walls before anyone can walk in (its pictures go to the graphics card), one
    // every few frames so nobody notices.
    const parts = 2 + COURTS.length;
    const now = warm.current >= 0 && warm.current < parts * WARM_EVERY && warm.current % WARM_EVERY === 0 ? warm.current / WARM_EVERY : -1;
    if (warm.current >= 0 && warm.current <= parts * WARM_EVERY && warm.current++ === parts * WARM_EVERY) useStoreUi.setState({ mallReady: true });
    const built = warm.current > parts * WARM_EVERY;
    mallGate.want = built && x > 2 && x < 56 && z < 16;
    const r = refs.current;
    if (r.golden) r.golden.visible = (built && v.golden) || now === 0;
    if (r.garden) r.garden.visible = (built && v.garden) || now === 1;
    COURTS.forEach((c, i) => {
      if (r[c.id]) r[c.id]!.visible = (built && v.courts[c.id]) || now === 2 + i;
    });
    if (r.gate) r.gate.visible = x < 100 && z < 16;
    const store = storeRef.current;
    if (store && store.visible !== v.store) {
      // The number of lights must not change (three.js would rebuild every shader): stand-ins take over.
      let np = 0;
      let ns = 0;
      if (!v.store)
        store.traverse((o) => {
          if ((o as THREE.PointLight).isPointLight) np++;
          else if ((o as THREE.SpotLight).isSpotLight) ns++;
        });
      points.current.forEach((l, i) => { if (l) l.visible = i < np; });
      spots.current.forEach((l, i) => { if (l) l.visible = i < ns; });
      store.visible = v.store;
    }
    if (!lowPower) mirror.update(gl, scene, camera as THREE.PerspectiveCamera, dt, built, noMirror.current);
  });

  const court = (i: number) => {
    const c = COURTS[i]!;
    return (
      <group key={c.id} ref={(g) => { refs.current[c.id] = g; }} visible={false}>
        <CourtZone index={i} mats={mats} pictures={pictures} />
        {c.id === "fountain" && <FountainWater mats={mats} />}
        {c.id === "welcome" && <Balloons />}
      </group>
    );
  };

  return (
    <group ref={root} position-y={MALL_FLOOR_Y}>
      <group ref={(g) => { refs.current.gate = g; }}>
        <Zone parts={gate} floor={mats.court} mats={mats} pictures={pictures} />
        <GateDoors />
      </group>
      <group ref={(g) => { refs.current.golden = g; }} visible={false}>
        {stage > 0 && <AvenueZone id="golden" mats={mats} pictures={pictures} />}
        {stage > 1 && <AvenueShops units={unitsOf.golden} shops={byId} mats={mats} pictures={pictures} lowPower={lowPower} />}
        {stage > 2 && <Statues />}
      </group>
      {stage > 3 && court(0)}
      {stage > 4 && court(1)}
      <group ref={(g) => { refs.current.garden = g; }} visible={false}>
        {stage > 5 && <AvenueZone id="garden" mats={mats} pictures={pictures} />}
        {stage > 6 && <AvenueShops units={unitsOf.garden} shops={byId} mats={mats} pictures={pictures} lowPower={lowPower} />}
      </group>
      {stage > 7 && court(2)}
      {stage > 2 && <NearShops shops={byId} />}
      {MALL_UNITS.map((u) => {
        const s = byId.get(u.id);
        return <ShopTarget key={u.id} unit={u} shop={s} geometry={s?.state === "rented" && !s.storefront ? targetGeo.closed : targetGeo.open} />;
      })}
      {DIRECTORIES.map((d) => <DirectoryTarget key={`${d.x}:${d.z}`} {...d} />)}
      {LIGHT_POOL.map((i) => <pointLight key={`p${i}`} ref={(l) => { points.current[i] = l; }} intensity={0} visible={false} />)}
      {LIGHT_POOL.map((i) => <spotLight key={`s${i}`} ref={(l) => { spots.current[i] = l; }} intensity={0} visible={false} />)}
    </group>
  );
}

function AvenueZone({ id, mats, pictures }: { id: AvenueId; mats: MallMats; pictures: Atlas<PictureId> | null }) {
  const parts = useMemo(() => {
    const z = newZone();
    buildAvenue(z, AVENUES[id]);
    return z;
  }, [id]);
  return <Zone parts={parts} floor={mats[id]} mats={mats} pictures={pictures} />;
}

function CourtZone({ index, mats, pictures }: { index: number; mats: MallMats; pictures: Atlas<PictureId> | null }) {
  const parts = useMemo(() => {
    const z = newZone();
    buildCourt(z, COURTS[index]!);
    return z;
  }, [index]);
  return <Zone parts={parts} floor={mats.court} mats={mats} pictures={pictures} />;
}

