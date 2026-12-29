"use client";

import { useSyncExternalStore } from "react";

/** The two sides of the website: people who shop, and brands who sell in a rented shop. */
export type Side = "shop" | "sell";

const KEY = "wego:side";

/** Remembered on this device only, to greet people at the door they took last time. Never sent anywhere. */
export function rememberSide(side: Side): void {
  try {
    localStorage.setItem(KEY, side);
  } catch { /* storage blocked: the question is simply asked again */ }
}

const read = (): Side | null => {
  try {
    const v = localStorage.getItem(KEY);
    return v === "shop" || v === "sell" ? v : null;
  } catch {
    return null;
  }
};
const never = () => () => {};
export const useLastSide = (): Side | null => useSyncExternalStore(never, read, () => null);

/** Pages for brands; everything else belongs to shoppers. */
export const sideOf = (path: string): Side => (/^\/(sell|rent-a-shop)(\/|$)/.test(path) ? "sell" : "shop");
