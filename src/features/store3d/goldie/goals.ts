/** "product:cat-fountain" → where to walk in the store, what to look at there and what Goldie tells about it. Pure. */
import { priceIn, type Product } from "@/lib/catalog/types";
import type { PublicShop } from "@/features/rentals/format";
import { fmtPrice } from "@/features/rentals/format";
import { MARKETS, type MarketId } from "@/lib/markets";
import { formatMoney } from "@/lib/money";
import { readGuide } from "@/lib/store-guide";
import { productSlots } from "../env/shop-interior";
import { SHOP_UNITS } from "../env/shops";
import type { StoreLayout, Vec3 } from "../layout";
import type { Place } from "../map/places";

export type GoalAction = { kind: "product"; productId: string } | { kind: "tenantProduct"; shopId: string; productId: string } | { kind: "shop"; shopId: string } | null;

export interface Goal {
  to: string;
  /** Where the shopper stands to have arrived. */
  place: Place;
  /** What Goldie looks at there. */
  look: Vec3;
  title: string;
  price: string | null;
  lines: string[];
  action: GoalAction;
}

export interface World {
  products: readonly Product[];
  layout: Pick<StoreLayout, "priceTags">;
  shops: ReadonlyMap<string, PublicShop>;
  places: readonly Place[];
  market: MarketId;
  /** Where the shopper is: the nearest shelf with the product is chosen. */
  from: readonly [x: number, z: number];
}

const STAND = 1.95; // m in front of a shelf: room for Goldie to sit beside the goods and still be seen
const short = (s: string | null | undefined, max = 150) => {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 20))}…`;
};
/** In front of something that faces (sin r, cos r), looking back at it. */
const before = (p: Vec3, r: number, d = STAND) => ({ x: p[0] + Math.sin(r) * d, z: p[2] + Math.cos(r) * d, yaw: r });

export function aboutProduct(p: Product, market: MarketId): { price: string | null; lines: string[] } {
  const { currency } = MARKETS[market];
  const priced = p.variants.flatMap((v) => {
    const m = priceIn(v, currency);
    return m ? [{ name: v.name, text: formatMoney(m), amount: m.amount, stock: v.stockQuantity }] : [];
  });
  if (!priced.length) return { price: null, lines: [short(p.description)].filter(Boolean) };
  const low = priced.reduce((a, b) => (b.amount < a.amount ? b : a));
  const one = priced.every((v) => v.amount === low.amount);
  const stock = priced.reduce((n, v) => n + Math.max(0, v.stock), 0);
  const lines = [stock <= 0 ? "Sold out right now." : stock <= 5 ? `Only ${stock} left.` : "In stock."];
  if (priced.length > 1) lines.push(`To choose from: ${priced.slice(0, 6).map((v) => `${v.name}${one ? "" : ` ${v.text}`}${v.stock > 0 ? "" : " (sold out)"}`).join(", ")}${priced.length > 6 ? " and more" : ""}.`);
  const text = short(p.description);
  if (text) lines.push(text);
  return { price: `${one ? "" : "from "}${low.text}`, lines };
}

/** A goal, or in words why Goldie can't take anyone there. */
export function goalFor(to: string, w: World): Goal | string {
  const g = readGuide(to);
  if (!g) return "I don't know that place.";
  if (g.kind === "place") {
    const place = w.places.find((p) => p.id === g.id);
    if (!place) return "I don't know that place.";
    return { to, place, look: [place.x - Math.sin(place.yaw) * 4, 1.2, place.z - Math.cos(place.yaw) * 4], title: place.name, price: null, lines: [place.note], action: null };
  }
  if (g.kind === "product") {
    const p = w.products.find((x) => x.slug === g.slug);
    if (!p) return "That product isn't in the store any more.";
    const far = (t: { position: Vec3 }) => Math.hypot(t.position[0] - w.from[0], t.position[2] - w.from[1]) + Math.abs(t.position[1] - 1.35) * 1.5;
    const tag = w.layout.priceTags.filter((t) => t.productId === p.id).reduce<(typeof w.layout.priceTags)[number] | null>((a, b) => (a && far(a) <= far(b) ? a : b), null);
    if (!tag) return `${p.name} isn't on a shelf in here. You find it in the catalog.`;
    const spot = before(tag.position, tag.rotationY);
    return { to, place: { id: "goldie", kind: "spot", name: p.name, note: "On our shelves, entrance hall", ...spot }, look: [tag.position[0], tag.position[1] + 0.2, tag.position[2]], title: p.name, ...aboutProduct(p, w.market), action: { kind: "product", productId: p.id } };
  }
  const place = w.places.find((p) => p.id === g.shopId);
  const unit = SHOP_UNITS.find((u) => u.id === g.shopId);
  const shop = w.shops.get(g.shopId);
  if (!place || !unit) return "I don't know that shop.";
  const store = shop?.storefront ?? null;
  const i = g.productId && store ? store.products.findIndex((p) => p.id === g.productId) : -1;
  const slot = i >= 0 ? productSlots(unit)[i] : undefined;
  if (store && slot) {
    const p = store.products[i]!;
    return { to, place: { id: "goldie", kind: "spot", name: p.title, note: `${store.brand} · ${unit.label.replace("SHOP", "Shop")}`, ...before(slot.position, slot.yaw, 1.8), shopId: unit.id }, look: slot.position, title: p.title, price: fmtPrice(p.price, p.currency), lines: [`Sold by ${store.brand}, who rents this shop.`, short(p.description)].filter(Boolean), action: { kind: "tenantProduct", shopId: unit.id, productId: p.id } };
  }
  const lines = store
    ? [short(store.tagline), store.products.length ? `On the shelves: ${store.products.slice(0, 4).map((p) => `${p.title} ${fmtPrice(p.price, p.currency)}`).join(", ")}${store.products.length > 4 ? " and more" : ""}.` : ""].filter(Boolean)
    : [shop?.state === "available" || !shop ? "Nobody rents this shop yet. It could be yours!" : "This brand is still setting up its shop."];
  return { to, place, look: [place.x - Math.sin(place.yaw) * 4, 1.4, place.z - Math.cos(place.yaw) * 4], title: place.name, price: null, lines, action: { kind: "shop", shopId: g.shopId } };
}
