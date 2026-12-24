import { NextResponse } from "next/server";
import { checkoutOpen } from "@/lib/checkout/service";
import { getSql, isDbConfigured } from "@/lib/db/client";
import { logError } from "@/lib/log";

export const dynamic = "force-dynamic";

/**
 * Whether online ordering is open right now (lib/checkout/service.ts checkoutOpen), for the "ordering opens soon"
 * notice on product pages and in the cart. One boolean, no personal data: cached at the edge for a minute.
 * Fails closed: if it can't be checked, the answer is "closed".
 */
export async function GET() {
  let open = false;
  if (isDbConfigured()) {
    try {
      open = await checkoutOpen(getSql());
    } catch (e) {
      logError("checkout status failed", e);
    }
  }
  return NextResponse.json({ open }, { headers: { "Cache-Control": "public, max-age=0, s-maxage=300, stale-while-revalidate=3600" } });
}
