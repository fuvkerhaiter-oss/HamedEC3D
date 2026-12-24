/** Small canvas-drawn textures of the mall (soft light, edges, water) and the loader of its own surface pictures. */
import * as THREE from "three";

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (g) draw(g);
  return c;
}

function texture(c: HTMLCanvasElement, repeat = true, anisotropy = 8): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = anisotropy;
  return t;
}

/** Small deterministic random generator (same mall on every visit). */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function paw(g: CanvasRenderingContext2D, x: number, y: number, s: number, color: string, turn = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.fillStyle = color;
  g.beginPath();
  g.ellipse(0, s * 0.18, s * 0.36, s * 0.29, 0, 0, Math.PI * 2);
  g.fill();
  for (const [dx, dy, rx, ry, a] of [[-0.4, -0.12, 0.13, 0.18, -0.35], [-0.15, -0.36, 0.14, 0.2, -0.1], [0.15, -0.36, 0.14, 0.2, 0.1], [0.4, -0.12, 0.13, 0.18, 0.35]] as const) {
    g.beginPath();
    g.ellipse(dx * s, dy * s, rx * s, ry * s, a, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

const loader = new THREE.TextureLoader();
/** Average colour of each picture, shown until it has arrived (an empty texture draws black; leaves stay invisible). */
const WAITING: Record<string, string> = { "floor-golden": "#e9e1d3", "floor-garden": "#e6e0d5", "floor-court": "#e6ddcd", lawn: "#4c8437", parquet: "#c8ab84", sky: "#8dbce8" };
/** One of the mall's own pictures (scripts/assets/mall-textures.mjs), repeating unless it's a cut-out sheet. */
export function imageTexture(name: string, anisotropy: number, repeat = true): THREE.Texture {
  // The picture has another size than the placeholder: start again on the graphics card.
  const t = loader.load(`/images/mall/${name}.webp`, (loaded) => loaded.dispose());
  const color = WAITING[name.replace(/-sm$/, "")];
  t.image = canvas(1, 1, (g) => {
    if (!color) return;
    g.fillStyle = color;
    g.fillRect(0, 0, 1, 1);
  }) as unknown as HTMLImageElement;
  t.needsUpdate = true;
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = anisotropy;
  return t;
}

/** Dark line fading out over the height of the picture: the soft edge where two surfaces meet. */
export function edgeTexture(): THREE.CanvasTexture {
  return texture(
    canvas(4, 128, (g) => {
      const c = g.createLinearGradient(0, 128, 0, 0);
      for (let i = 0; i <= 8; i++) c.addColorStop(i / 8, `rgba(255,255,255,${Math.pow(1 - i / 8, 2.2).toFixed(3)})`);
      g.fillStyle = c;
      g.fillRect(0, 0, 4, 128);
    }),
    false,
    1,
  );
}

/** Soft round spot (white, alpha fading out): floor glow, contact shadows, sun patches. */
export function softTexture(): THREE.CanvasTexture {
  return texture(
    canvas(128, 128, (g) => {
      const c = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      c.addColorStop(0, "rgba(255,255,255,1)");
      c.addColorStop(0.45, "rgba(255,255,255,0.55)");
      c.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = c;
      g.fillRect(0, 0, 128, 128);
    }),
    false,
    1,
  );
}

/** Falling water: bright streaks on transparent, seamless along v. */
export function waterTexture(): THREE.CanvasTexture {
  const r = rng(17);
  return texture(
    canvas(64, 256, (g) => {
      g.fillStyle = "rgba(190,230,250,0.34)";
      g.fillRect(0, 0, 64, 256);
      for (let i = 0; i < 60; i++) {
        const x = r() * 64;
        const y = r() * 256;
        const h = 20 + r() * 70;
        g.fillStyle = `rgba(255,255,255,${0.25 + r() * 0.5})`;
        for (const o of [-256, 0]) g.fillRect(x, y + o, 1 + r() * 3, h);
      }
    }),
    true,
    1,
  );
}
