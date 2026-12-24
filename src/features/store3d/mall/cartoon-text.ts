/** Fat cartoon lettering for shop signs: dark stacked extrusion, thick ink outline, glossy cream→yellow fill and a shine. */
import * as THREE from "three";

const CREAM = "#fff3d1";
const INK = "#14110d";
const AMBER = "#f7c416";

function shade(hex: string, k: number): string {
  const c = new THREE.Color(hex);
  c.multiplyScalar(k);
  return `#${c.getHexString()}`;
}

export function drawCartoonText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fs: number, base: string, font: string, weight = 800) {
  ctx.font = `${weight} ${fs}px ${font}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  const depth = Math.max(4, Math.round(fs * 0.075));
  // extrusion: ink outline + dark body, back to front
  for (let i = depth; i >= 1; i--) {
    ctx.lineWidth = fs * 0.2;
    ctx.strokeStyle = INK;
    ctx.strokeText(text, x + i * 0.6, y + i);
  }
  for (let i = depth; i >= 1; i--) {
    ctx.fillStyle = shade(base, 0.45);
    ctx.fillText(text, x + i * 0.6, y + i);
  }
  // face
  ctx.lineWidth = fs * 0.12;
  ctx.strokeStyle = INK;
  ctx.strokeText(text, x, y);
  const g = ctx.createLinearGradient(0, y - fs * 0.5, 0, y + fs * 0.5);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.55, CREAM);
  g.addColorStop(1, AMBER);
  ctx.fillStyle = g;
  ctx.fillText(text, x, y);
  // glossy shine across the upper half
  ctx.save();
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.rect(0, y - fs * 0.5, ctx.canvas.width, fs * 0.28);
  ctx.clip();
  ctx.fillText(text, x, y);
  ctx.restore();
}
