/** Serves one public media file (see url.ts): the stored original, or a smaller WebP copy made on first request. */
import sharp from "sharp";
import { parseMediaPath, type MediaRef } from "./url";

const YEAR = 31_536_000;
const MONTH = 2_592_000;

/** File names are never reused (a new photo gets a new name), so browsers may keep them for a year. */
const FOUND = { "Cache-Control": `public, max-age=${YEAR}, immutable`, "Vercel-CDN-Cache-Control": `public, max-age=${MONTH}, stale-while-revalidate=${MONTH}` };
/** Wrong addresses are remembered for a few minutes, so repeated bad links don't reach Supabase each time. */
const MISSING = { "Cache-Control": "public, max-age=60", "Vercel-CDN-Cache-Control": "public, max-age=300" };

export type ReadOriginal = (ref: MediaRef) => Promise<{ status: number; body: ArrayBuffer | null }>;

const text = (status: number, message: string, headers: Record<string, string>) => new Response(message, { status, headers: { ...headers, "X-Content-Type-Options": "nosniff" } });

export async function deliverMedia(path: readonly string[], readOriginal: ReadOriginal): Promise<Response> {
  const ref = parseMediaPath(path);
  if (!ref) return text(404, "Not found", MISSING);

  const original = await readOriginal(ref).catch(() => null);
  if (!original || original.status >= 500 || original.status === 429) return text(502, "Temporarily unavailable", { "Cache-Control": "no-store" });
  if (original.status !== 200 || !original.body?.byteLength) return text(404, "Not found", MISSING);

  let body: Uint8Array<ArrayBuffer> = new Uint8Array(original.body);
  let type = ref.type;
  if (ref.width) {
    try {
      const small = await sharp(body, { limitInputPixels: 80_000_000 })
        .rotate()
        .resize({ width: ref.width, withoutEnlargement: true })
        .webp({ quality: ref.width >= 1080 ? 80 : 75, effort: 4 })
        .toBuffer();
      if (small.length < body.byteLength) {
        body = new Uint8Array(small);
        type = "image/webp";
      }
    } catch {
      // Not readable as a picture: send the stored file, as before.
    }
  }
  return new Response(body, { headers: { ...FOUND, "Content-Type": type, "Content-Length": String(body.byteLength), "X-Content-Type-Options": "nosniff" } });
}
