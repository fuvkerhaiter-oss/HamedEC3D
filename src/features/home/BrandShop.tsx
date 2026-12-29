"use client";

/**
 * "See your name on the door": the visitor types a brand, picks a look, and a real shop of the mall changes with it.
 * The live 3D shop (ShopStage) loads when the section comes near; until then, and where 3D can't run, there is a
 * picture of the same shop. The name is kept for this tab only and fills in the booking form.
 */
import { DoorOpen, Eye, LogOut, Rotate3d } from "lucide-react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import shopStill from "@/assets/home/mall/shop-stage.webp";
import { BRAND_DRAFT_KEY } from "@/features/rentals/format";
import { canRunStore } from "@/features/store3d/StoreClient";
import { useStoreUi } from "@/features/store3d/ui-store";

const ShopStage = dynamic(() => import("./ShopStage"), { ssr: false });

/** Sign colour + light pairs. Tenants set both freely later (Seller → Shop). */
const LOOKS = [
  { name: "Red and gold", board: "#c2281d", light: "#f7c416" },
  { name: "Green and mint", board: "#0f6b4c", light: "#2dff8c" },
  { name: "Blue and cyan", board: "#1f55c4", light: "#21d4fd" },
  { name: "Pink and violet", board: "#d42a72", light: "#b04dff" },
  { name: "Black and gold", board: "#191c1b", light: "#f7c416" },
] as const;

class StageBoundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    this.props.onError();
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** `hero` = first thing on the page: its picture loads at once, the live 3D shop after the visitor's first move (or a moment later). */
export function BrandShop({ cta, intro, hero = false, children }: { cta: string; intro: ReactNode; hero?: boolean; children: ReactNode }) {
  const router = useRouter();
  const frame = useRef<HTMLElement>(null);
  const [brand, setBrand] = useState("");
  const [sign, setSign] = useState("Your brand");
  const [look, setLook] = useState<(typeof LOOKS)[number]>(LOOKS[0]);
  const [near, setNear] = useState(false);
  const [active, setActive] = useState(false);
  const [ready, setReady] = useState(false);
  const [inside, setInside] = useState(false);
  const inStore = useStoreUi((s) => s.ready); // the full store is open on top: one 3D scene at a time is enough
  const name = brand.trim() || "Your brand";

  // The 3D sign is redrawn once typing pauses, not on every key.
  useEffect(() => {
    const t = window.setTimeout(() => setSign(name), 160);
    return () => window.clearTimeout(t);
  }, [name]);

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
    const signs = ["pointermove", "touchstart", "scroll", "wheel", "keydown"] as const;
    const go = () => {
      waiting();
      if (!saveData && canRunStore()) setNear(true);
    };
    let timer = 0;
    const waiting = () => {
      window.clearTimeout(timer);
      signs.forEach((s) => window.removeEventListener(s, go));
    };
    const load = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      load.disconnect();
      if (!hero) return go();
      signs.forEach((s) => window.addEventListener(s, go, { passive: true }));
      // A computer shows it by itself after a while; a phone saves its data until somebody is really here.
      if (window.matchMedia("(pointer: fine)").matches) timer = window.setTimeout(go, 12_000);
    }, { rootMargin: "500px" });
    const show = new IntersectionObserver(([e]) => setActive(!!e?.isIntersecting), { rootMargin: "60px" });
    load.observe(el);
    show.observe(el);
    return () => {
      waiting();
      load.disconnect();
      show.disconnect();
    };
  }, [hero]);

  return (
    <div className="grid gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:grid-rows-[auto_1fr]">
      <div className="lg:pt-6">{intro}</div>

      <figure ref={frame} className="relative -mx-5 h-[27rem] sm:mx-0 sm:h-[36rem] short:h-[20rem] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:-mr-[max(0rem,calc((100vw-88rem)/2))] lg:h-[46rem]">
        <div aria-hidden className="absolute inset-x-[8%] bottom-[6%] top-[22%] rounded-[50%] opacity-40 blur-[90px] transition-colors duration-700" style={{ backgroundColor: look.light }} />
        {near && (
          <StageBoundary onError={() => setReady(false)}>
            <ShopStage brand={sign} look={look} inside={inside} active={active && !inStore} onReady={() => setReady(true)} />
          </StageBoundary>
        )}
        <div aria-hidden className={`pointer-events-none absolute inset-0 grid place-items-center transition-opacity duration-500 ${ready ? "opacity-0" : "opacity-100"}`}>
          <div className="relative aspect-square h-full max-w-full">
            <Image src={shopStill} alt="" fill priority={hero} sizes="(min-width: 1024px) 740px, 100vw" className="shop-still object-contain" />
          </div>
          {brand.trim() && <span className="absolute bottom-5 rounded-full bg-white px-5 py-2.5 font-display text-xl font-extrabold text-ink">{`Your sign: ${name}`}</span>}
        </div>
        {ready && (
          <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-3 sm:bottom-5">
            <button type="button" onClick={() => setInside((v) => !v)} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-6 font-semibold text-ink transition hover:bg-amber">
              {inside ? <><LogOut aria-hidden className="size-5" />Step back outside</> : <><Eye aria-hidden className="size-5" />Look inside</>}
            </button>
            {!inside && <span aria-hidden className="inline-flex items-center gap-2 rounded-full bg-ink/80 px-4 py-2.5 text-sm font-semibold text-white"><Rotate3d className="size-4" />Drag to turn it</span>}
          </div>
        )}
        <figcaption className="sr-only" aria-live="polite">{`Preview of a shop front with the sign “${sign}”`}</figcaption>
      </figure>

      <form
        className="self-start"
        onSubmit={(e) => {
          e.preventDefault();
          try {
            if (brand.trim()) sessionStorage.setItem(BRAND_DRAFT_KEY, brand.trim());
          } catch { /* storage blocked: the booking form just starts empty */ }
          router.push("/rent-a-shop#book");
        }}
      >
        <label htmlFor="sign-brand" className="block text-lg font-bold">Type your brand name</label>
        <input
          id="sign-brand"
          value={brand}
          onChange={(e) => {
            setBrand(e.target.value);
            setInside(false);
          }}
          maxLength={22}
          autoComplete="off"
          placeholder="Your brand"
          className="mt-2 h-16 w-full border-b-4 border-amber bg-white/10 px-4 font-display text-3xl font-extrabold text-white outline-none transition placeholder:text-white/60 focus:bg-white focus:text-ink focus:placeholder:text-ink-soft"
        />
        <div className="mt-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-5">
          <fieldset>
            <legend className="text-sm font-semibold text-white/85">Paint and lights</legend>
            <div className="mt-2.5 flex gap-2.5">
              {LOOKS.map((l) => (
                <label key={l.name} className="cursor-pointer" title={l.name}>
                  <input type="radio" name="look" checked={look === l} onChange={() => setLook(l)} className="peer sr-only" />
                  <span
                    className="block h-11 w-11 rounded-md ring-1 ring-white/50 ring-offset-[3px] ring-offset-brand-deep transition peer-checked:ring-[3px] peer-checked:ring-amber peer-focus-visible:ring-4 peer-focus-visible:ring-white"
                    style={{ background: `linear-gradient(0deg, ${l.board} 66%, ${l.light} 66%)` }}
                  />
                  <span className="sr-only">{l.name}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <button className="btn-yellow min-h-14 px-7 text-lg"><DoorOpen aria-hidden className="size-5" />{cta}</button>
        </div>
        {children}
      </form>
    </div>
  );
}
