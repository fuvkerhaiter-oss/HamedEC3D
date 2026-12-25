/** Every place someone can look up on the map: shops, avenues and courts, the entrance hall's own spots, the house's shelves. */
import type { PublicShop } from "@/features/rentals/format";
import { shopWhere } from "@/features/rentals/format";
import { CHRISTMAS_ON, XMAS_TREE } from "../env/christmas";
import { CHAMPIONS, CHECKOUT_DESK, CLAW, HALL, LUCKY_WHEEL, MIRROR, STAGE, STORE_CONFIG, SUPPORTERS_STAND, UPDATES_DISPLAY } from "../env/hall";
import { AVENUES, COURTS, FOUNTAIN, GIFTS, PARK } from "../env/mall";
import { SHOP_UNITS, intoStore, wallOf, type ShopUnit } from "../env/shops";
import type { ShelfLabel } from "./map-geometry";

export type PlaceKind = "shop" | "sight" | "service" | "aisle" | "spot";

export interface Place {
  id: string;
  kind: PlaceKind;
  name: string;
  /** Second line: where it is or what it is. */
  note: string;
  /** Where to stand to have arrived, and which way to look. */
  x: number;
  z: number;
  yaw: number;
  shopId?: string;
  /** Shop nobody rents yet. */
  free?: boolean;
}

const lookAt = (x: number, z: number, tx: number, tz: number) => Math.atan2(x - tx, z - tz);

/** In front of a shop's door, looking in. */
export function shopSpot(u: ShopUnit): { x: number; z: number; yaw: number } {
  const into = intoStore(u.side);
  return { x: u.x, z: wallOf(u).inner + into * 4.2, yaw: u.side === "N" ? Math.PI : 0 };
}

export function shopPlace(u: ShopUnit, shop: PublicShop | undefined): Place {
  const num = u.label.replace("SHOP", "Shop");
  const brand = shop?.state === "rented" ? (shop.brand ?? shop.storefront?.brand ?? "").trim() : "";
  const free = shop?.state !== "rented";
  return { id: u.id, kind: "shop", name: brand || num, note: `${brand ? `${num} · ` : ""}${free ? "For rent · " : ""}${shopWhere(u)}`, ...shopSpot(u), shopId: u.id, free };
}

export function allPlaces(shops: ReadonlyMap<string, PublicShop>, shelves: readonly ShelfLabel[]): Place[] {
  const spot = (id: string, kind: PlaceKind, name: string, note: string, x: number, z: number, tx: number, tz: number): Place => ({ id, kind, name, note, x, z, yaw: lookAt(x, z, tx, tz) });
  const { golden, garden } = AVENUES;
  const till = (CHECKOUT_DESK.min[0] + CHECKOUT_DESK.max[0]) / 2;
  const [champions, mirror] = [CHAMPIONS.at(0, 4.4), MIRROR.at(0, 4)];
  const court = (id: string) => COURTS.find((c) => c.id === id)!;
  return [
    spot("entrance", "service", "Main entrance", "Where you came in", STORE_CONFIG.spawn[0], HALL.zc, STAGE.x, HALL.zc),
    spot("checkout", "service", "Checkout", "Beside the doors: pay for your cart", till, CHECKOUT_DESK.max[2] + 1.6, till, CHECKOUT_DESK.min[2]),
    spot("gate", "service", "Mall gate", "To all shops, end of the entrance hall", HALL.x1 - 2.7, HALL.zc, 40, HALL.zc),
    spot("dog", "sight", "Golden balloon dog", "Entrance hall, under the glass dome", STAGE.x - 6.2, STAGE.z + 0.6, STAGE.x, STAGE.z),
    spot("champions", "sight", "Champions' stage", "The best shoppers of the club, left wall of the entrance hall", champions.x, champions.z, CHAMPIONS.x, CHAMPIONS.z),
    spot("mirror", "service", "Fitting room", "The magic mirror on the right wall: change your clothes", mirror.x, mirror.z, MIRROR.x, MIRROR.z),
    spot("golden", "sight", golden.name, "Shops 01 to 20", 56, golden.zc + 3, 80, golden.zc + 3),
    spot("garden", "sight", garden.name, "Shops 21 to 40", 56, garden.zc - 3, 80, garden.zc - 3),
    spot("welcome", "sight", court("welcome").name, "Giant gifts and balloons", GIFTS.x, GIFTS.z - 5.4, GIFTS.x, GIFTS.z),
    spot("fountain", "sight", court("fountain").name, "Fountain and benches", FOUNTAIN.x, FOUNTAIN.z - 6.4, FOUNTAIN.x, FOUNTAIN.z),
    spot("park", "sight", court("park").name, "Lawn, kennels and an agility course", (PARK.x0 + PARK.x1) / 2, PARK.z0 - 1.6, (PARK.x0 + PARK.x1) / 2, PARK.z1),
    spot("wheel", "sight", "Lucky wheel", "Entrance hall, on the right", LUCKY_WHEEL.x - 1.2, LUCKY_WHEEL.z - 4, LUCKY_WHEEL.x, LUCKY_WHEEL.z),
    spot("claw", "sight", "Claw machine", "Entrance hall, on the left", CLAW.x, CLAW.z + 2.6, CLAW.x, CLAW.z),
    spot("supporters", "sight", "Supporters wall", "Entrance hall, on the right", SUPPORTERS_STAND.x - 1.4, SUPPORTERS_STAND.z - 3.2, SUPPORTERS_STAND.x, SUPPORTERS_STAND.z),
    spot("updates", "sight", "What's new board", "Entrance hall, by the mall gate", UPDATES_DISPLAY.x, UPDATES_DISPLAY.z - 4.2, UPDATES_DISPLAY.x, UPDATES_DISPLAY.z),
    ...(CHRISTMAS_ON ? [spot("tree", "sight", "Christmas tree", "Entrance hall, before the mall gate", XMAS_TREE.x, XMAS_TREE.z + XMAS_TREE.radius + 2.6, XMAS_TREE.x, XMAS_TREE.z)] : []),
    ...shelves.map((a, i): Place => ({ id: `aisle-${i}`, kind: "aisle", name: a.text, note: "Our own shelves, entrance hall", x: a.x, z: a.z, yaw: a.yaw })),
    ...SHOP_UNITS.map((u) => shopPlace(u, shops.get(u.id))),
  ];
}

/** Shop whose room (or door) contains a point of the map. */
export function shopAt(x: number, z: number): ShopUnit | null {
  for (const u of SHOP_UNITS) {
    const { inner } = wallOf(u);
    const back = inner - intoStore(u.side) * (u.depth + 0.6);
    if (x > u.roomX0 && x < u.roomX1 && z > Math.min(inner, back) && z < Math.max(inner, back)) return u;
  }
  return null;
}
