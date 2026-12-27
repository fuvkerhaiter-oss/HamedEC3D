"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import { useCart } from "@/features/cart/cart-store";
import { categoryColor } from "@/lib/catalog/colors";
import { resizedImageUrl } from "@/lib/catalog/image";
import { priceIn, type Category, type Product } from "@/lib/catalog/types";
import { MARKETS } from "@/lib/markets";
import { formatMoney } from "@/lib/money";
import { Text } from "./Text";
import { HALL } from "./env/hall";
import type { Box, EnvLayout } from "./env/types";
import { useInteractable } from "./interactables";
import type { ItemPlacement, PriceTag, ShelfRun, StoreLayout } from "./layout";
import { ShelfModels, useNearShelf } from "./shelf/ShelfModels";
import { useStoreUi, type InteractionTarget } from "./ui-store";
import { MALL_FLOOR_Y } from "./env/mall";
import { Hall } from "./hall/Hall";
import { Mall, useMallMaterials, useMallPictures } from "./mall/Mall";
import { ChristmasDecor, ChristmasLights } from "./xmas/ChristmasDecor";
import { XmasSpeakers } from "./xmas/XmasSpeakers";
import { CHRISTMAS_ON } from "./env/christmas";
import type { Champion } from "@/lib/club/wardrobe";
import type { SupportersWall } from "@/lib/storefront/supporters";
import type { PublicShop } from "@/features/rentals/format";

export interface StoreCatalog {
  categories: Category[];
  products: Product[];
  /** Supporters wall in the entrance hall (admin /admin/supporters); absent = empty board. */
  supporters?: SupportersWall;
  /** Rental shop availability + approved brand names (lib/rentals/public); absent = every shop "for rent". */
  shops?: PublicShop[];
  /** The best members of the club who want to be shown, best first (lib/club/looks); absent = a free stage. */
  champions?: Champion[];
  /** Saving mode (lib/usage): smaller shelf photos. */
  saver?: boolean;
  /** Goldie, the AI assistant, is switched on and can answer. */
  assistant?: boolean;
  /** Goldie, the golden dog, is in the store (also while his voice rests). */
  dog?: boolean;
}

const center = (b: Box) => b.min.map((v, i) => (v + b.max[i]!) / 2) as [number, number, number];

/** The loading screen's doors take about two seconds to swing open; the avenues are built after that. */
const AFTER_DOORS_MS = 2300;

/** `inMall`: the visitor's link starts in an avenue. `children`: mounted once the hall's first pictures are painted. */
export function StoreScene({ env, layout, catalog, lowPower = false, inMall = false, children }: { env: EnvLayout; layout: StoreLayout; catalog: StoreCatalog; lowPower?: boolean; inMall?: boolean; children?: ReactNode }) {
  const colorOf = useMemo(() => {
    const cat = new Map(catalog.categories.map((c, i) => [c.id, categoryColor(c.slug, i)]));
    // Per-product colour from the layout (neighbours on a shelf differ); category colour only as a fallback.
    return (p: Product) => layout.colors[p.id] ?? cat.get(p.categoryId) ?? categoryColor(undefined);
  }, [catalog.categories, layout.colors]);
  const productById = useMemo(() => new Map(catalog.products.map((p) => [p.id, p])), [catalog.products]);
  // One after the other: the hall, then (doors open) the avenues, then the seasonal decoration (~3 MB of models).
  const hallReady = useStoreUi((s) => s.hallReady);
  const ready = useStoreUi((s) => s.ready);
  const mallReady = useStoreUi((s) => s.mallReady);
  // On the homepage the store is only a background preview: the seasonal models wait until the shopper enters.
  const previewOnly = useStoreUi((s) => s.stage === "preview");
  const storeRef = useRef<THREE.Group>(null);
  const [doorsOpen, setDoorsOpen] = useState(false);
  // Building the avenues keeps a phone busy for seconds: not in the moment the fitting room is opening.
  const wait = useStoreUi((s) => s.avatarPickerOpen && !s.fittingReady);
  const [building, setBuilding] = useState(false);
  if (doorsOpen && !wait && !building) setBuilding(true);
  useEffect(() => {
    if (!ready || previewOnly) return;
    const id = window.setTimeout(() => setDoorsOpen(true), AFTER_DOORS_MS);
    return () => window.clearTimeout(id);
  }, [ready, previewOnly]);
  const kit = useMallMaterials(lowPower);
  const { pictures, settled } = useMallPictures(lowPower);

  return (
    <>
      <Lighting lowPower={lowPower} />
      <Mall shops={catalog.shops} lowPower={lowPower} storeRef={storeRef} kit={kit} pictures={pictures} build={inMall ? hallReady : building} />
      <group ref={storeRef}>
      <Hall mats={kit.mats} pictures={pictures} lowPower={lowPower} supporters={catalog.supporters} products3d={catalog.products.some((p) => !!p.asset.glbUrl)} />
      {CHRISTMAS_ON && (
        <group position-y={MALL_FLOOR_Y}>
          <ChristmasLights lowPower={lowPower} />
          {mallReady && !previewOnly && <ChristmasDecor env={env} lowPower={lowPower} />}
        </group>
      )}
      {CHRISTMAS_ON && <XmasSpeakers env={env} lowPower={lowPower} />}
      <ShelfBlockers env={env} />
      <group name="no-mirror">
      {catalog.products.map((p) => {
        const placements = layout.items[p.id];
        return placements ? (
          <ShelfProduct key={`${p.id}-${placements.length}`} product={p} placements={placements} runs={layout.runs[p.id]} color={colorOf(p)} lowPower={lowPower} smallPhotos={lowPower || !!catalog.saver} />
        ) : null;
      })}
      <PriceTags tags={layout.priceTags} productById={productById} />
      {layout.signs.map((s) => <ShelfSign key={s.position.join()} text={s.text} position={s.position} rotationY={s.rotationY} />)}
      </group>
      {env.checkout && <CheckoutZone box={env.checkout} />}
      </group>
      {settled && children}
    </>
  );
}

/** lowPower (phones/tablets): half-res shadow map (4× less memory + fill) and env map; same look at phone pixel sizes. */
function Lighting({ lowPower }: { lowPower: boolean }) {
  const sun = useRef<THREE.DirectionalLight>(null);
  const place = useRef("");
  const frame = useRef(0);
  const target = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ camera, gl }) => {
    const l = sun.current;
    if (!l) return;
    // The sun stands high over the glass roofs; its shadows cover the area around the visitor.
    const px = Math.round(camera.position.x / 4) * 4;
    const pz = Math.round(camera.position.z / 4) * 4;
    const key = `${px}:${pz}`;
    if (place.current !== key) {
      place.current = key;
      l.position.set(px + 5, 24, pz + 7);
      target.position.set(px, 0, pz);
      target.updateMatrixWorld();
    }
    // Shadows are redrawn every second frame (third on phones): only trolleys and shoppers move.
    gl.shadowMap.autoUpdate = false;
    if (frame.current++ % (lowPower ? 3 : 2) === 0) gl.shadowMap.needsUpdate = true;
  });
  return (
    <>
      <hemisphereLight args={["#fffaf0", "#c9bda8", 1.75]} />
      <primitive object={target} />
      <directionalLight
        ref={sun}
        target={target}
        position={[5, 24, 7]}
        intensity={1.8}
        castShadow
        shadow-mapSize={lowPower ? [1024, 1024] : [2048, 2048]}
        shadow-camera-left={-26}
        shadow-camera-right={26}
        shadow-camera-top={26}
        shadow-camera-bottom={-26}
        shadow-camera-far={45}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />
      {/* Reflections of a bright hall for everything that isn't built from the kit, without downloading an HDR file. */}
      <Environment resolution={lowPower ? 128 : 256} frames={1} environmentIntensity={0.7}>
        <Lightformer form="rect" intensity={1.1} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[38, 16, 1]} />
        <Lightformer form="rect" intensity={0.7} color="#ffe2b8" position={[0, 1.5, 8]} scale={[38, 3, 1]} />
        <Lightformer form="rect" intensity={0.6} position={[-19, 2, 0]} rotation-y={Math.PI / 2} scale={[16, 3, 1]} />
      </Environment>
    </>
  );
}

/** Invisible dividers so the crosshair can't pick products through the back of a gondola. */
function ShelfBlockers({ env }: { env: EnvLayout }) {
  return (
    <>
      {env.runs.map((r) => <Blocker key={r.id} box={r.box} />)}
    </>
  );
}
function Blocker({ box }: { box: Box }) {
  const ref = useRef<THREE.Mesh>(null);
  useInteractable(ref, null);
  const [cx, cy, cz] = center(box);
  return (
    <mesh ref={ref} position={[cx, cy, cz]} visible={false}>
      <boxGeometry args={[box.max[0] - box.min[0], box.max[1] - box.min[1], 0.06]} />
      <meshBasicMaterial />
    </mesh>
  );
}

/** A product on its shelves: its real 3D model when it has one and the shopper is near, photo boxes otherwise. */
function ShelfProduct({ product: p, placements, runs, color, lowPower, smallPhotos }: { product: Product; placements: ItemPlacement[]; runs?: ShelfRun[]; color: string; lowPower: boolean; smallPhotos: boolean }) {
  const near = useNearShelf(runs, !!p.asset.glbUrl);
  const highlighted = useStoreUi((s) => s.target?.key === `product:${p.id}`);
  const [standing, setStanding] = useState(false);
  return (
    <group>
      <ProductInstances product={p} placements={placements} color={color} hidden={standing} />
      {!standing && <ProductFaces product={p} url={p.imageUrl ? resizedImageUrl(p.imageUrl, smallPhotos ? 256 : 640) : null} placements={placements} color={color} maxSize={lowPower ? 256 : 512} />}
      {near && runs && p.asset.glbUrl && <ShelfModels url={p.asset.glbUrl} heightM={p.asset.heightMeters} runs={runs} lowPower={lowPower} highlighted={highlighted} onReady={setStanding} />}
    </group>
  );
}

function ProductInstances({ product, placements, color, hidden }: { product: Product; placements: ItemPlacement[]; color: string; hidden: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const target = useMemo<InteractionTarget>(
    () => ({ key: `product:${product.id}`, kind: "product", productId: product.id, label: product.name }),
    [product.id, product.name],
  );
  useInteractable(ref, target);
  const highlighted = useStoreUi((s) => s.target?.key === target.key);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const c = new THREE.Color();
    placements.forEach((it, i) => {
      q.setFromEuler(e.set(0, it.rotationY, 0));
      m.compose(p.set(...it.position), q, s.set(...it.scale));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.set(color).offsetHSL(0, 0, (((i * 37) % 7) - 3) * 0.012));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [placements, color]);

  // Placeholder shapes until a product GLB is uploaded for this product (never a look-alike of another product).
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, placements.length]} castShadow receiveShadow>
      <boxGeometry />
      {/* Hidden boxes still catch the crosshair for the model standing there (far cheaper to hit than the model). */}
      <meshStandardMaterial visible={!hidden} roughness={0.5} emissive={color} emissiveIntensity={highlighted ? 0.45 : 0} />
    </instancedMesh>
  );
}

/** Front label of a product without a photo: its name on the box's own colour, so nobody has to guess what stands there. */
function nameLabel(name: string, color: string, aspect: number): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = Math.round(256 / Math.min(1.6, Math.max(0.5, aspect)));
  const g = c.getContext("2d")!;
  g.fillStyle = color;
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#fffaf0";
  g.beginPath();
  g.roundRect(14, 14, c.width - 28, c.height - 28, 18);
  g.fill();
  const font = getComputedStyle(document.documentElement).getPropertyValue("--font-bricolage").trim();
  const size = (px: number) => (g.font = `800 ${px}px ${font ? `${font}, ` : ""}sans-serif`);
  g.fillStyle = "#14201a";
  g.textAlign = "center";
  g.textBaseline = "middle";
  const [w, h] = [c.width - 52, c.height - 60];
  let lines: string[] = [];
  let px = 46;
  for (; px >= 18; px -= 3) {
    size(px);
    lines = [];
    let fits = true;
    for (const word of name.trim().split(/\s+/)) {
      if (g.measureText(word).width > w) fits = false;
      const last = lines[lines.length - 1];
      if (last !== undefined && g.measureText(`${last} ${word}`).width <= w) lines[lines.length - 1] = `${last} ${word}`;
      else lines.push(word);
    }
    if (fits && lines.length * px * 1.12 <= h) break;
  }
  const shown = lines.slice(0, Math.max(1, Math.floor(h / (px * 1.12))));
  shown.forEach((l, i) => g.fillText(l, c.width / 2, c.height / 2 + (i - (shown.length - 1) / 2) * px * 1.12, w));
  return new THREE.CanvasTexture(c);
}

/**
 * The product's main image (managed in Admin → Product images) as a front label on every shelf placeholder; its name
 * when there is no photo. One texture + one instanced plane mesh per product; nothing renders if the image can't load.
 */
function ProductFaces({ product, url, placements, color, maxSize }: { product: Product; url: string | null; placements: ItemPlacement[]; color: string; maxSize: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const [texture, setTexture] = useState<THREE.Texture | null>(null);
  const first = placements[0]?.scale;
  const aspect = first ? first[0] / first[1] : 1;
  const name = product.name;
  useEffect(() => {
    let disposed = false;
    let tex: THREE.Texture | null = null;
    if (!url) {
      tex = nameLabel(name, color, aspect);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      const made = tex;
      const id = requestAnimationFrame(() => setTexture(made));
      return () => {
        cancelAnimationFrame(id);
        made.dispose();
      };
    }
    const loader = new THREE.ImageLoader();
    loader.setCrossOrigin("anonymous");
    loader.load(url, (img) => {
      if (disposed) return;
      // Uploaded photos can be 2400 px+ (≈20 MB of GPU memory each with mipmaps). A shelf label never needs
      // that: downscale before upload so a large catalog can't exhaust phone (especially iPhone) GPU memory.
      const t = downscaledTexture(img, maxSize);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      tex = t;
      setTexture(t);
    }, undefined, () => setTexture(null));
    return () => {
      disposed = true;
      tex?.dispose();
    };
  }, [url, maxSize, name, color, aspect]);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh || !texture) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const offset = new THREE.Vector3();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    placements.forEach((it, i) => {
      q.setFromEuler(e.set(0, it.rotationY, 0));
      offset.set(0, 0, it.scale[2] / 2 + 0.002).applyQuaternion(q); // just in front of the box's aisle-facing side
      pos.set(...it.position).add(offset);
      m.compose(pos, q, scl.set(it.scale[0] * 0.9, it.scale[1] * 0.9, 1));
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [placements, texture]);

  if (!texture) return null;
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, placements.length]} raycast={() => null}>
      <planeGeometry />
      <meshStandardMaterial map={texture} roughness={0.6} />
    </instancedMesh>
  );
}

/** Texture from an image, resized on a canvas so its longest side is at most `maxSize` px. */
function downscaledTexture(img: HTMLImageElement, maxSize: number): THREE.Texture {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const k = maxSize / Math.max(w, h, 1);
  if (k < 1) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * k));
    canvas.height = Math.max(1, Math.round(h * k));
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return new THREE.CanvasTexture(canvas);
    }
  }
  const t = new THREE.Texture(img);
  t.needsUpdate = true;
  return t;
}

/** Shelf-edge labels with live prices from the catalog, in the shopper's market currency. */
function PriceTags({ tags, productById }: { tags: PriceTag[]; productById: Map<string, Product> }) {
  const market = MARKETS[useCart((s) => s.market)];
  return (
    <>
      {tags.map((t, i) => {
        const p = productById.get(t.productId);
        if (!p) return null;
        const prices = p.variants.map((v) => priceIn(v, market.currency)).filter((m) => m !== null);
        const cheapest = prices.sort((a, b) => a.amount - b.amount)[0];
        const soldOut = p.variants.every((v) => v.stockQuantity <= 0);
        const label = soldOut ? "Sold out" : cheapest ? `${prices.length > 1 ? "from " : ""}${formatMoney(cheapest, market.locale)}` : "—";
        // Price left, name right; narrower where many products share a shelf.
        const w = Math.min(0.5, Math.max(0.2, t.width));
        const k = Math.min(1, w / 0.42);
        const price = (label.length > 9 ? 0.03 : 0.039) * k;
        const left = Math.min(w * 0.5, label.length * price * 0.62 + 0.022);
        return (
          <group key={i} position={t.position} rotation-y={t.rotationY}>
            {/* In front of the brass lip of the board, which stands out by 12 mm. */}
            <mesh position={[0, 0, 0.012]}>
              <planeGeometry args={[w, 0.07 * k + 0.004]} />
              <meshStandardMaterial color={soldOut ? "#fde8e6" : "#fffdf6"} emissive={soldOut ? "#fde8e6" : "#fffdf6"} emissiveIntensity={0.25} roughness={0.6} />
            </mesh>
            <Text position={[-w / 2 + left / 2 + 0.004, 0, 0.0145]} fontSize={price} color={soldOut ? "#b42318" : "#0d0f0e"} anchorX="center" anchorY="middle" fontWeight={800}>
              {label}
            </Text>
            <Text position={[-w / 2 + left + 0.012, 0, 0.0145]} fontSize={0.0185 * k} maxWidth={w - left - 0.024} lineHeight={1.15} color="#23302a" anchorX="left" anchorY="middle" textAlign="left">
              {p.name.length > 44 ? `${p.name.slice(0, 42).trimEnd()}…` : p.name}
            </Text>
          </group>
        );
      })}
    </>
  );
}

/** Departments of a wall shelf in gold on its green arch. */
function ShelfSign({ text, position, rotationY }: { text: string; position: [number, number, number]; rotationY: number }) {
  return (
    <Text position={position} rotation-y={rotationY} fontSize={text.length > 34 ? 0.19 : text.length > 18 ? 0.24 : 0.34} maxWidth={2.5} lineHeight={1.12} letterSpacing={0.01} color="#f7dfa6" anchorX="center" anchorY="middle" textAlign="center" fontWeight={700}>
      {text}
    </Text>
  );
}

/** The till: aim + E opens cart & checkout. */
function CheckoutZone({ box }: { box: Box }) {
  const ref = useRef<THREE.Mesh>(null);
  const target = useMemo<InteractionTarget>(() => ({ key: "checkout", kind: "checkout", label: "Checkout counter" }), []);
  useInteractable(ref, target);
  const [cx, cy, cz] = center(box);
  return (
    <>
      <mesh ref={ref} position={[cx, cy, cz]} visible={false}>
        <boxGeometry args={[box.max[0] - box.min[0] + 0.1, box.max[1] - box.min[1] + 0.1, box.max[2] - box.min[2] + 0.1]} />
        <meshBasicMaterial />
      </mesh>
      <Text position={[cx, 2.99, HALL.z0 + 0.215]} fontSize={0.4} letterSpacing={0.06} color="#f7dfa6" anchorX="center" anchorY="middle" fontWeight={700}>
        CHECKOUT
      </Text>
    </>
  );
}
