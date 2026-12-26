import { readGuide } from "@/lib/store-guide";
import type { Vec3 } from "../env/types";
import { allPlaces } from "./places";

/**
 * Links into the store: /store?shop=shop-12 starts in front of that shop's door, /store?at=fountain at a place of the
 * map (ids in places.ts). null = the main entrance.
 */
export function startFromLink(search: string): { spawn: Vec3; yaw: number } | null {
  const q = new URLSearchParams(search);
  const id = q.get("shop") ?? q.get("at");
  const place = id && allPlaces(new Map(), []).find((p) => p.id === id);
  return place ? { spawn: [place.x, 1, place.z], yaw: place.yaw } : null;
}

/** /store?wardrobe=1 opens the fitting room, /store?wardrobe=champions the champions' stage in it. */
export const wantsWardrobe = (search: string): "outfit" | "champions" | null => {
  const v = new URLSearchParams(search).get("wardrobe");
  return v === null ? null : v === "champions" ? "champions" : "outfit";
};

/** /store?goldie=product:cat-fountain: Goldie waits at the doors and walks ahead to it (lib/store-guide). */
export const wantsGoldie = (search: string): string | null => {
  const to = new URLSearchParams(search).get("goldie");
  return readGuide(to) ? to : null;
};

/** /store?map=1 opens with the mall map. */
export const wantsMap = (search: string): boolean => new URLSearchParams(search).get("map") === "1";
