/**
 * Every word and picture in the mall, drawn once onto a few canvases ("atlases"): shop signs and badges per avenue,
 * and the mall's own signs, posters and directory screens. Drawing them together means 36 shop signs cost one draw
 * call per avenue instead of one texture each.
 */
import * as THREE from "three";
import { MALL, MALL_UNITS } from "../env/mall";
import { type ShopUnit } from "../env/shops";
import { TRIAL_DAYS } from "@/lib/rentals/trial";
import { signFont } from "@/lib/rentals/sign-fonts";
import type { PublicShop } from "@/features/rentals/format";
import { canOptimize, resizedImageUrl } from "@/lib/catalog/image";
import { drawCartoonText } from "./cartoon-text";
import type { UvRect } from "./kit";
import { paw } from "./textures";

export type PictureId = "golden" | "garden" | "welcome" | "fountain" | "park" | "store" | "rent" | "loop" | "pets" | "directory" | "vacant" | "screen";

const FALLBACK = '"Arial Black", "Segoe UI", system-ui, sans-serif';
const INK = "#14110d";
const CREAM = "#fff3d6";
const GOLD = "#f7c416";
const GREEN = "#173f31";

/** Font family of a sign typeface once it's loaded (heavy system font if it can't be). */
export async function signFontFamily(id: string | null | undefined): Promise<string> {
  const f = signFont(id);
  const v = getComputedStyle(document.documentElement).getPropertyValue(f.cssVar).trim();
  if (!v) return FALLBACK;
  try {
    await document.fonts.load(`${f.weight} 100px ${v}`);
    return `${v}, ${FALLBACK}`;
  } catch {
    return FALLBACK;
  }
}

export interface Atlas<K extends string> {
  texture: THREE.CanvasTexture;
  uv: ReadonlyMap<K, UvRect>;
}

interface Item<K extends string> {
  id: K;
  w: number;
  h: number;
  draw: (g: CanvasRenderingContext2D, w: number, h: number) => void;
}

/** Rows of pictures, tallest first, on one canvas (`k` shrinks everything for phones). */
export function drawAtlas<K extends string>(items: Item<K>[], width: number, k: number): Atlas<K> {
  const GAP = 6;
  const sorted = [...items].sort((a, b) => b.h - a.h || b.w - a.w);
  const at = new Map<K, [number, number]>();
  let x = 0;
  let y = 0;
  let row = 0;
  for (const it of sorted) {
    if (x + it.w > width) {
      x = 0;
      y += row + GAP;
      row = 0;
    }
    at.set(it.id, [x, y]);
    x += it.w + GAP;
    row = Math.max(row, it.h);
  }
  const height = y + row;
  const c = document.createElement("canvas");
  c.width = Math.round(width * k);
  c.height = Math.round(height * k);
  const g = c.getContext("2d")!;
  g.scale(k, k);
  const uv = new Map<K, UvRect>();
  for (const it of items) {
    const [ix, iy] = at.get(it.id)!;
    g.save();
    g.translate(ix, iy);
    g.beginPath();
    g.rect(0, 0, it.w, it.h);
    g.clip();
    it.draw(g, it.w, it.h);
    g.restore();
    uv.set(it.id, [ix / width, 1 - (iy + it.h) / height, (ix + it.w) / width, 1 - iy / height]);
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return { texture, uv };
}

function fit(g: CanvasRenderingContext2D, text: string, font: (px: number) => string, px: number, maxW: number): number {
  g.font = font(px);
  const w = g.measureText(text).width;
  return w > maxW ? Math.max(12, (px * maxW) / w) : px;
}

// ───────────────────────────── the mall's own signs and posters ─────────────────────────────

function nameBoard(title: string, sub: string, font: string) {
  return (g: CanvasRenderingContext2D, w: number, h: number) => {
    const f = (px: number) => `800 ${px}px ${font}`;
    const px = fit(g, title, f, h * 0.58, w * 0.8);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = f(px);
    g.fillStyle = CREAM;
    g.fillText(title, w / 2, h * 0.42);
    const tw = g.measureText(title).width;
    for (const s of [-1, 1]) paw(g, w / 2 + s * (tw / 2 + h * 0.36), h * 0.42, h * 0.38, GOLD, s * 0.3);
    g.font = `700 ${h * 0.17}px ${font}`;
    g.letterSpacing = `${h * 0.05}px`;
    g.fillStyle = GOLD;
    g.fillText(sub, w / 2, h * 0.84);
    g.letterSpacing = "0px";
  };
}

/** Floor plan of the mall's shops and the entrance hall (used on the "loop" poster and the directory screens). */
function plan(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, vertical = false) {
  // The whole site: x −5..160, z −25..78 (drawn with z running right when `vertical`).
  const [ax, bx, az, bz] = [-6, 161, -26, 79];
  const s = vertical ? Math.min(w / (bz - az), h / (bx - ax)) : Math.min(w / (bx - ax), h / (bz - az));
  const X = (wx: number, wz: number): [number, number] => (vertical ? [x + (wz - az) * s, y + h - (wx - ax) * s] : [x + (wx - ax) * s, y + (wz - az) * s]);
  const rect = (x0: number, x1: number, z0: number, z1: number, c: string, r = 3) => {
    const a = X(x0, z0);
    const b = X(x1, z1);
    g.fillStyle = c;
    g.beginPath();
    g.roundRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), r);
    g.fill();
  };
  rect(-4.5, 34, -9.3, 10.7, "#f6cf6a", 6);
  const [dx, dy] = X(10.55, 0.7);
  paw(g, dx, dy, 13 * s, "#173f31", vertical ? 0 : Math.PI / 2);
  rect(33, MALL.x0 + 1, -4.1, 5.5, "#f0dcae", 0);
  rect(MALL.x0, MALL.x1, -8.3, 9.7, "#f0dcae");
  rect(MALL.x0, MALL.x1, 42.7, 60.7, "#cfe3bd");
  rect(37.5, 51.5, 9, 43.4, "#f3e6cc");
  rect(91.5, 107.5, 9, 43.4, "#d3ecf6");
  rect(147.5, 159.5, 9, 43.4, "#bfe3a8");
  const colors = ["#e4572e", "#2fa79a", "#f0a51e", "#4a7fd8", "#d9508f", "#7d57c9"];
  MALL_UNITS.forEach((u, i) => {
    const back = u.side === "S" ? u.planes!.outer - 16 : u.planes!.outer;
    rect(u.roomX0 + 0.4, u.roomX1 - 0.4, back, back + 16, colors[(i * 2 + (i >> 2)) % colors.length]!, 4);
    const [cx, cy] = X(u.x, back + 8);
    g.fillStyle = "#ffffff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(u.label.slice(5), cx, cy + 1);
  });
}

function poster(bg: [string, string], draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  return (g: CanvasRenderingContext2D, w: number, h: number) => {
    const c = g.createLinearGradient(0, 0, w, h);
    c.addColorStop(0, bg[0]);
    c.addColorStop(1, bg[1]);
    g.fillStyle = c;
    g.fillRect(0, 0, w, h);
    draw(g, w, h);
  };
}

/** The mall's posters and boards on one canvas (`only`: just these). */
export async function mallPictures(lowPower: boolean, only?: readonly PictureId[]): Promise<Atlas<PictureId>> {
  const font = await signFontFamily(null);
  const total = MALL_UNITS.length;
  const text = (g: CanvasRenderingContext2D, t: string, x: number, y: number, px: number, color: string, weight = 800, align: CanvasTextAlign = "left") => {
    g.font = `${weight} ${px}px ${font}`;
    g.textAlign = align;
    g.textBaseline = "middle";
    g.fillStyle = color;
    g.fillText(t, x, y);
  };
  const board = { w: 800, h: 160 };
  const large = { w: 960, h: 600 };
  const items: Item<PictureId>[] = [
    { id: "golden", ...board, draw: nameBoard("GOLDEN AVENUE", "SHOPS 01 – 20", font) },
    { id: "garden", ...board, draw: nameBoard("GARDEN AVENUE", "SHOPS 21 – 40", font) },
    { id: "welcome", ...board, draw: nameBoard("WELCOME COURT", "TO BOTH AVENUES", font) },
    { id: "fountain", ...board, draw: nameBoard("FOUNTAIN COURT", "TO BOTH AVENUES", font) },
    { id: "park", ...board, draw: nameBoard("PET PARK", "TO BOTH AVENUES", font) },
    { id: "store", ...board, draw: nameBoard("ENTRANCE HALL", "WEGO SHIIIP  ·  CHECKOUT", font) },
    {
      id: "rent",
      ...large,
      draw: poster(["#ffcf3f", "#f7a81b"], (g, w, h) => {
        for (let i = 0; i < 5; i++) paw(g, w * (0.58 + i * 0.09), h * (0.9 - i * 0.18), 110, "rgba(255,255,255,0.28)", 0.5);
        text(g, "OPEN YOUR", 56, 118, 108, INK);
        text(g, "SHOP HERE", 56, 226, 108, INK);
        text(g, "Your name on the door.", 60, 330, 44, "#3b2a08", 700);
        text(g, "Your products on the shelves.", 60, 386, 44, "#3b2a08", 700);
        g.fillStyle = INK;
        g.beginPath();
        g.roundRect(56, 452, 560, 96, 48);
        g.fill();
        text(g, `FIRST ${TRIAL_DAYS} DAYS FREE`, 336, 502, 48, GOLD, 800, "center");
      }),
    },
    {
      id: "loop",
      ...large,
      draw: poster(["#1d5140", "#0f2e24"], (g, w) => {
        text(g, `${total} SHOPS. ONE ROOF.`, w / 2, 76, 82, CREAM, 800, "center");
        text(g, "Golden Avenue there, Garden Avenue back. Walk the loop.", w / 2, 146, 33, "#cfe0d2", 600, "center");
        g.fillStyle = "#fbf5e8";
        g.beginPath();
        g.roundRect(196, 186, w - 392, 390, 22);
        g.fill();
        g.font = `800 15px ${font}`;
        plan(g, 216, 198, w - 432, 366);
      }),
    },
    {
      id: "pets",
      ...large,
      draw: poster(["#ff7a4d", "#d83a2a"], (g, w, h) => {
        g.fillStyle = "rgba(255,255,255,0.14)";
        g.beginPath();
        g.arc(w * 0.76, h * 0.52, 250, 0, Math.PI * 2);
        g.fill();
        paw(g, w * 0.76, h * 0.5, 400, CREAM, 0.22);
        text(g, "HAPPY", 60, 150, 124, CREAM);
        text(g, "FAMILY,", 60, 262, 124, CREAM);
        text(g, "HAPPY", 60, 384, 124, "#ffd96b");
        text(g, "ANIMALS", 60, 496, 124, "#ffd96b");
      }),
    },
    {
      id: "directory",
      w: 380,
      h: 760,
      draw: poster(["#fffaf0", "#f4e8d0"], (g, w, h) => {
        g.fillStyle = GREEN;
        g.fillRect(0, 0, w, 150);
        text(g, "FIND A SHOP", w / 2, 62, 50, CREAM, 800, "center");
        text(g, `${total} SHOPS`, w / 2, 112, 26, GOLD, 700, "center");
        g.font = `800 11px ${font}`;
        plan(g, 34, 176, w - 68, 400, true);
        g.fillStyle = GOLD;
        g.beginPath();
        g.roundRect(44, h - 150, w - 88, 90, 45);
        g.fill();
        text(g, "OPEN THE MAP", w / 2, h - 104, 34, INK, 800, "center");
      }),
    },
    {
      id: "vacant",
      w: 880,
      h: 340,
      draw: (g, w, h) => {
        text(g, "YOUR BRAND HERE", w / 2, h * 0.36, fit(g, "YOUR BRAND HERE", (p) => `800 ${p}px ${font}`, 120, w * 0.94), CREAM, 800, "center");
        text(g, "10 × 16 M  ·  READY TO OPEN", w / 2, h * 0.66, 38, "#ffe39a", 700, "center");
        g.fillStyle = GOLD;
        g.beginPath();
        g.roundRect(w / 2 - 210, h * 0.78, 420, 62, 31);
        g.fill();
        text(g, `TRY IT ${TRIAL_DAYS} DAYS FREE`, w / 2, h * 0.78 + 33, 34, INK, 800, "center");
      },
    },
    {
      id: "screen",
      w: 576,
      h: 324,
      draw: poster(["#14202b", "#0a0f14"], (g, w, h) => {
        g.strokeStyle = "rgba(247,196,22,0.5)";
        g.lineWidth = 4;
        g.strokeRect(20, 20, w - 40, h - 40);
        text(g, "YOUR ADS", w / 2, h * 0.38, 78, GOLD, 800, "center");
        text(g, "PLAY HERE", w / 2, h * 0.64, 54, "#f3ede0", 800, "center");
      }),
    },
  ];
  const list = only ? items.filter((i) => only.includes(i.id)) : items;
  return drawAtlas(list, only ? Math.max(...list.map((i) => i.w)) : 2048, lowPower ? 0.5 : 1);
}

// ───────────────────────────── shop signs ─────────────────────────────

const FREE_TITLES = ["FOR RENT", "YOUR SHOP HERE", "YOUR NAME HERE", "OPEN YOUR SHOP"];

export interface SignCopy {
  title: string;
  sub: string;
  /** Big text on the round badge when there's no logo. */
  badge: string;
}

export function signCopy(u: ShopUnit, shop: PublicShop | undefined): SignCopy {
  const num = u.label.slice(5);
  if (shop?.state !== "rented") return { title: FREE_TITLES[Number(num) % FREE_TITLES.length]!, sub: `SHOP ${num}  ·  FOR RENT  ·  ${TRIAL_DAYS} DAYS FREE`, badge: num };
  const brand = shop.brand ?? "RESERVED";
  return { title: brand, sub: shop.storefront ? `SHOP ${num}  ·  OPEN  ·  COME IN!` : `SHOP ${num}  ·  OPENING SOON`, badge: brand.slice(0, 1).toUpperCase() };
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((done) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.src = canOptimize(url) ? resizedImageUrl(url, 256) : url;
  });
}

export type SignCell = `sign:${string}` | `badge:${string}`;

/** Signs + badges of one avenue's shops. */
export async function shopSigns(units: readonly ShopUnit[], shops: ReadonlyMap<string, PublicShop>, colorOf: (u: ShopUnit) => string, lowPower: boolean): Promise<Atlas<SignCell>> {
  const items = await Promise.all(
    units.map(async (u): Promise<Item<SignCell>[]> => {
      const shop = shops.get(u.id);
      const rented = shop?.state === "rented";
      const fontId = rented ? (shop.signFont ?? shop.storefront?.signFont ?? null) : null;
      const f = signFont(fontId);
      const [family, house, logo] = await Promise.all([signFontFamily(fontId), signFontFamily(null), rented && (shop.storefront?.logoUrl ?? shop.logoUrl) ? loadImage((shop.storefront?.logoUrl ?? shop.logoUrl)!) : null]);
      const copy = signCopy(u, shop);
      const title = f.upper ? copy.title.toUpperCase() : copy.title;
      const base = colorOf(u);
      return [
        {
          id: `sign:${u.id}`,
          w: 1016,
          h: 203,
          draw: (g, w, h) => {
            const px = fit(g, title, (p) => `${f.weight} ${p}px ${family}`, 118, w * 0.86);
            drawCartoonText(g, title, w / 2, h * 0.38, px, base, family, f.weight);
            g.font = `800 31px ${house}`;
            const pw = Math.min(w * 0.94, g.measureText(copy.sub).width + 60);
            g.fillStyle = INK;
            g.beginPath();
            g.roundRect(w / 2 - pw / 2, h * 0.76, pw, 46, 23);
            g.fill();
            g.fillStyle = rented ? CREAM : GOLD;
            g.textAlign = "center";
            g.textBaseline = "middle";
            g.fillText(copy.sub, w / 2, h * 0.76 + 24, w * 0.9);
          },
        },
        {
          id: `badge:${u.id}`,
          w: 180,
          h: 180,
          draw: (g, w) => {
            g.beginPath();
            g.arc(w / 2, w / 2, w / 2 - 2, 0, Math.PI * 2);
            g.clip();
            const c = g.createRadialGradient(w * 0.4, w * 0.35, 4, w / 2, w / 2, w / 2);
            c.addColorStop(0, "#ffffff");
            c.addColorStop(1, "#ffedc4");
            g.fillStyle = c;
            g.fillRect(0, 0, w, w);
            if (logo) {
              const k = Math.max((w * 0.98) / logo.width, (w * 0.98) / logo.height);
              g.drawImage(logo, w / 2 - (logo.width * k) / 2, w / 2 - (logo.height * k) / 2, logo.width * k, logo.height * k);
            } else drawCartoonText(g, copy.badge, w / 2, w * 0.52, copy.badge.length > 1 ? 96 : 116, base, house);
          },
        },
      ];
    }),
  );
  return drawAtlas(items.flat(), 2048, lowPower ? 0.5 : 1);
}
