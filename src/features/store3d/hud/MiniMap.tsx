"use client";

/**
 * Round heading-up mini-map (the shopper stays in the middle pointing up, the mall turns around them), with the pin and
 * the way to it. A tap on it, or N, opens the big map (hud/MallMap). The mall is drawn once into an off-screen canvas;
 * only a rotated copy, the people and the route are drawn ~30×/s.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { useClub } from "@/features/club/club-store";
import type { PublicShop } from "@/features/rentals/format";
import { PLAN } from "@/features/mall-plan/PlanArt";
import { BEDS, CHECKOUT, ENTRANCE, FIXTURES, FLOORS, planTiles, RUNS, SIGHTS, SITE, SITE_H, SITE_W, TREES, type PlanRect, type Tile } from "@/features/mall-plan/plan-data";
import { QUESTS, type QuestId } from "@/lib/club/program";
import type { Sign } from "../layout";
import { CHRISTMAS_ON, XMAS_TREE } from "../env/christmas";
import { LUCKY_WHEEL, STAGE, STORE_ENV, SUPPORTERS_STAND } from "../env/hall";
import { AVENUES, COURTS, mallZoneName } from "../env/mall";
import { SHOP_DOOR, SHOP_UNITS, wallOf } from "../env/shops";
import { headingUpRotation, mapHeading, shelfLabels, type ShelfLabel } from "../map/map-geometry";
import { mapLive } from "../map/map-live";
import { useRoute } from "../map/route-store";
import { remotePoses, useNet } from "../multiplayer/net";
import { useStoreUi } from "../ui-store";
import { walkText } from "./MallMap";

const FONT = '"Segoe UI", system-ui, -apple-system, Roboto, sans-serif';
/** Metres across the dial. */
const ACROSS = 34;
const CLOSE_KEY = "KeyX";

/** The building in the plan's colours, `s` pixels per metre, origin at the site's corner. */
function drawBuilding(ctx: CanvasRenderingContext2D, s: number, tiles: Tile[]) {
  const box = (r: PlanRect, fill: string, grow = 0, round = 0) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    const a = [(r.x - grow - SITE.minX) * s, (r.y - grow - SITE.minZ) * s, (r.w + 2 * grow) * s, (r.h + 2 * grow) * s] as const;
    if (round && typeof ctx.roundRect === "function") ctx.roundRect(...a, round * s);
    else ctx.rect(...a);
    ctx.fill();
  };
  for (const t of tiles) {
    box(t, t.color, 0, 1);
    if (t.free) box(t, "rgba(255,255,255,0.78)", -0.35, 0.8);
    box({ x: t.door.x - t.door.w / 2, y: t.door.dir > 0 ? t.y + t.h - 1.3 : t.y, w: t.door.w, h: 1.3 }, t.color);
  }
  const rooms = [FLOORS.hall, FLOORS.gate, FLOORS.golden, FLOORS.garden, ...FLOORS.courts];
  for (const r of rooms) box(r, PLAN.wall, 0.45);
  box(FLOORS.hall, PLAN.hall);
  box(FLOORS.golden, PLAN.golden);
  box(FLOORS.garden, PLAN.garden);
  for (const r of FLOORS.courts) box(r, PLAN.court);
  box(FLOORS.gate, PLAN.amber);
  box(FLOORS.lawn, PLAN.lawn, 0, 1);
  for (const r of FIXTURES) box(r, "#ddd7c8");
  for (const r of RUNS) box(r, PLAN.shelf, 0, 0.2);
  for (const r of BEDS) box(r, PLAN.leaf, 0, 0.8);
  if (CHECKOUT) box(CHECKOUT, "#2f8f5b", 0, 0.3);
  box({ x: ENTRANCE.x - 0.5, y: ENTRANCE.z0, w: 0.9, h: ENTRANCE.z1 - ENTRANCE.z0 }, "#2f8f5b");
  const disc = (x: number, y: number, r: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc((x - SITE.minX) * s, (y - SITE.minZ) * s, r * s, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const t of TREES) disc(t.x, t.y, t.r, PLAN.leaf);
  disc(SIGHTS.dog.x, SIGHTS.dog.y, SIGHTS.dog.r + 0.4, PLAN.brand);
  disc(SIGHTS.dog.x, SIGHTS.dog.y, SIGHTS.dog.r * 0.55, PLAN.amber);
  disc(SIGHTS.duck.x, SIGHTS.duck.y, SIGHTS.duck.r * 0.8, PLAN.amber);
  disc(SIGHTS.champions.x, SIGHTS.champions.y, 1.3, PLAN.brand);
  disc(SIGHTS.champions.x, SIGHTS.champions.y, 0.7, PLAN.amber);
  disc(SIGHTS.fountain.x, SIGHTS.fountain.y, SIGHTS.fountain.r, "#ffffff");
  disc(SIGHTS.fountain.x, SIGHTS.fountain.y, SIGHTS.fountain.r - 0.7, PLAN.water);
  disc(SIGHTS.gifts.x, SIGHTS.gifts.y, SIGHTS.gifts.r, PLAN.red);
  disc(SIGHTS.paw.x, SIGHTS.paw.y, 2, "#c98b22");
  disc(SIGHTS.bone.x, SIGHTS.bone.y, 2, "#c98b22");
  disc(SIGHTS.wheel.x, SIGHTS.wheel.y, 1.4, "#c98b22");
  if (SIGHTS.tree) disc(SIGHTS.tree.x, SIGHTS.tree.y, 1.7, "#1f5a45");
}

function shopName(id: string, label: string, byId: Map<string, PublicShop>): string {
  const s = byId.get(id);
  const brand = s?.state === "rented" ? (s.brand ?? s.storefront?.brand ?? "").trim() : "";
  const num = label.replace("SHOP", "Shop");
  return brand ? `${brand.length > 22 ? `${brand.slice(0, 21)}…` : brand} · ${num}` : s?.state === "rented" ? `${num} · reserved` : `${num} · for rent`;
}

/** Where the shopper is, in words (shown under the dial). */
function zoneName(x: number, z: number, shelves: ShelfLabel[], byId: Map<string, PublicShop>): string {
  const near = (ax: number, az: number, r: number) => Math.hypot(x - ax, z - az) < r;
  for (const u of SHOP_UNITS) {
    const { inner } = wallOf(u);
    const inside = x > u.roomX0 && x < u.roomX1 && (u.side === "N" ? z > inner && z < inner + u.depth : z < inner && z > inner - u.depth);
    if (inside || (Math.abs(x - u.x) < SHOP_DOOR.width / 2 + 1.2 && Math.abs(z - inner) < 3.2)) return shopName(u.id, u.label, byId);
  }
  const mall = mallZoneName(x, z);
  if (mall) return mall;
  if (near(LUCKY_WHEEL.x, LUCKY_WHEEL.z, 4.5)) return "Lucky wheel";
  if (CHRISTMAS_ON && near(XMAS_TREE.x, XMAS_TREE.z, XMAS_TREE.radius + 2)) return "Christmas tree";
  if (near(SUPPORTERS_STAND.x, SUPPORTERS_STAND.z, 3.5)) return "Supporters wall";
  const co = STORE_ENV.checkout;
  if (co && near((co.min[0] + co.max[0]) / 2, (co.min[2] + co.max[2]) / 2, 3)) return "Checkout";
  const a = shelves.find((l) => near(l.x, l.z, 1.9));
  if (a) return a.text.length > 28 ? `${a.text.slice(0, 27)}…` : a.text;
  if (near(STAGE.x, STAGE.z, STAGE.r + 2.2)) return "Golden balloon dog";
  return "Entrance hall";
}

function Dial({ size, tiles, aisles, byId, onZone }: { size: number; tiles: Tile[]; aisles: ShelfLabel[]; byId: Map<string, PublicShop>; onZone: (zone: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const s = size / ACROSS;
    const art = document.createElement("canvas");
    // One bitmap of the whole site: at most ~2,600 px wide.
    const q = Math.min(dpr, 2600 / (SITE_W * s));
    art.width = Math.round(SITE_W * s * q);
    art.height = Math.round(SITE_H * s * q);
    const actx = art.getContext("2d");
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!actx || !c || !ctx) return;
    actx.scale(q, q);
    drawBuilding(actx, s, tiles);
    c.width = c.height = Math.round(size * dpr);
    const R = size / 2;
    const cx = R;
    const cy = R + size * 0.12; // a little below the centre: more of what's ahead
    let raf = 0;
    let last = 0;
    let lastZone = "";
    let zoneAt = 0;

    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (t - last < 33) return;
      last = t;
      const p = mapLive.player;
      if (!p.valid) return;
      const rot = headingUpRotation(mapHeading(p.yaw));
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      const sx = (x: number, z: number) => cx + ((x - p.x) * cos - (z - p.z) * sin) * s;
      const sy = (x: number, z: number) => cy + ((x - p.x) * sin + (z - p.z) * cos) * s;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.beginPath();
      ctx.arc(R, R, R - 2, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = PLAN.ground;
      ctx.fillRect(0, 0, size, size);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.drawImage(art, (SITE.minX - p.x) * s, (SITE.minZ - p.z) * s, SITE_W * s, SITE_H * s);
      ctx.restore();

      // The way to the pin.
      const { route, dest } = useRoute.getState();
      if (route && dest) {
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (const [w, color] of [[7, "#ffffff"], [4.2, PLAN.brand]] as const) {
          ctx.lineWidth = w;
          ctx.strokeStyle = color;
          ctx.beginPath();
          route.points.forEach(([x, z], i) => (i ? ctx.lineTo(sx(x, z), sy(x, z)) : ctx.moveTo(sx(x, z), sy(x, z))));
          ctx.stroke();
        }
      }

      // Shop numbers, upright.
      const fs = Math.max(10, size * 0.058);
      ctx.font = `800 ${fs}px ${FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const tile of tiles) {
        const x = tile.door.x;
        const z = tile.door.y - tile.door.dir * 3.6;
        const X = sx(x, z);
        const Y = sy(x, z);
        if ((X - R) ** 2 + (Y - R) ** 2 > (R - fs) ** 2) continue;
        ctx.lineWidth = 3;
        ctx.strokeStyle = "#ffffff";
        ctx.strokeText(tile.num, X, Y);
        ctx.fillStyle = tile.color;
        ctx.fillText(tile.num, X, Y);
      }

      // Demo shoppers, then real people.
      const dot = (x: number, z: number, r: number, color: string) => {
        ctx.beginPath();
        ctx.arc(sx(x, z), sy(x, z), r, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "#ffffff";
        ctx.stroke();
      };
      for (const b of mapLive.bots) dot(b.x, b.z, 3, b.color);
      const { members, me } = useNet.getState();
      const now = performance.now();
      for (const m of members) {
        const r = m.id === me.id ? undefined : remotePoses.get(m.id);
        if (r && now - r.at < 5000) dot(r.pose[0], r.pose[2], 4.2, m.color);
      }

      // The shopper: view cone + arrow, always pointing up.
      const reach = size * 0.36;
      const cone = ctx.createRadialGradient(cx, cy, 0, cx, cy, reach);
      cone.addColorStop(0, "rgba(26,115,232,0.42)");
      cone.addColorStop(1, "rgba(26,115,232,0)");
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, reach, -Math.PI / 2 - 0.6, -Math.PI / 2 + 0.6);
      ctx.closePath();
      ctx.fill();
      const a = Math.max(9, size * 0.052);
      ctx.beginPath();
      ctx.moveTo(cx, cy - a);
      ctx.lineTo(cx + a * 0.76, cy + a * 0.8);
      ctx.lineTo(cx, cy + a * 0.4);
      ctx.lineTo(cx - a * 0.76, cy + a * 0.8);
      ctx.closePath();
      ctx.lineWidth = 4;
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();
      ctx.fillStyle = "#1a73e8";
      ctx.fill();
      ctx.restore();

      // Rim.
      ctx.strokeStyle = PLAN.amber;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(R, R, R - 2.5, 0, Math.PI * 2);
      ctx.stroke();
      // The pin: on its spot, or on the rim in its direction while it is out of sight.
      if (dest) {
        let X = sx(dest.x, dest.z);
        let Y = sy(dest.x, dest.z);
        const d = Math.hypot(X - R, Y - R);
        const lim = R - 13;
        if (d > lim) {
          X = R + ((X - R) / d) * lim;
          Y = R + ((Y - R) / d) * lim;
        }
        ctx.beginPath();
        ctx.arc(X, Y, 8.5, 0, Math.PI * 2);
        ctx.fillStyle = PLAN.red;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#ffffff";
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(X, Y, 2.8, 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
      }

      if (t - zoneAt > 250) {
        zoneAt = t;
        const zone = zoneName(p.x, p.z, aisles, byId);
        if (zone !== lastZone) {
          lastZone = zone;
          onZone(zone);
          discover(zone);
        }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [size, tiles, aisles, byId, onZone]);

  return <canvas ref={ref} style={{ width: size, height: size }} className="block rounded-full" aria-hidden />;
}

/** Club members get points the first time they walk into each place (features/club). */
const DISCOVERIES = new Map<string, QuestId>([
  [AVENUES.golden.name, "golden"],
  [AVENUES.garden.name, "garden"],
  ...COURTS.map((c) => [c.name, c.id] as [string, QuestId]),
]);
function discover(zone: string) {
  const id = DISCOVERIES.get(zone);
  if (!id || useStoreUi.getState().inspect) return;
  void useClub.getState().quest(id).then((points) => {
    if (points) useStoreUi.getState().showToast(`${QUESTS[id].done}: +${points} points`);
  });
}

/** HUD: mini-map with the zone name, and the pin's name + distance while one is set. */
export function MiniMap({ signs, shops }: { signs: Sign[]; shops?: PublicShop[] }) {
  const byId = useMemo(() => new Map((shops ?? []).map((s) => [s.id, s])), [shops]);
  const tiles = useMemo(() => planTiles(byId), [byId]);
  const aisles = useMemo(() => shelfLabels(signs), [signs]);
  const locked = useStoreUi((s) => s.locked);
  const inspect = useStoreUi((s) => s.inspect);
  const touchMode = useStoreUi((s) => s.touchMode);
  const overlayOpen = useStoreUi((s) => !!s.openProductId);
  const dest = useRoute((s) => s.dest);
  const left = useRoute((s) => s.left);
  const clear = useRoute((s) => s.clear);
  const [[vw, vh], setWindow] = useState([1280, 800]);
  const [zone, setZone] = useState("Entrance hall");

  useEffect(() => {
    const onResize = () => setWindow([window.innerWidth, window.innerHeight]);
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  useEffect(() => () => useRoute.getState().clear(), []);

  const openMap = useCallback(() => {
    const ui = useStoreUi.getState();
    ui.openDirectory(true);
    ui.releaseLock();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || (t instanceof Element && t.closest("input, textarea, select"))) return;
      const ui = useStoreUi.getState();
      if (e.code === "KeyN") {
        if (ui.directoryOpen) {
          ui.openDirectory(false);
          if (ui.avatarChosen) ui.requestLock();
        } else if (ui.locked || ui.inspect) openMap();
      } else if (e.code === CLOSE_KEY && ui.locked) useRoute.getState().clear();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openMap]);

  if (!(locked || inspect) || overlayOpen) return null;
  const size = Math.round(touchMode ? Math.max(92, Math.min(140, vw * 0.3, vh * 0.26)) : Math.max(132, Math.min(220, vw * 0.2, vh * 0.235)));

  return (
    <div
      className="pointer-events-none fixed z-20 flex select-none flex-col items-center gap-2"
      style={{ [touchMode ? "left" : "right"]: `calc(env(safe-area-inset-${touchMode ? "left" : "right"}, 0px) + 1rem)`, top: "calc(env(safe-area-inset-top, 0px) + 1rem)" }}
    >
      {/* Touch: only the round map is a tap target (the zone label must not cover the Pause button).
          Touch size min(140px, 30vw) + 12px padding: TOUCH_PAUSE_LEFT (TouchControls) sits right of it. */}
      <button
        type="button"
        onClick={openMap}
        tabIndex={touchMode ? 0 : -1}
        aria-label={`Open the mall map. You are at: ${zone}`}
        className={`rounded-full bg-[#0d0f0e] p-1.5 shadow-[0_10px_40px_rgba(0,0,0,0.45)] ${touchMode || inspect ? "pointer-events-auto" : ""}`}
      >
        <Dial size={size} tiles={tiles} aisles={aisles} byId={byId} onZone={setZone} />
      </button>
      <div className="flex max-w-[16rem] items-center gap-2 rounded-full bg-ink/85 px-3.5 py-1.5 text-cream shadow-lg backdrop-blur" role="status">
        <span className="truncate text-xs font-semibold">{zone}</span>
        {!touchMode && <span className="ml-1 flex shrink-0 items-center gap-1.5 text-[11px] text-cream/75"><kbd className="rounded bg-cream/15 px-1.5 py-0.5 font-mono text-[10px] text-cream">N</kbd>Map</span>}
      </div>
      {dest && (
        <div className="flex max-w-[16rem] items-center gap-2.5 rounded-2xl bg-white px-3 py-2 text-ink shadow-lg">
          <span aria-hidden className="h-3 w-3 shrink-0 rounded-full bg-[#e4342b] ring-2 ring-[#e4342b]/25" />
          <span className="min-w-0">
            <span className="block truncate text-xs font-bold">{dest.name}</span>
            <span className="block text-[11px] tabular-nums text-ink-soft">{left} m, {walkText(left)}</span>
          </span>
          {touchMode ? (
            <button type="button" onClick={clear} aria-label="Remove the pin" className="pointer-events-auto grid h-8 w-8 shrink-0 place-items-center rounded-full bg-sand"><X aria-hidden className="h-4 w-4" /></button>
          ) : (
            <kbd title="Remove the pin" className="shrink-0 rounded bg-sand px-1.5 py-0.5 font-mono text-[10px]">X</kbd>
          )}
        </div>
      )}
    </div>
  );
}
