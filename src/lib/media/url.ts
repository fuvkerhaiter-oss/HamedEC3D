/**
 * Addresses of public product media (photos, shop logos, TV slides, 3D models).
 *
 * Browsers never download these from Supabase: they ask our own site (`/media/…`, app/media/[...path]/route.ts), where
 * the CDN keeps each file for a month and the browser for a year. Supabase is read once per file instead of once per
 * visitor, so its download allowance (5 GB a month on the free plan) no longer depends on how many people visit.
 */
const IMAGE_TYPES: Record<string, string> = { webp: "image/webp", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", avif: "image/avif" };
const MODEL_TYPES: Record<string, string> = { glb: "model/gltf-binary" };

/** Only these PUBLIC buckets are ever served; anything else (private files) is not reachable through /media. */
const BUCKETS: Record<string, Record<string, string>> = { products: IMAGE_TYPES, "product-images": IMAGE_TYPES, "product-models": MODEL_TYPES };

/** Picture widths we make. Few on purpose: every extra width is one more copy to make and keep. */
export const MEDIA_WIDTHS = [96, 256, 640, 1080, 1600] as const;

const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;

export interface MediaRef {
  bucket: string;
  key: string;
  /** Requested picture width; null = the stored file as it is. */
  width: number | null;
  type: string;
}

function typeOf(bucket: string, segments: readonly string[]): string | null {
  const types = Object.hasOwn(BUCKETS, bucket) ? BUCKETS[bucket]! : null;
  if (!types || segments.length < 1 || segments.length > 5 || !segments.every((s) => SEGMENT.test(s))) return null;
  const ext = segments.at(-1)!.split(".").pop()!.toLowerCase();
  return Object.hasOwn(types, ext) ? types[ext]! : null;
}

/** `/media/<bucket>/<key>`, or null when the file can't go through /media (unknown bucket, unusual name). */
export function mediaPath(bucket: string, key: string): string | null {
  const segments = key.split("/");
  return typeOf(bucket, segments) ? `/media/${bucket}/${segments.join("/")}` : null;
}

/** Reads the address back: `[w640, products, a, b.webp]` → what to serve; null = not something we serve. */
export function parseMediaPath(path: readonly string[]): MediaRef | null {
  const sized = /^w(\d{1,4})$/.exec(path[0] ?? "");
  const [bucket = "", ...segments] = sized ? path.slice(1) : path;
  const type = typeOf(bucket, segments);
  if (!type) return null;
  const width = sized ? Number(sized[1]) : null;
  if (width !== null && (!type.startsWith("image/") || !(MEDIA_WIDTHS as readonly number[]).includes(width))) return null;
  return { bucket, key: segments.join("/"), width, type };
}
