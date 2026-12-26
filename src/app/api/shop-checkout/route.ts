/** A shopper buys at a renter's shop: ids and quantities in, the renter's Stripe payment page out. Prices come from the database. */
import { NextResponse } from "next/server";
import { z } from "zod";
import { siteUrl } from "@/lib/checkout/order-link";
import { getSql, isDbConfigured } from "@/lib/db/client";
import { logError } from "@/lib/log";
import { connectProvider } from "@/lib/payments/connect";
import { clientIp, rateLimitedShared } from "@/lib/rate-limit";
import { startShopOrder } from "@/lib/tenants/checkout/orders";
import { MAX_LINES } from "@/lib/tenants/checkout/rules";
import { TenantError } from "@/lib/tenants/service";

export const maxDuration = 30;
const id = z.string().regex(/^[0-9a-f-]{36}$/);
const Body = z.object({ country: z.string().regex(/^[A-Z]{2}$/), lines: z.array(z.object({ productId: id, optionId: id.nullable(), quantity: z.number().int() })).min(1).max(MAX_LINES) });
const json = (status: number, body: unknown) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  const { provider } = connectProvider();
  if (!provider || !isDbConfigured()) return json(503, { error: "This shop can't take orders right now." });
  if (await rateLimitedShared(`shop-checkout:${clientIp(req)}`, 15, 10 * 60_000)) return json(429, { error: "Too many tries. Please wait a few minutes." });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return json(400, { error: "Something is missing. Please reload the page and try again." });
  try {
    const { url } = await startShopOrder(getSql(), provider, body.data, siteUrl(req));
    return json(200, { url });
  } catch (e) {
    if (e instanceof TenantError) return json(422, { error: e.message });
    logError("[shop checkout]", e);
    return json(500, { error: "Something went wrong. Nothing was charged." });
  }
}
