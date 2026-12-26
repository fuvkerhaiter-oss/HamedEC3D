import type { StaticImageData } from "next/image";
import alibaba from "@/assets/brands/alibaba.svg";
import aliexpress from "@/assets/brands/aliexpress.svg";
import dhl from "@/assets/brands/dhl.svg";
import discord from "@/assets/brands/discord.svg";
import etsy from "@/assets/brands/etsy.svg";
import googlesheets from "@/assets/brands/googlesheets.svg";
import gumroad from "@/assets/brands/gumroad.svg";
import instagram from "@/assets/brands/instagram.svg";
import kofi from "@/assets/brands/kofi.svg";
import lemonsqueezy from "@/assets/brands/lemonsqueezy.svg";
import paypal from "@/assets/brands/paypal.svg";
import plausible from "@/assets/brands/plausible.svg";
import shopify from "@/assets/brands/shopify.svg";
import slack from "@/assets/brands/slack.svg";
import square from "@/assets/brands/square.svg";
import stripe from "@/assets/brands/stripe.svg";
import supabase from "@/assets/brands/supabase.svg";
import tiktok from "@/assets/brands/tiktok.svg";
import ups from "@/assets/brands/ups.svg";
import vercel from "@/assets/brands/vercel.svg";
import { BRAND_NAMES, splitBrands, type BrandId } from "@/lib/brands";

const FILES: Record<BrandId, StaticImageData> = { alibaba, aliexpress, dhl, discord, etsy, googlesheets, gumroad, instagram, kofi, lemonsqueezy, paypal, plausible, shopify, slack, square, stripe, supabase, tiktok, ups, vercel };
/** Marks that need their own background to be seen; the others stand on white. */
const GROUND: Partial<Record<BrandId, string>> = { aliexpress: "#ff4747", dhl: "#ffcc00", gumroad: "#0b0b0b", lemonsqueezy: "#0b0b0b" };

/**
 * A company's own logo on a small rounded plate, so it is recognisable on light and dark pages alike. Without `size`
 * it follows the text it stands in. It is decoration: always write the company's name beside it.
 */
export function BrandLogo({ id, size, className = "" }: { id: BrandId; size?: number; className?: string }) {
  const side = size ? `${size}px` : "1.35em";
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden ring-1 ring-black/10 ${className}`}
      style={{ width: side, height: side, background: GROUND[id] ?? "#fff", borderRadius: size ? size * 0.25 : "0.32em", ...(size ? {} : { verticalAlign: "middle", position: "relative", top: "-0.07em" }) }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a 1 KB vector file, nothing to optimise */}
      <img src={FILES[id].src} alt="" loading="lazy" decoding="async" className={`object-contain ${id === "aliexpress" || id === "dhl" ? "w-[90%]" : "h-[68%] w-[68%]"}`} />
    </span>
  );
}

/** Logo and name, kept together on one line. */
export function BrandName({ id, children }: { id: BrandId; children?: React.ReactNode }) {
  return (
    <span className="whitespace-nowrap">
      <BrandLogo id={id} /> {children ?? BRAND_NAMES[id]}
    </span>
  );
}

/** A text in which every company we know gets its logo at its first mention. */
export function BrandText({ children }: { children: string }) {
  return <>{splitBrands(children).map((p, i) => (typeof p === "string" ? p : <BrandName key={i} id={p.brand}>{p.name}</BrandName>))}</>;
}
