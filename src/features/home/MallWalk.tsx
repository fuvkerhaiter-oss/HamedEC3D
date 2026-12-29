"use client";

/**
 * The landing page's opening: scrolling walks through the real mall (a film of the 3D store, one shot: round the golden
 * dog in the entrance hall, through the gate, down Golden Avenue to the fountain), then the camera lifts through the
 * roof and every shop can be picked from above. The same view from above is a section of the seller page (MallFromAbove).
 *
 * First paint is one still picture. The film downloads after the visitor's first move (tests/e2e/perf.spec.ts), can be
 * watched while it loads and follows the scroll position like a hand-held camera (./film). With "reduce motion", data
 * saver or no JavaScript the two pictures simply stand below each other (globals.css, .walk). Film and pictures share
 * one camera path, so they swap without a jump.
 */
import { Box as Cube, Footprints, KeyRound, Map as MapIcon, ShoppingBasket } from "lucide-react";
import { getImageProps } from "next/image";
import Link from "@/components/SmartLink";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import gateTall from "@/assets/home/mall/gate-tall.webp";
import gateWide from "@/assets/home/mall/gate-wide.webp";
import roofTall from "@/assets/home/mall/roof-tall.webp";
import roofWide from "@/assets/home/mall/roof-wide.webp";
import type { StoreCatalog } from "@/features/store3d/StoreScene";
import { ROOM_CAPACITY } from "@/features/store3d/multiplayer/rooms";
import { PawIcon } from "@/components/PawIcon";
import { glide } from "./film/glide";
import { openFilm, type Film } from "./film/player";
import { ROOF_SHOPS, type RoofPicture } from "./roof-shops";
import { EnterStoreButton, StorePortal } from "./StorePortal";

/** Upright screens get their own shot. */
const TALL = "(max-aspect-ratio: 4/5)";
const FILM: Record<RoofPicture, string> = { wide: "/video/mall-walk-wide.mp4", tall: "/video/mall-walk-tall.mp4" };
const FRAMES = 720;
/** Part of the scroll distance the film takes (the rest holds the view from above). */
const WALK_PART = 0.88;
/** From this part of the film on, the picture eases from filling the screen to where the view from above sits. */
const LIFT_AT = 0.74;

/** Picture size (units) and where the mall is in the last frame (parts of the picture). */
const ART = {
  wide: { w: 1600, h: 900, left: 0.304, right: 0.957, top: 0.101, bottom: 0.974 },
  tall: { w: 720, h: 1280, left: 0.052, right: 0.95, top: 0.13, bottom: 0.663 },
} as const;
/** Height the floating menu covers (two rows on narrow screens). */
const headerOf = (vw: number, vh: number) => (vh < 520 ? 60 : vw < 1024 ? 122 : 84);

interface Box {
  k: number;
  x: number;
  y: number;
}
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

/** Picture filling the stage, like object-fit: cover. */
function coverBox(kind: RoofPicture, vw: number, vh: number): Box {
  const { w, h } = ART[kind];
  const k = Math.max(vw / w, vh / h);
  return { k, x: (vw - w * k) / 2, y: (vh - h * k) / 2 };
}

/** The view from above: as large as possible with the whole mall in sight and room for the words. */
function roofBox(kind: RoofPicture, vw: number, vh: number): Box {
  const a = ART[kind];
  const cover = coverBox(kind, vw, vh);
  const header = headerOf(vw, vh);
  const byWidth = (vw * 0.985) / ((a.right - a.left) * a.w);
  const words = kind === "tall" ? (vw >= 600 ? 330 : Math.max(300, vh * 0.4)) : clamp((1.9 - vw / vh) * 300, 8, 200);
  const byHeight = Math.max((vh - header - words) / ((a.bottom - a.top) * a.h), 0.33);
  const k = Math.min(cover.k, byWidth, byHeight);
  const w = a.w * k;
  let x = kind === "wide" && w < vw ? vw - w : (vw - w) / 2;
  x -= Math.max(0, x + a.right * w - (vw - 6));
  x += Math.max(0, 6 - (x + a.left * w));
  const h = a.h * k;
  const y = kind === "tall" ? header - a.top * h : clamp(header - a.top * h, (vh - h) / 2 - 40, (vh - h) / 2);
  return { k, x, y };
}

export interface RoofShop {
  id: string;
  label: string;
  where: string;
  size: string;
  /** Tenant's brand; null = free. */
  brand: string | null;
  free: boolean;
}

type Scene = "gate" | "hall" | "avenue" | "fountain" | "roof" | "";
/** What is said where, by part of the film (the camera path's own milestones). */
const SCENES: readonly (readonly [Scene, number, number])[] = [["gate", 0, 0.035], ["hall", 0.06, 0.2], ["avenue", 0.25, 0.44], ["fountain", 0.53, 0.66], ["roof", 0.992, 9]];
const sceneAt = (u: number): Scene => SCENES.find(([, from, to]) => u >= from && u < to)?.[0] ?? "";

export function MallWalk({ title, text, shopHref, shops, company, catalog }: {
  title: string;
  text: string;
  shopHref: string;
  shops: RoofShop[];
  /** Shoppers can meet in the store. */
  company: boolean;
  catalog: StoreCatalog;
}) {
  const saver = !!catalog.saver; // still pictures instead of the film
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLElement>(null);
  const still = useRef<HTMLDivElement>(null);
  const roof = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const edges = useRef<HTMLDivElement>(null);
  const film = useRef<Film | null>(null);
  const dot = useRef<SVGCircleElement>(null);
  const [scene, setScene] = useState<Scene>("gate");
  const [kind, setKind] = useState<RoofPicture | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [plain, setPlain] = useState(false);
  const [moved, setMoved] = useState(false);

  // Which shot, and where its last frame sits on this screen.
  useEffect(() => {
    const mq = window.matchMedia(TALL);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const net = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    const measure = () => {
      const el = roof.current;
      if (!el) return;
      const next: RoofPicture = mq.matches ? "tall" : "wide";
      setKind(next);
      setBox(roofBox(next, el.clientWidth, el.clientHeight));
      setPlain(calm.matches || saver || net?.saveData === true || /(^|-)[23]g$/.test(net?.effectiveType ?? ""));
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (roof.current) ro.observe(roof.current);
    calm.addEventListener("change", measure);
    return () => {
      ro.disconnect();
      calm.removeEventListener("change", measure);
    };
  }, [saver]);

  // The visitor's first move starts the downloads.
  useEffect(() => {
    if (moved) return;
    const events = ["scroll", "pointermove", "touchstart", "wheel", "keydown"] as const;
    const go = () => setMoved(true);
    events.forEach((e) => window.addEventListener(e, go, { passive: true, once: true }));
    if (window.scrollY > 0) go();
    return () => events.forEach((e) => window.removeEventListener(e, go));
  }, [moved]);

  useEffect(() => {
    const at = screen.current?.firstElementChild;
    if (!moved || plain || !kind || !at) return;
    // Should it fail, the still pictures carry the scene.
    const f = openFilm(FILM[kind], FRAMES, () => (film.current = null));
    f.el.className = "block h-auto w-full max-w-none";
    f.el.tabIndex = -1;
    at.replaceChildren(f.el);
    film.current = f;
    return () => {
      film.current = null;
      f.close();
    };
  }, [moved, plain, kind]);

  // Film and pictures follow the scroll.
  useEffect(() => {
    const el = track.current;
    const root = stage.current;
    if (!el || !root || !kind || plain) return;
    let raf = 0;
    let last = 0;
    let seen = false;
    const pos = { at: -1, speed: 0 };
    // A finger already scrolls smoothly; a mouse wheel jumps, so it gets a longer lead.
    const pull = window.matchMedia("(pointer: coarse)").matches ? 15 : 10;
    let done = "";
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const vh = root.clientHeight;
      const vw = root.clientWidth;
      const f = film.current;
      const end = (f?.count || FRAMES) - 1;
      const walk = clamp(clamp(-el.getBoundingClientRect().top / Math.max(1, el.offsetHeight - vh), 0, 1) / WALK_PART, 0, 1);
      // Comes to rest on a whole frame, never between two.
      const goal = Math.round(walk * end);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const before = pos.at;
      // First look, or a leap (a link further down, the back button): be there at once.
      if (before < 0 || Math.abs(goal - before) > end * 0.45) Object.assign(pos, { at: goal, speed: 0 });
      else glide(pos, goal, dt, pull, 0.03);
      const width = ART[kind].w * roofBoxAt(pos.at / end, vw, vh).k * window.devicePixelRatio;
      f?.show(pos.at, before < 0 ? 0 : pos.at - before, width);

      // What is on screen decides where it sits: the film may be a moment behind while it loads.
      const shown = f && f.shown >= 0 ? f.shown : -1;
      const now3 = `${pos.at}|${shown}|${vw}|${vh}`;
      if (now3 === done) return;
      done = now3;
      if (screen.current && shown >= 0) {
        const { k, x, y } = roofBoxAt(shown / end, vw, vh);
        screen.current.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${k})`;
        // Once the picture is smaller than the screen, its edges melt into the yellow around it.
        const gap = Math.max(x, vw - x - ART[kind].w * k, y, vh - y - ART[kind].h * k);
        if (edges.current) edges.current.style.opacity = String(clamp(gap / 30, 0, 1));
      }
      const u = pos.at / end;
      if (still.current) {
        // Until the film is here, walk "into" the picture.
        still.current.style.opacity = shown > 0.02 ? "0" : "1";
        still.current.style.transform = shown >= 0 ? "" : `scale(${1 + Math.min(u, 0.3) * 1.6})`;
      }
      dot.current?.setAttribute("transform", routeAt(u));
      setScene(sceneAt(u));
    };
    /** Fills the screen while walking, then settles where the view from above will be. */
    const roofBoxAt = (u: number, vw: number, vh: number): Box => {
      const a = coverBox(kind, vw, vh);
      const v = clamp((u - LIFT_AT) / (1 - LIFT_AT), 0, 1);
      if (!v) return a;
      const b = roofBox(kind, vw, vh);
      const e = v * v * (3 - 2 * v);
      return { k: a.k + (b.k - a.k) * e, x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e };
    };
    const io = new IntersectionObserver(([e]) => {
      const on = !!e?.isIntersecting;
      if (on === seen) return;
      seen = on;
      cancelAnimationFrame(raf);
      if (on) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [kind, plain]);

  return (
    <div ref={track} className="walk relative -mt-[6.875rem] lg:-mt-16" data-plain={plain || undefined} data-scene={scene || "between"}>
      <section ref={stage} data-portal aria-labelledby="hero-title" className="walk-stage relative overflow-hidden bg-amber text-ink">
        <StorePortal catalog={catalog} />
        <div ref={screen} aria-hidden className="pointer-events-none absolute left-0 top-0 origin-top-left will-change-transform" style={{ width: ART[kind ?? "wide"].w }}>
          <div />
          <div ref={edges} className="absolute inset-0 opacity-0 shadow-[inset_0_0_90px_70px_var(--color-amber)]" />
        </div>
        <div ref={still} className="walk-gate absolute inset-0 origin-[50%_52%] bg-[#d9d2c4] will-change-transform">
          <GatePicture />
        </div>

        {/* Words on the marble floor. */}
        <div className="walk-gate walk-words absolute inset-x-0 bottom-0 bg-linear-to-t from-[#f6f0e3] from-20% via-[#f6f0e3]/80 via-65% to-transparent pt-24 lg:pt-28">
          <div className="mx-auto grid max-w-[100rem] gap-x-12 gap-y-4 px-5 pb-6 sm:px-8 sm:pb-9 lg:grid-cols-[1.25fr_1fr] lg:items-end xl:grid-cols-[1.5fr_1fr] short:grid-cols-[1fr_auto] short:items-end lg:px-12 lg:pb-11">
            <h1 id="hero-title" className="max-w-[13ch] text-balance font-display text-[clamp(2.1rem,11vw,2.9rem)] font-extrabold leading-[0.88] tracking-[-0.045em] sm:text-[clamp(3rem,6.9vw,7.25rem)] short:!text-[2.4rem]">{title}</h1>
            <div className="lg:pb-2">
              <p className="max-w-md text-pretty text-sm font-medium leading-snug min-[360px]:text-[15px] sm:text-lg sm:leading-relaxed lg:text-base xl:text-lg short:hidden tiny:hidden">{text}</p>
              <div className="mt-4 flex flex-wrap gap-2 min-[360px]:gap-2.5 sm:mt-6 sm:gap-3 xl:gap-3 short:mt-0">
                <Link href={shopHref} className="btn-dark min-h-13 whitespace-nowrap px-4 text-sm min-[360px]:px-5 min-[360px]:text-[15px] sm:px-6 sm:text-base xl:px-7"><ShoppingBasket aria-hidden className="size-5" />Shop pet products</Link>
                <EnterStoreButton className="btn-yellow min-h-13 whitespace-nowrap px-4 text-sm min-[360px]:px-5 min-[360px]:text-[15px] sm:px-6 sm:text-base xl:px-7"><Cube aria-hidden className="size-5" />Walk in, in 3D</EnterStoreButton>
              </div>
              <p className="walk-hint mt-4 flex items-center gap-2 text-sm font-semibold short:mt-2">
                <span aria-hidden className="walk-paw"><PawIcon /></span>Keep scrolling, you&apos;re walking.
              </p>
            </div>
          </div>
        </div>

        <Plaque on="hall" title="Entrance hall" note="Every visit starts here">
          Four and a half metres of golden balloon dog, and yes, the cat rides along. Our own pet products are in the lit shelves around them.
        </Plaque>
        <Plaque on="avenue" title="Golden Avenue" note="Shops 01 to 20">
          Twenty shops under one glass roof, with real trees to sit under and a balcony full of flowers.
        </Plaque>
        <Plaque on="fountain" title="Fountain Court" note="Halfway to the pet park">
          {company ? `A good place to meet: up to ${ROOM_CAPACITY} shoppers walk around together. ` : "Take a seat, then carry on to the pet park. "}
          <Link href="/store?at=fountain" className="font-bold text-amber underline decoration-2 underline-offset-4">Start from here in 3D</Link>
        </Plaque>

        <div className="walk-route pointer-events-none absolute bottom-5 right-5 hidden w-52 sm:block lg:bottom-9 lg:right-12">
          <svg viewBox="-10 -30 175 113" aria-hidden className="block w-full rounded-lg border-[3px] border-[#d8a850] bg-brand p-1.5 shadow-xl">
            <path d="M-4.500 -9.300H34.200V-4.100H37.500V-24.700H159.500V77.100H37.500V5.500H34.200V10.700H-4.500Z" fill="#f6f0e3" />
            <path d="M39.500 -24.700H159.500V-8.700H39.500ZM39.500 61.100H159.500V77.100H39.500ZM51.500 10.100H91.500V42.300H51.500ZM107.500 10.100H147.500V42.300H107.500Z" fill="#f7c416" />
            <path d="M149 12H158V40H149Z" fill="#6aa84f" />
            <circle cx="99.5" cy="26" r="5" fill="#7cc4dd" />
            <circle cx="10.55" cy="0.7" r="3.6" fill="#d8a850" />
            <path d={ROUTE_PATH} fill="none" stroke="#0d0f0e" strokeWidth="2.6" strokeLinecap="round" strokeDasharray=".1 5.5" />
            <circle ref={dot} r="6" fill="#c2281d" stroke="#fff" strokeWidth="2.4" transform={routeAt(0)} />
          </svg>
          <a href="#in-stock" className="pointer-events-auto mt-2 block text-right text-sm font-bold [text-shadow:0_0_8px_#fff,0_0_2px_#fff] hover:underline">Skip the walk</a>
        </div>

        <RoofView ref={roof} shops={shops} kind={kind} box={box} load={moved || plain} />
      </section>
    </div>
  );
}

function GatePicture() {
  const common = { alt: "The entrance hall of the 3D mall: a huge golden balloon dog with a green balloon cat on its back under a glass dome, a paw print of golden balls floating above, lit pet shelves on both sides", sizes: "100vw", quality: 75 };
  const { props: wide } = getImageProps({ ...common, src: gateWide });
  const { props: { srcSet, ...rest } } = getImageProps({ ...common, src: gateTall, loading: "eager", fetchPriority: "high" });
  return (
    <picture>
      <source media={TALL} srcSet={srcSet} sizes="100vw" />
      <source srcSet={wide.srcSet} sizes="100vw" />
      {/* eslint-disable-next-line jsx-a11y/alt-text -- alt comes from getImageProps */}
      <img {...rest} className="h-full w-full object-cover" />
    </picture>
  );
}

/** Gold-framed sign, like the ones that hang in the avenues. */
function Plaque({ on, title, note, children }: { on: Scene; title: string; note: string; children: ReactNode }) {
  return (
    <div data-on={on} className="walk-plaque absolute bottom-5 left-5 right-5 max-w-md rounded-xl border-[3px] border-[#d8a850] bg-brand p-5 text-white shadow-2xl sm:bottom-9 sm:left-8 sm:right-auto sm:p-7 lg:left-12 short:!bottom-4 short:max-w-sm short:!p-4">
      <p className="flex flex-wrap items-baseline justify-between gap-x-6 font-display text-[1.7rem] uppercase tracking-tight min-[360px]:text-3xl sm:text-4xl short:!text-2xl"><span>{title}</span></p>
      <p className="mt-1 text-sm font-bold text-amber">{note}</p>
      <p className="mt-3 leading-relaxed text-white/90">{children}</p>
    </div>
  );
}

/** The mall without its roof: point at a shop, then rent it or walk there. */
/** The view from above on its own, for brands picking a place (/sell). Loads its picture when it comes near. */
export function MallFromAbove({ shops, freeText }: { shops: RoofShop[]; freeText: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ kind: RoofPicture; box: Box } | null>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const measure = () => {
      const kind: RoofPicture = window.matchMedia(TALL).matches ? "tall" : "wide";
      setAt({ kind, box: roofBox(kind, el.clientWidth, el.clientHeight) });
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && (setNear(true), io.disconnect()), { rootMargin: "600px" });
    io.observe(el);
    return () => {
      ro.disconnect();
      io.disconnect();
    };
  }, []);
  return (
    <div className="relative h-[100svh] min-h-[38rem] overflow-hidden bg-amber text-ink">
      <RoofView ref={frame} shops={shops} freeText={freeText} kind={at?.kind ?? null} box={at?.box ?? null} load={near} />
    </div>
  );
}

/** `freeText` = the words for brands: how many shops are free. Without it: for shoppers looking around. */
function RoofView({ ref, shops, freeText, kind, box, load }: { ref: React.Ref<HTMLDivElement>; shops: RoofShop[]; freeText?: string; kind: RoofPicture | null; box: Box | null; load: boolean }) {
  const [over, setOver] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const shape = kind ?? "wide";
  const { w, h } = ART[shape];
  const byId = useMemo(() => new Map(shops.map((s) => [s.id, s])), [shops]);
  const areas = useMemo(
    () => Object.entries(ROOF_SHOPS[shape]).map(([id, c]) => {
      const p = Array.from({ length: 4 }, (_, i) => [(c[i * 2]! * w) / 1000, (c[i * 2 + 1]! * h) / 1000] as const);
      return { id, points: p.map((q) => q.join(",")).join(" "), x: p.reduce((a, q) => a + q[0], 0) / 4, y: p.reduce((a, q) => a + q[1], 0) / 4 };
    }),
    [shape, w, h],
  );
  const shown = byId.get(picked ?? "") ?? null;
  const marked = areas.find((a) => a.id === (over ?? picked));
  const mark = marked && byId.get(marked.id);
  return (
    <div ref={ref} className="walk-roof absolute inset-0 bg-amber">
      <div className="absolute inset-0" style={box ? { inset: "auto", left: box.x, top: box.y, width: w * box.k, height: h * box.k } : undefined}>
        {load ? <RoofPictureTag /> : <noscript><RoofPictureTag /></noscript>}
        {/* Mouse and touch only; the same shops are one link away as a list (Rent a shop). */}
        <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid slice" aria-hidden className="absolute inset-0 h-full w-full" onPointerLeave={() => setOver(null)}>
          {areas.map((a) => (
            <polygon
              key={a.id}
              points={a.points}
              className="cursor-pointer transition-[fill,stroke] duration-150"
              fill={marked?.id === a.id ? "rgb(247 196 22 / 0.62)" : "transparent"}
              stroke={marked?.id === a.id ? "#0d0f0e" : "transparent"}
              strokeWidth={shape === "wide" ? 3 : 1.8}
              strokeLinejoin="round"
              onPointerEnter={(e) => e.pointerType === "mouse" && setOver(a.id)}
              onClick={() => setPicked(a.id)}
            />
          ))}
          {marked && mark && <Pin x={marked.x} y={marked.y} s={shape === "wide" ? 1 : 0.62} text={mark.label.replace(/\D/g, "")} name={mark.brand ?? (mark.free ? (freeText ? "Free" : "Opening soon") : "Taken")} />}
        </svg>
      </div>

      <div className="pointer-events-none relative mx-auto flex h-full max-w-[100rem] flex-col justify-end px-5 pb-6 sm:px-8 sm:pb-9 lg:px-12 lg:pb-11">
        <h2 className="font-display text-[clamp(2.1rem,11vw,2.9rem)] font-extrabold leading-[0.88] tracking-[-0.045em] sm:text-[clamp(2.8rem,4.8vw,5.5rem)] short:!text-[2rem]">
          {freeText ? <><span className="block">Pick your</span> <span className="block">place in</span> <span className="block">the mall.</span></> : <><span className="block">{shops.length} shops.</span> <span className="block">One roof.</span> <span className="block">We took it off.</span></>}
        </h2>
        <div className="pointer-events-auto mt-4 w-full max-w-sm sm:min-h-[8.75rem] lg:max-w-xs xl:max-w-sm short:mt-2 short:min-h-0 short:max-w-none short:text-sm" aria-live="polite">
          {shown ? (
            <>
              <p className="font-display text-2xl leading-tight">{shown.brand ?? shown.label}</p>
              <p className="mt-0.5 font-medium">{shown.brand ? `${shown.label}, ` : ""}{shown.where}. {freeText ? <>{shown.size}{shown.brand ? "" : shown.free ? ", free to rent" : ", taken right now"}.</> : shown.brand ? "Come in and look around." : "A new shop opens here soon."}</p>
              <div className="mt-3.5 flex flex-wrap gap-2.5">
                {freeText && shown.free && <Link href={`/rent-a-shop?shop=${shown.id}#book`} className="btn-dark min-h-12 px-4 min-[360px]:px-5 lg:px-4 xl:px-5"><KeyRound aria-hidden className="size-5" />Rent this shop</Link>}
                <Link href={`/store?shop=${shown.id}`} className="btn-outline min-h-12 px-4 min-[360px]:px-5 lg:px-4 xl:px-5"><Footprints aria-hidden className="size-5" />Walk there</Link>
              </div>
            </>
          ) : (
            <>
              <p className="text-pretty font-medium leading-relaxed sm:text-lg lg:text-base xl:text-lg short:!text-sm short:!leading-snug">{freeText ? <><b>{freeText}.</b> <span className="short:hidden tiny:hidden">Tap one to see where it is and how big yours would be.</span></> : <>Tap a shop to see who is inside, or take the map with you.</>}</p>
              <div className="mt-3.5 flex flex-wrap gap-2.5">
                <Link href={freeText ? "/rent-a-shop#book" : "/store?map=1"} className="btn-dark min-h-12 px-4 min-[360px]:px-5 lg:px-4 xl:px-5">{freeText ? <><KeyRound aria-hidden className="size-5" />See them as a list</> : <><MapIcon aria-hidden className="size-5" />Open the map</>}</Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function RoofPictureTag() {
  const common = { alt: "The whole mall from above without its roof: two long avenues of shops, a fountain between them, the pet park at one end and the entrance hall with its glass dome at the other", sizes: "100vw", quality: 75 };
  const { props: wide } = getImageProps({ ...common, src: roofWide });
  const { props: { srcSet, ...rest } } = getImageProps({ ...common, src: roofTall, loading: "eager" });
  return (
    <picture>
      <source media={TALL} srcSet={srcSet} sizes="100vw" />
      <source srcSet={wide.srcSet} sizes="100vw" />
      {/* eslint-disable-next-line jsx-a11y/alt-text -- alt comes from getImageProps */}
      <img {...rest} className="absolute inset-0 h-full w-full object-cover" />
    </picture>
  );
}

/** Number badge like the brass ones above the doors, with who is inside. */
function Pin({ x, y, s, text, name }: { x: number; y: number; s: number; text: string; name: string }) {
  const width = Math.max(64, name.length * 11.5 + 30);
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} pointerEvents="none">
      <path d="M0 0L-9 -20H9Z" fill="#0d0f0e" />
      <rect x={-width / 2} y={-50} width={width} height={32} rx={16} fill="#0d0f0e" />
      <text y={-28} textAnchor="middle" fontSize={19} fontWeight={700} fill="#fff" className="font-display">{name}</text>
      <circle cy={-70} r={26} fill="#fbf1dc" stroke="#c58f2f" strokeWidth={6} />
      <text y={-61} textAnchor="middle" fontSize={27} fontWeight={800} fill="#0d0f0e" className="font-display">{text}</text>
    </g>
  );
}

// ───────────────────────────── the little route map (metres, as in the store) ─────────────────────────────

/** Part of the film → place in the mall. */
const ROUTE: readonly (readonly [number, number, number])[] = [[0, -0.9, 0.7], [0.046, 3.9, 1.5], [0.096, 11, 5], [0.121, 15.6, 4.9], [0.17, 24.2, 1.5], [0.199, 30.1, 0.8], [0.325, 55.6, 4.5], [0.491, 88.6, 5.8], [0.515, 92.8, 7.3], [0.535, 95.7, 10.1], [0.555, 97, 13.8], [0.577, 96.7, 18]];
const ROUTE_PATH = `M${ROUTE.map(([, x, z]) => `${x} ${z}`).join("L")}`;
function routeAt(t: number): string {
  let i = 0;
  while (i < ROUTE.length - 2 && t > ROUTE[i + 1]![0]) i++;
  const [a, b] = [ROUTE[i]!, ROUTE[i + 1]!];
  const u = clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
  return `translate(${(a[1] + (b[1] - a[1]) * u).toFixed(1)} ${(a[2] + (b[2] - a[2]) * u).toFixed(1)})`;
}
