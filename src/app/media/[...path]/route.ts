import { deliverMedia, type ReadOriginal } from "@/lib/media/deliver";
import { clientIp, rateLimited } from "@/lib/rate-limit";

/** Public product media on our own address (lib/media/url.ts explains why). Copies are kept by the CDN and browsers. */
const readOriginal: ReadOriginal = async ({ bucket, key, type }) => {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  if (!base) return { status: 404, body: null };
  const res = await fetch(`${base}/storage/v1/object/public/${bucket}/${key}`, {
    signal: AbortSignal.timeout(15_000),
    // Pictures: the server keeps the original too, so a second width doesn't download it again.
    // 3D models are over the server cache's 2 MB limit; the CDN copy is enough.
    ...(type.startsWith("image/") ? { next: { revalidate: 2_592_000 } } : { cache: "no-store" as const }),
  });
  // Supabase answers 400 for a file that doesn't exist.
  return { status: res.status, body: res.ok ? await res.arrayBuffer() : null };
};

export async function GET(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const url = new URL(req.url);
  // `?x=1`, `?x=2` … would each be stored (and made) as a separate copy.
  if (url.search) return new Response(null, { status: 308, headers: { Location: url.pathname, "Cache-Control": "public, max-age=86400" } });
  if (rateLimited(`media:${clientIp(req)}`, 900, 60_000)) return new Response("Too many requests", { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "60" } });
  return deliverMedia((await params).path, readOriginal);
}
