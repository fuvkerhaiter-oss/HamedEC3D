/** Shop renters import products (signed-in tenant only): saves the ones they ticked. Their browser has read them from their store or file. */
import { checkoutAllowed } from "@/lib/tenants/checkout/setup";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { expirePublicData, SHOPS_TAG } from "@/lib/cache/public-data";
import { getSql } from "@/lib/db/client";
import { logError } from "@/lib/log";
import { rateLimited } from "@/lib/rate-limit";
import { getSellerContext, ownHosts } from "@/lib/tenants/access";
import { importProducts } from "@/lib/tenants/import/service";
import { ImportInput } from "@/lib/tenants/schema";
import { MAX_PRODUCTS } from "@/lib/tenants/service";

const json = (status: number, body: unknown) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  const ctx = await getSellerContext();
  if (ctx.kind !== "ok") return json(401, { error: "Please sign in to your shop account." });
  // JSON only: a form on another website can't send it with the renter's session.
  if (!(req.headers.get("content-type") ?? "").startsWith("application/json")) return json(415, { error: "Invalid request." });
  const body: unknown = await req.json().catch(() => null);
  try {
    if (rateLimited(`seller-import:${ctx.userId}`, 20, 10 * 60_000)) return json(429, { error: "Too many imports. Please wait a few minutes." });
    const input = ImportInput(await ownHosts(), MAX_PRODUCTS).safeParse(body);
    if (!input.success) {
      const issue = input.error.issues[0]!;
      const n = issue.path[0] === "items" && typeof issue.path[1] === "number" ? issue.path[1] : null;
      const title = n === null ? null : (body as { items?: { title?: unknown }[] }).items?.[n]?.title;
      return json(422, { error: typeof title === "string" ? `“${title.slice(0, 80)}”: ${issue.message}` : issue.message });
    }
    const done = await importProducts(getSql(), ctx.tenant.id, input.data, await checkoutAllowed(getSql()));
    expirePublicData(SHOPS_TAG);
    revalidatePath("/store");
    revalidatePath("/seller", "layout");
    return json(200, done);
  } catch (e) {
    logError("[seller import]", e);
    if ((e as { code?: string } | null)?.code === "42703") return json(503, { error: "Import isn't switched on yet: the store's database needs an update. Nothing was changed. Please tell the WEGO SHIIIP team." });
    return json(500, { error: "Something went wrong. Nothing was changed." });
  }
}
