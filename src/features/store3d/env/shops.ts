/**
 * Every rental shop: SHOP 01–20 line Golden Avenue, SHOP 21–40 Garden Avenue (./mall). All have the same size.
 * Pure data + math (no three.js), shared by the renderer (mall/*), collisions, the booking pages and tests.
 */
import { MALL_ROOM, MALL_UNITS, type AvenueId } from "./mall";

export type WallSide = "N" | "S";

/** Door opening in the shop front. */
export const SHOP_DOOR = { width: 3.6, height: 4.0 } as const;
/** Shop room behind the wall: width, depth from the wall's outer face, inside height. */
export const SHOP_ROOM = { ...MALL_ROOM, height: 5.0 } as const;

export interface ShopUnit {
  id: string;
  /** Shown on the fascia ("SHOP 01"). */
  label: string;
  side: WallSide;
  avenue: AvenueId;
  /** Centre of the door opening. */
  x: number;
  /** Room extent along x (neighbours share a partition). */
  roomX0: number;
  roomX1: number;
  /** Room depth behind the wall. */
  depth: number;
  /** z of the avenue's wall: the face towards the avenue and the one towards the room. */
  planes: { inner: number; outer: number };
}

/** All rental shops, in number order (ids are stored in the bookings table: never renumber once bookings exist). */
export const SHOP_UNITS: ShopUnit[] = MALL_UNITS;

/** Size of a shop's room in metres. */
export const shopSize = (u: ShopUnit) => ({ width: Math.round((u.roomX1 - u.roomX0) * 10) / 10, depth: u.depth });

/** Inner/outer wall plane of a unit's wall. */
export const wallOf = (u: ShopUnit): { inner: number; outer: number } => u.planes;

/** Direction from the wall into the avenue (+1 = +z). */
export const intoStore = (side: WallSide) => (side === "N" ? -1 : 1);
