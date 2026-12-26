"use client";

/** The pin on the map and the way to it (map, mini-map, floor arrows and HUD read it; RouteGuide keeps it up to date). */
import { create } from "zustand";
import { SITE } from "@/features/mall-plan/plan-data";
import type { Rect } from "../collision";
import { mapLive } from "./map-live";
import { buildNav, findRoute, inSight, snapToFloor, type NavGrid, type Point, type Route } from "./nav";
import type { Place } from "./places";

let obstacles: readonly Rect[] = [];
let grid: NavGrid | null = null;
/** What stands in the way at the moment (set by the store; the grid is built when a way is first needed). */
export function setNavObstacles(rects: readonly Rect[]) {
  if (rects === obstacles) return;
  obstacles = rects;
  grid = null;
}
const nav = () => (grid ??= buildNav(obstacles, SITE));

const here = (): Point => [mapLive.player.x, mapLive.player.z];
/** Brisk walk, a little below the store's running speed. */
export const walkSeconds = (metres: number) => Math.max(5, Math.round(metres / 3 / 5) * 5);

/** The corners of the way from a to b, without a itself (Goldie's own steps). */
export function stepsBetween(a: Point, b: Point): Point[] {
  if (inSight(nav(), a, b)) return [b];
  return findRoute(nav(), a, b)?.points.slice(1) as Point[] | undefined ?? [b];
}
/** The free spot nearest to a point, reachable from where the shopper is. */
export const freeSpot = (x: number, z: number): Point | null => snapToFloor(nav(), here(), x, z);

interface RouteState {
  dest: Place | null;
  route: Route | null;
  /** Whole metres to go. */
  left: number;
  /** Told instead of the usual message when the shopper gets there. */
  onArrive: (() => void) | null;
  /** Pins a place and works out the way; false when it can't be reached. */
  pin: (p: Place, onArrive?: () => void) => boolean;
  /** Works the way out again from where the shopper is now. */
  again: () => void;
  setLeft: (m: number) => void;
  clear: () => void;
}

export const useRoute = create<RouteState>()((set, get) => ({
  dest: null,
  route: null,
  left: 0,
  onArrive: null,
  pin: (dest, onArrive) => {
    const route = findRoute(nav(), here(), [dest.x, dest.z]);
    if (!route) return false;
    set({ dest, route, left: Math.round(route.length), onArrive: onArrive ?? null });
    return true;
  },
  again: () => {
    const { dest } = get();
    if (!dest) return;
    const route = findRoute(nav(), here(), [dest.x, dest.z]);
    if (route) set({ route, left: Math.round(route.length) });
  },
  setLeft: (left) => {
    if (left !== get().left) set({ left });
  },
  clear: () => set({ dest: null, route: null, left: 0, onArrive: null }),
}));

/** A free spot on the floor someone tapped: snapped to where one can actually stand. */
export function floorSpot(x: number, z: number, zone: string): Place | null {
  const p = snapToFloor(nav(), here(), x, z);
  if (!p) return null;
  return { id: "spot", kind: "spot", name: "Your pin", note: zone, x: p[0], z: p[1], yaw: 0 };
}
