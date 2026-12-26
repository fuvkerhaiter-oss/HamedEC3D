/** Copies the waiting photo of ONE imported product into our storage (the products page asks for them one after another). */
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { expirePublicData, SHOPS_TAG } from "@/lib/cache/public-data";
import { getSql } from "@/lib/db/client";
import { logError } from "@/lib/log";
import { getMediaStorage, mediaStatus } from "@/lib/media/storage";
import { rateLimited } from "@/lib/rate-limit";
import { getSellerContext } from "@/lib/tenants/access";
import { download } from "@/lib/tenants/import/remote";
import { copyPhoto } from "@/lib/tenants/import/service";
import { TenantError } from "@/lib/tenants/service";
import { storageFull } from "@/lib/usage/watch";

export const maxDuration = 40;

const json = (status: number, body: unknown) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  const ctx = await getSellerContext();
  if (ctx.kind !== "ok") return json(401, { error: "Please sign in to your shop account." });
  if (!(req.headers.get("content-type") ?? "").startsWith("application/json")) return json(415, { error: "Invalid request." });
  const body = z.object({ productId: z.string().max(40) }).safeParse(await req.json().catch(() => null));
  if (!body.success) return json(400, { error: "Invalid request." });
  if (rateLimited(`seller-import-photo:${ctx.userId}`, 150, 10 * 60_000)) return json(429, { error: "Too many photos at once. Please wait a few minutes." });
  const storage = getMediaStorage();
  if (!storage) return json(503, { error: mediaStatus().detail });
  const sql = getSql();
  const full = await storageFull(sql);
  if (full) return json(507, { error: full });
  try {
    const r = await copyPhoto(sql, storage, ctx.tenant.id, body.data.productId, download);
    if (!r.ok) return json(422, { error: r.error, retry: r.retry });
    expirePublicData(SHOPS_TAG);
    revalidatePath("/store");
    return json(200, { url: r.url });
  } catch (e) {
    if (e instanceof TenantError) return json(404, { error: e.message });
    logError("[seller import photo]", e);
    return json(500, { error: "The photo couldn't be copied.", retry: true });
  }
}
