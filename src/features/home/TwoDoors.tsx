"use client";

/**
 * The opening question: are you here to shop or to sell? Two real places of the mall share the screen, split by a
 * slanted beam of brass and bulbs, with the question on a brass sign hooked to a rail above them. The golden dog, a shopper with her
 * trolley and a shop owner are cut out of the 3D store: each stands on the floor of their own side, tied to the edge, and
 * moves against the background like real depth. Pointing at a side opens
 * it wider; choosing it walks through to that side's own landing page (/shop or /sell). Plain links underneath, so it
 * works without JavaScript and for search engines. Layout and motion: globals.css, .doors.
 */
import { ArrowRight, ShoppingBasket, Store, type LucideIcon } from "lucide-react";
import Image, { getImageProps, type StaticImageData } from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState, type CSSProperties } from "react";
import dogTall from "@/assets/home/cut/dog-tall.webp";
import dogWide from "@/assets/home/cut/dog-wide.webp";
import seller from "@/assets/home/cut/seller-point.webp";
import shopper from "@/assets/home/cut/shopper-wave.webp";
import sign from "@/assets/home/cut/sign.webp";
import beam from "@/assets/home/doors/beam.webp";
import medallion from "@/assets/home/doors/medallion.webp";
import sellTall from "@/assets/home/doors/sell-tall.webp";
import sellWide from "@/assets/home/doors/sell-wide.webp";
import shopTall from "@/assets/home/doors/shop-tall.webp";
import shopWide from "@/assets/home/doors/shop-wide.webp";
import Link from "@/components/SmartLink";
import { rememberSide, useLastSide, type Side } from "./side";

/** How long the walk through a door takes before the next page opens (globals.css, .doors[data-gone]). */
const WALK_MS = 620;
/** Computers and phones on their side see upright pictures, phones held upright wide ones. */
const BESIDE = "(min-width: 900px), (orientation: landscape)";

export interface Door {
  text: string;
  action: string;
}

export function TwoDoors({ question, shop, sell }: { question: string; shop: Door; sell: Door }) {
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const [gone, setGone] = useState<Side | null>(null);
  const last = useLastSide();

  const choose = (side: Side) => (e: React.MouseEvent) => {
    rememberSide(side);
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // new tab etc.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return; // the link opens at once
    e.preventDefault();
    if (gone) return;
    setGone(side);
    router.prefetch(`/${side}`);
    window.setTimeout(() => router.push(`/${side}`), WALK_MS);
  };

  return (
    <div
      ref={root}
      className="doors"
      data-gone={gone ?? undefined}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse" || !root.current) return;
        // Near things move more than far ones, like looking around in a real room.
        root.current.style.setProperty("--mx", (e.clientX / window.innerWidth - 0.5).toFixed(3));
        root.current.style.setProperty("--my", (e.clientY / window.innerHeight - 0.5).toFixed(3));
      }}
    >
      <h1 className="doors-sign">
        <span className="sr-only">{question}</span>
        <Image src={sign} alt="" priority sizes="(min-width: 900px) 38vw, 92vw" />
      </h1>
      <DoorLink side="shop" title="I want to shop" door={shop} icon={ShoppingBasket} tall={shopTall} wide={shopWide} back={last === "shop"} onClick={choose("shop")} />
      <DoorLink side="sell" title="I want to sell" door={sell} icon={Store} tall={sellTall} wide={sellWide} back={last === "sell"} onClick={choose("sell")} />
      <span aria-hidden className="doors-edge">
        <span className="doors-beam" style={{ backgroundImage: `url(${beam.src})` }} />
        <Image src={medallion} alt="" sizes="(min-width: 900px) 7vw, 60px" className="doors-medallion" />
      </span>

      {/* Cut out of the same scene, standing in front of it. Decoration: the links beside them say everything. */}
      <Person className="doors-shopper" src={shopper} />
      <Person className="doors-seller" src={seller} />
    </div>
  );
}

/** The same picture twice: once as the shadow it throws on the floor. */
function Person({ src, className }: { src: StaticImageData; className: string }) {
  const sizes = "(min-width: 900px) 18vw, 36vw";
  return (
    <span aria-hidden className={`doors-person ${className}`}>
      <Image src={src} alt="" priority sizes={sizes} className="doors-cast" />
      <Image src={src} alt="" priority sizes={sizes} />
    </span>
  );
}

function DoorLink({ side, title, door, icon: Icon, tall, wide, back, onClick }: { side: Side; title: string; door: Door; icon: LucideIcon; tall: StaticImageData; wide: StaticImageData; back: boolean; onClick: (e: React.MouseEvent) => void }) {
  return (
    <Link href={`/${side}`} onClick={onClick} className={`doors-half doors-${side}`}>
      <span className={`doors-scene doors-scene-${side}`} style={{ "--ratio": `${tall.width} / ${tall.height}` } as CSSProperties}><DoorPicture tall={tall} wide={wide} />{side === "shop" && <Dog />}</span>
      <span aria-hidden className="doors-shade" />
      <span className="doors-words">
        {back && <span className="doors-back">You were here last time</span>}
        <span className="doors-title">{title}</span>
        <span className="doors-text">{door.text}</span>
        <span className={`doors-button doors-button-${side}`}>
          <Icon aria-hidden />
          {door.action}
          <ArrowRight aria-hidden className="doors-arrow" />
        </span>
      </span>
    </Link>
  );
}

/** Cut out of the same picture as the hall behind it, and lying in the same box, so it always fits. */
function Dog() {
  return (
    <picture>
      <source media={BESIDE} srcSet={getImageProps({ alt: "", src: dogTall, sizes: "20vw" }).props.srcSet} sizes="20vw" />
      {/* eslint-disable-next-line jsx-a11y/alt-text -- alt comes from getImageProps */}
      <img {...getImageProps({ alt: "", src: dogWide, sizes: "40vw", loading: "eager" }).props} className="doors-dog" />
    </picture>
  );
}

function DoorPicture({ tall, wide }: { tall: StaticImageData; wide: StaticImageData }) {
  const { props: big } = getImageProps({ alt: "", src: tall, sizes: "62vw", quality: 75 });
  const { props: { srcSet, ...rest } } = getImageProps({ alt: "", src: wide, sizes: "100vw", quality: 75, loading: "eager", fetchPriority: "high" });
  return (
    <picture>
      <source media={BESIDE} srcSet={big.srcSet} sizes="62vw" />
      <source srcSet={srcSet} sizes="100vw" />
      {/* eslint-disable-next-line jsx-a11y/alt-text -- alt comes from getImageProps (empty: the words beside it say it) */}
      <img {...rest} className="doors-plate" />
    </picture>
  );
}
