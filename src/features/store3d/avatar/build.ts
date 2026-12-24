/** A look (lib/club/wardrobe.ts) made into one skinned shape. Shapes are shared between characters that look the same. */
import type * as THREE from "three";
import { SKINS, type Look } from "@/lib/club/wardrobe";
import { face, hair, Head, mannequinHead } from "./body";
import { accessorise, COVERS } from "./extras";
import { dress, type Fitting } from "./outfits";
import { Sculpt } from "./sculpt";

export interface Shape {
  geometry: THREE.BufferGeometry;
  /** Wings use the two back joints differently (rig.ts). */
  wings: boolean;
}
interface Entry extends Shape {
  users: number;
  used: number;
}
const shapes = new Map<string, Entry>();
/** Shapes nobody wears right now are kept for a while, for trying clothes on and off. */
const SPARE = 14;
let clock = 0;

const keyOf = (l: Look, q: number, dummy: boolean) => [l.avatar, l.outfit, l.hat, l.back, l.skin, l.hair, l.cut, l.color, q, dummy].join("|");

function make(look: Look, q: number, dummy: boolean): Shape {
  const s = new Sculpt(q);
  const h = new Head(look.avatar);
  const f: Fitting = { s, b: look.avatar, h, look, tint: look.color, skin: dummy ? { c: "#e9e2d6", rough: 0.4 } : { c: SKINS[look.skin]!, rough: 0.62 } };
  if (dummy) mannequinHead(s, h, f.skin);
  else {
    face(s, h, look);
    hair(s, h, look, COVERS.has(look.hat));
  }
  dress(f);
  accessorise(f);
  return { geometry: s.geometry(), wings: look.back === "wings" };
}

/** `q` detail (1 = full), `dummy` = a shop-window figure without a face. Give it back with `returnShape` when done. */
export function borrowShape(look: Look, q = 1, dummy = false): Shape {
  const key = keyOf(look, q, dummy);
  let e = shapes.get(key);
  if (!e) shapes.set(key, (e = { ...make(look, q, dummy), users: 0, used: 0 }));
  e.users++;
  e.used = ++clock;
  return e;
}
export function returnShape(look: Look, q = 1, dummy = false): void {
  const e = shapes.get(keyOf(look, q, dummy));
  if (e) e.users = Math.max(0, e.users - 1);
  const spare = [...shapes].filter(([, x]) => !x.users).sort((a, b) => a[1].used - b[1].used);
  for (const [k, x] of spare.slice(0, Math.max(0, spare.length - SPARE))) {
    x.geometry.dispose();
    shapes.delete(k);
  }
}
