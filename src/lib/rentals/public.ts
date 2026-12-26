import { openCheckouts, outsideLinksClosed } from "../tenants/checkout/setup";
import { connectProvider } from "../payments/connect";
import { shopSize, SHOP_UNITS } from "@/features/store3d/env/shops";
import { shopWhere, type PublicShop, type PublicStorefront } from "@/features/rentals/format";
import { loadAdSlides, loadDoorStyles, loadShopLogos, loadSignFonts, loadStorefronts } from "../tenants/service";
import { cachedPublic, SHOPS_TAG } from "../cache/public-data";
import { getSql, isDbConfigured } from "../db/client";
import { logError } from "../log";
import { allShopStates, type ShopState } from "./availability";
import type { DoorStyle } from "./door-style";
import { getShopStates } from "./service";

export function toPublicShops(
  states: readonly ShopState[],
  storefronts: Record<string, PublicStorefront> = {},
  doors: Record<string, DoorStyle> = {},
  logos: Record<string, string> = {},
  signFonts: Record<string, string> = {},
  adSlides: Record<string, string[]> = {},
): PublicShop[] {
  return SHOP_UNITS.map((u) => {
    const s = states.find((x) => x.shopId === u.id) ?? { shopId: u.id, state: "available" as const };
    return {
      id: u.id,
      label: u.label,
      where: shopWhere(u),
      widthM: shopSize(u).width,
      depthM: shopSize(u).depth,
      state: s.state,
      until: s.state === "available" || (s.state === "rented" && s.renews) ? null : s.until.toISOString(),
      brand: s.state === "rented" ? s.brand : null,
      storefront: s.state === "rented" ? (storefronts[u.id] ?? null) : null,
      door: s.state === "rented" ? (doors[u.id] ?? null) : null,
      logoUrl: s.state === "rented" ? (logos[u.id] ?? null) : null,
      signFont: s.state === "rented" ? (signFonts[u.id] ?? null) : null,
      adSlides: s.state === "rented" ? (adSlides[u.id] ?? []) : [],
    };
  });
}

/** A part that couldn't be read (say, the shop logos): the page is still shown, but this result is not kept. */
class PartlyLoaded extends Error {
  constructor(readonly shops: PublicShop[]) {
    super("some shop details couldn't be read");
  }
}

async function readShops(): Promise<PublicShop[]> {
  const sql = getSql();
  let partly = false;
  const part = <T,>(what: string, read: Promise<Record<string, T>>) =>
    read.catch((e): Record<string, T> => {
      logError(`${what} failed`, e);
      partly = true;
      return {};
    });
  const [states, storefronts, doors, logos, signFonts, adSlides] = await Promise.all([
    getShopStates(sql),
    part("tenant storefronts", loadStorefronts(sql)),
    part("shop door styles", loadDoorStyles(sql)),
    part("shop logos", loadShopLogos(sql)),
    part("shop sign fonts", loadSignFonts(sql)),
    part("shop ad slides", loadAdSlides(sql)),
  ]);
  // Shops whose shoppers can pay right here (lib/tenants/checkout): their products get a "Buy now" button.
  const { provider } = connectProvider();
  const open = provider ? await openCheckouts(sql, Object.values(storefronts).map((s) => s.tenantId), provider.isTest).catch((e) => {
    logError("shop checkouts failed", e);
    partly = true;
    return new Map<string, string>();
  }) : new Map<string, string>();
  const closed = await outsideLinksClosed(sql, provider).catch(() => false);
  for (const s of Object.values(storefronts)) for (const p of s.products) {
    p.checkout = p.price > 0 && open.get(s.tenantId) === p.currency;
    if (closed) p.buyHost = null;
  }
  const shops = toPublicShops(states, storefronts, doors, logos, signFonts, adSlides);
  if (partly) throw new PartlyLoaded(shops);
  return shops;
}

/** Bookings and rentals also end by themselves: a shop whose time is over is free again, even in kept data. */
export function withEndedShopsFree(shops: PublicShop[], now = new Date()): PublicShop[] {
  const free = toPublicShops([]);
  return shops.map((s) => (s.until && new Date(s.until) <= now ? (free.find((f) => f.id === s.id) ?? s) : s));
}

const SHOPS_TTL_S = 900;
const cachedShops = cachedPublic("public-shops-v2", SHOPS_TAG, readShops, {
  ttl: SHOPS_TTL_S,
  fallback: (e) => {
    if (e instanceof PartlyLoaded) return e.shops;
    logError("rental shop states failed", e);
    return toPublicShops(allShopStates([]));
  },
});

/**
 * The mall's shops as visitors see them. Kept for up to 15 minutes and renewed at once by every booking, payment, tenant
 * or admin change (expirePublicData(SHOPS_TAG)); a booking itself always checks the database. Without a database (or
 * on an error) every shop shows as available.
 */
export async function loadPublicShops(): Promise<PublicShop[]> {
  if (!isDbConfigured()) return toPublicShops(allShopStates([]));
  return withEndedShopsFree(await cachedShops());
}
