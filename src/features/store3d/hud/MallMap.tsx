"use client";

/**
 * The big map: the whole mall from above with every shop, avenue, court and the entrance hall. Tap a shop, a landmark or any
 * spot on the floor to drop the pin; the way there is drawn at once, then followed on the mini-map and by arrows on the
 * floor (map/RouteGuide). Opened with N, the round map, the pause menu or a touch screen in the mall.
 */
import { Crosshair, Footprints, List, MapPin, Maximize, Minus, Navigation, Plus, Search, Store, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PublicShop } from "@/features/rentals/format";
import { PLAN, PlanArt } from "@/features/mall-plan/PlanArt";
import { planTiles } from "@/features/mall-plan/plan-data";
import type { Sign } from "../layout";
import { mallZoneName } from "../env/mall";
import { mapHeading, shelfLabels } from "../map/map-geometry";
import { mapLive } from "../map/map-live";
import { allPlaces, shopAt, type Place, type PlaceKind } from "../map/places";
import { floorSpot, useRoute, walkSeconds } from "../map/route-store";
import { remotePoses, useNet } from "../multiplayer/net";
import { useStoreUi } from "../ui-store";
import { usePanZoom } from "./use-pan-zoom";

type Filter = "all" | "rented" | "free" | "sight" | "aisle";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "rented", label: "Open shops" },
  { id: "free", label: "For rent" },
  { id: "sight", label: "Sights" },
  { id: "aisle", label: "Our shelves" },
];
const KIND_ORDER: PlaceKind[] = ["shop", "sight", "service", "aisle"];

const matches = (p: Place, f: Filter) =>
  f === "all" ? true : f === "rented" ? p.kind === "shop" && !p.free : f === "free" ? p.kind === "shop" && !!p.free : f === "sight" ? p.kind === "sight" : p.kind === "aisle" || p.kind === "service";

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export const walkText = (metres: number) => {
  const s = walkSeconds(metres);
  return s < 60 ? `${s} s walk` : `${Math.round(s / 30) / 2} min walk`;
};

function PlaceIcon({ p, color }: { p: Place; color?: string }) {
  if (p.kind === "shop")
    return (
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl font-display text-sm text-white" style={{ background: p.free ? "#fff" : color, color: p.free ? color : "#fff", boxShadow: `inset 0 0 0 2px ${color}` }}>
        {p.shopId!.slice(5).padStart(2, "0")}
      </span>
    );
  return (
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#f2f1ea] text-[#12392b]">
      {p.kind === "aisle" ? <Store aria-hidden className="h-4 w-4" /> : <MapPin aria-hidden className="h-4 w-4" />}
    </span>
  );
}

/** Shopper, other people and bots: moves every frame by itself, no React renders. */
function LiveLayer() {
  const me = useRef<SVGGElement>(null);
  const cone = useRef<SVGGElement>(null);
  const others = useRef<SVGGElement>(null);
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (t - last < 50) return;
      last = t;
      const p = mapLive.player;
      me.current?.setAttribute("transform", `translate(${p.x.toFixed(2)} ${p.z.toFixed(2)})`);
      me.current?.setAttribute("visibility", p.valid ? "visible" : "hidden");
      cone.current?.setAttribute("transform", `rotate(${((mapHeading(p.yaw) * 180) / Math.PI).toFixed(1)})`);
      const g = others.current;
      if (!g) return;
      const dots: { x: number; z: number; color: string; name: string; real: boolean }[] = mapLive.bots.map((b) => ({ ...b, real: false }));
      const { members, me: self } = useNet.getState();
      for (const m of members) {
        const r = m.id === self.id ? null : remotePoses.get(m.id);
        if (r && performance.now() - r.at < 5000) dots.push({ x: r.pose[0], z: r.pose[2], color: m.color, name: m.name, real: true });
      }
      while (g.childElementCount < dots.length) g.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "circle"));
      while (g.childElementCount > dots.length) g.lastElementChild!.remove();
      dots.forEach((d, i) => {
        const c = g.children[i]!;
        c.setAttribute("cx", d.x.toFixed(2));
        c.setAttribute("cy", d.z.toFixed(2));
        c.setAttribute("r", d.real ? "0.75" : "0.5");
        c.setAttribute("fill", d.color);
        c.setAttribute("stroke", "#fff");
        c.setAttribute("stroke-width", d.real ? "0.25" : "0.15");
      });
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <g pointerEvents="none">
      <g ref={others} />
      <g ref={me} visibility="hidden">
        <g ref={cone}>
          <path d="M0 0 L7 -4.2 A8.2 8.2 0 0 1 7 4.2 Z" fill="#1a73e8" opacity={0.22} />
        </g>
        <circle r={1.3} fill="none" stroke="#1a73e8" strokeWidth={0.25} opacity={0.7}>
          <animate attributeName="r" values="1.3;4" dur="1.8s" repeatCount="indefinite" />
          <animate attributeName="opacity" values="0.7;0" dur="1.8s" repeatCount="indefinite" />
        </circle>
        <circle r={1.5} fill="#fff" />
        <circle r={1.1} fill="#1a73e8" />
      </g>
    </g>
  );
}

function RouteLayer() {
  const route = useRoute((s) => s.route);
  const dest = useRoute((s) => s.dest);
  if (!dest) return null;
  const d = route ? `M${route.points.map(([x, z]) => `${x.toFixed(2)} ${z.toFixed(2)}`).join("L")}` : "";
  return (
    <g pointerEvents="none">
      {d && (
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d={d} stroke="#fff" strokeWidth={2.1} />
          <path d={d} stroke={PLAN.brand} strokeWidth={1.35} />
          <path d={d} stroke={PLAN.amber} strokeWidth={0.6} strokeDasharray="0.01 1.9">
            <animate attributeName="stroke-dashoffset" values="1.91;0" dur="0.7s" repeatCount="indefinite" />
          </path>
        </g>
      )}
      <g key={`${dest.id}-${dest.x}-${dest.z}`} transform={`translate(${dest.x} ${dest.z})`}>
        <ellipse rx={1.3} ry={0.5} fill="#000" opacity={0.25} />
        <g>
          <animateTransform attributeName="transform" type="translate" values="0 -9;0 0;0 -1.4;0 0" keyTimes="0;0.55;0.78;1" dur="0.5s" fill="freeze" />
          <path d="M0 0C-1 -2.4 -2.7 -3.6 -2.7 -5.6A2.7 2.7 0 0 1 2.7 -5.6C2.7 -3.6 1 -2.4 0 0Z" fill={PLAN.red} stroke="#fff" strokeWidth={0.35} />
          <circle cy={-5.5} r={1.05} fill="#fff" />
        </g>
      </g>
    </g>
  );
}

export function MallMap({ signs, shops }: { signs: Sign[]; shops?: PublicShop[] }) {
  const open = useStoreUi((s) => s.directoryOpen);
  return open ? <MapDialog signs={signs} shops={shops} /> : null;
}

function MapDialog({ signs, shops }: { signs: Sign[]; shops?: PublicShop[] }) {
  const byId = useMemo(() => new Map((shops ?? []).map((s) => [s.id, s])), [shops]);
  const tiles = useMemo(() => planTiles(byId), [byId]);
  const colors = useMemo(() => new Map(tiles.map((t) => [t.unit.id, t.color])), [tiles]);
  const aisles = useMemo(() => shelfLabels(signs), [signs]);
  const places = useMemo(() => allPlaces(byId, aisles), [byId, aisles]);
  const dest = useRoute((s) => s.dest);
  const left = useRoute((s) => s.left);
  const pin = useRoute((s) => s.pin);
  const clear = useRoute((s) => s.clear);
  const touchMode = useStoreUi((s) => s.touchMode);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [listOpen, setListOpen] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const layer = useRef<SVGGElement>(null);
  const root = useRef<HTMLDivElement>(null);

  const drop = useCallback((p: Place | null) => {
    setNote(p && pin(p) ? null : "Nobody can walk there. Try the floor right next to it.");
    return p;
  }, [pin]);

  const onTap = useCallback((x: number, z: number, target: Element | null) => {
    const id = target?.closest("[data-place]")?.getAttribute("data-place") ?? shopAt(x, z)?.id;
    drop(places.find((p) => p.id === id) ?? floorSpot(x, z, mallZoneName(x, z) ?? "Entrance hall"));
  }, [places, drop]);
  const { near, flyTo, fitBox, fitAll, zoomBy } = usePanZoom(svg, layer, onTap);

  const close = useCallback((walk = true) => {
    useStoreUi.getState().openDirectory(false);
    // Not inside yet: back to the welcome screen (it starts the music and picks the avatar).
    if (walk && useStoreUi.getState().avatarChosen) useStoreUi.getState().requestLock();
  }, []);

  useEffect(() => {
    root.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Escape") {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  const q = fold(query.trim());
  const list = useMemo(
    () =>
      places
        .filter((p) => matches(p, filter) && (!q || fold(`${p.name} ${p.note} ${p.shopId ? `${p.shopId.slice(5)} shop ${p.shopId.slice(5).padStart(2, "0")}` : ""}`).includes(q)))
        .sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || Number(!!a.free) - Number(!!b.free)),
    [places, filter, q],
  );
  const openShops = places.filter((p) => p.kind === "shop" && !p.free).length;

  const pick = (p: Place) => {
    drop(p);
    setListOpen(false);
    const way = useRoute.getState().route?.points ?? [[p.x, p.z] as const];
    const xs = way.map((q) => q[0]);
    const zs = way.map((q) => q[1]);
    fitBox(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs));
  };
  const goNow = () => {
    if (!dest) return;
    useStoreUi.getState().goTo(dest.x, dest.z, dest.yaw);
    clear();
    close();
  };
  const seeShop = () => {
    if (!dest?.shopId) return;
    close(false);
    useStoreUi.getState().openShop(dest.shopId);
  };

  const action = "inline-flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition max-sm:px-3 max-sm:text-[13px] short:px-3 short:text-xs lg:flex-none";
  const btn = "grid h-11 w-11 place-items-center rounded-full bg-white text-[#0d0f0e] shadow-[0_4px_16px_rgb(0_0_0/0.18)] ring-1 ring-black/5 transition hover:bg-[#f2f1ea]";
  return (
    <div
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-labelledby="mall-map-title"
      tabIndex={-1}
      className="fixed inset-0 z-40 flex select-none bg-[#0d0f0e]/70 p-0 text-[#0d0f0e] outline-none backdrop-blur-sm sm:p-4 short:p-0"
      onPointerDown={(e) => e.target === e.currentTarget && close()}
    >
      <div className="relative m-auto flex h-full w-full max-w-[1560px] flex-col overflow-hidden bg-[#fcfcf9] shadow-2xl sm:rounded-[1.75rem] md:flex-row short:rounded-none">
        {/* List */}
        <aside className={`${listOpen ? "absolute inset-0 z-20 flex" : "hidden"} w-full flex-col bg-[#fcfcf9] md:static md:flex md:w-[21rem] md:shrink-0 md:border-r md:border-[#e4e3da] short:md:w-[17rem]`}>
          <div className="p-4 pb-3 sm:p-5 sm:pb-3" style={{ paddingTop: "max(1rem, env(safe-area-inset-top, 0px))" }}>
            <div className="flex items-center justify-between gap-3">
              <h2 id="mall-map-title" className="font-display text-2xl leading-none">Mall map</h2>
              <button type="button" aria-label="Back to the map" onClick={() => setListOpen(false)} className="grid h-10 w-10 place-items-center rounded-full bg-[#f2f1ea] md:hidden"><X aria-hidden className="h-5 w-5" /></button>
            </div>
            <p className="mt-2 text-sm text-[#5b615d] short:hidden">40 shops, 2 avenues, 3 courts and the entrance hall. Tap a place to pin it.</p>
            <label className="mt-3 flex items-center gap-2 rounded-full border border-[#d6d5cc] bg-white px-4 py-2.5 focus-within:border-[#0d0f0e]">
              <Search aria-hidden className="h-4 w-4 shrink-0 text-[#5b615d]" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} type="search" placeholder="Find a shop or a place" aria-label="Find a shop or a place" className="w-full select-text bg-transparent text-base outline-none sm:text-sm" />
            </label>
            <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Show">
              {FILTERS.map((f) => (
                <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)} className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${filter === f.id ? "bg-[#0d0f0e] text-white" : "bg-[#f2f1ea] text-[#454b47] hover:bg-[#e4e3da]"}`}>
                  {f.label}
                </button>
              ))}
            </div>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-4" aria-label="Places">
            {list.map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => pick(p)} aria-pressed={dest?.id === p.id} className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition ${dest?.id === p.id ? "bg-[#fdf0bd]" : "hover:bg-[#f2f1ea]"}`}>
                  <PlaceIcon p={p} color={colors.get(p.shopId ?? "")} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{p.name}</span>
                    <span className="block truncate text-xs text-[#5b615d]">{p.note}</span>
                  </span>
                </button>
              </li>
            ))}
            {!list.length && (
              <li className="px-4 py-8 text-center text-sm text-[#5b615d]">
                {filter === "rented" && !openShops && !q ? "No brand has opened its shop yet. Every shop is still for rent." : "Nothing with that name. Try a shop number or an avenue."}
              </li>
            )}
          </ul>
        </aside>

        {/* Map */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="relative min-h-0 flex-1" style={{ background: PLAN.ground }}>
          <svg ref={svg} className="absolute inset-0 h-full w-full cursor-grab touch-none active:cursor-grabbing" role="img" aria-label="Plan of the mall seen from above. Every place is also in the list.">
            <g ref={layer}>
              <PlanArt tiles={tiles} />
              {near && (
                <g fontFamily="var(--font-jakarta), system-ui, sans-serif" fontWeight={700} fontSize={0.62} textAnchor="middle" fill="#454b47" pointerEvents="none">
                  {aisles.map((a, i) => <text key={i} x={a.x} y={a.z + 0.2}>{a.text}</text>)}
                  <text x={-10.9} y={6.9} fill="#24734a">Checkout</text>
                </g>
              )}
              <RouteLayer />
              <LiveLayer />
            </g>
          </svg>

          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3" style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top, 0px))" }}>
            <button type="button" onClick={() => setListOpen(true)} className="pointer-events-auto inline-flex h-11 items-center gap-2 rounded-full bg-white px-4 text-sm font-semibold shadow-[0_4px_16px_rgb(0_0_0/0.18)] md:invisible">
              <List aria-hidden className="h-4 w-4" /> Find a place
            </button>
            <button type="button" onClick={() => close()} aria-label="Close the map" className={`${btn} pointer-events-auto`}><X aria-hidden className="h-5 w-5" /></button>
          </div>

          <div className="absolute bottom-3 right-3 flex flex-col gap-2" style={{ marginRight: "env(safe-area-inset-right, 0px)" }}>
            <button type="button" className={`${btn} short:hidden`} aria-label="Zoom in" onClick={() => zoomBy(1.7)}><Plus aria-hidden className="h-5 w-5" /></button>
            <button type="button" className={`${btn} short:hidden`} aria-label="Zoom out" onClick={() => zoomBy(1 / 1.7)}><Minus aria-hidden className="h-5 w-5" /></button>
            <button type="button" className={btn} aria-label="Show where I am" title="Where I am" onClick={() => flyTo(mapLive.player.x, mapLive.player.z, 12)}><Crosshair aria-hidden className="h-5 w-5" /></button>
            <button type="button" className={btn} aria-label="Show the whole mall" title="Whole mall" onClick={() => fitAll()}><Maximize aria-hidden className="h-5 w-5" /></button>
          </div>
        </div>

        {/* Dock: what is pinned and how to get there. Always the same height, so the map never jumps. */}
        <div className="flex min-h-[8.25rem] shrink-0 items-center border-t border-[#e4e3da] bg-white px-4 py-3 lg:min-h-[5.25rem] short:min-h-[4rem] short:py-2" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom, 0px))" }} aria-live="polite">
          {dest && !note ? (
            <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-3 lg:flex-nowrap short:flex-nowrap short:gap-x-2">
              <div className="flex min-w-0 flex-1 basis-full items-center gap-3 lg:basis-0 short:basis-0">
                <span className="short:hidden"><PlaceIcon p={dest} color={colors.get(dest.shopId ?? "")} /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-lg leading-tight short:text-base">{dest.name}</p>
                  <p className="truncate text-sm text-[#5b615d] short:text-xs"><span className="font-semibold tabular-nums text-[#0d0f0e]">{left} m, {walkText(left)}</span><span className="short:hidden"> · {dest.note}</span></p>
                </div>
              </div>
              <div className="flex flex-1 gap-2 lg:flex-none short:flex-none">
                <button type="button" onClick={() => close()} className={`${action} bg-[#f7c416] text-[#0d0f0e] hover:bg-[#dcaa00]`}><Footprints aria-hidden className="h-4 w-4 max-sm:hidden short:hidden" /> Show me the way</button>
                <button type="button" onClick={goNow} className={`${action} bg-[#0d0f0e] text-white hover:bg-[#12392b]`}><Navigation aria-hidden className="h-4 w-4 max-sm:hidden short:hidden" /> Go there now</button>
                {dest.shopId && (
                  <button type="button" onClick={seeShop} className={`${action} bg-[#f2f1ea] hover:bg-[#e4e3da]`}>{dest.free ? "Rent it" : "Shop info"}</button>
                )}
                <button type="button" onClick={clear} aria-label="Remove the pin" title="Remove the pin" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#f2f1ea] transition hover:bg-[#e4e3da]"><X aria-hidden className="h-4 w-4" /></button>
              </div>
            </div>
          ) : (
            <p className="w-full text-center text-sm font-medium text-[#454b47]">
              {note ?? <><span className="font-display text-base text-[#0d0f0e]">Where do you want to go?</span><br className="lg:hidden short:hidden" /> {touchMode ? "Tap a shop or any spot on the floor to pin it. Pinch to zoom." : "Click a shop or any spot on the floor to pin it. Scroll to zoom, drag to move."}</>}
            </p>
          )}
        </div>
        </div>
      </div>
    </div>
  );
}
