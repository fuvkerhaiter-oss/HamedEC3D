import { revalidateLanding } from "@/lib/cache/landing";
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { expirePublicData, SHOPS_TAG } from "@/lib/cache/public-data";
import { z } from "zod";
import { leaseUrl, siteUrl, verifyLeaseToken } from "@/lib/checkout/order-link";
import { getSql, isDbConfigured } from "@/lib/db/client";
import { logError } from "@/lib/log";
import { clientIp, rateLimitedShared } from "@/lib/rate-limit";
import { getLease, RentalError } from "@/lib/rentals/service";
import { cardUpdateUrl, setTrialCancelled } from "@/lib/rentals/trials";

export const dynamic = "force-dynamic";

const Body = z.object({ leaseId: z.string().uuid(), token: z.string().min(10).max(100), action: z.enum(["cancel", "resume", "card"]) });

/** Tenant with a trial or automatic payments (signed lease link): cancel, restart, or change the card. */
export async function POST(req: Request) {
  if (await rateLimitedShared(`rental-manage:${clientIp(req)}`, 10, 60_000)) return NextResponse.json({ error: "Too many attempts. Please wait a minute." }, { status: 429 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !isDbConfigured() || !verifyLeaseToken(parsed.data.leaseId, parsed.data.token)) return NextResponse.json({ error: "This rental link is not valid." }, { status: 403 });
  const { leaseId, action } = parsed.data;
  const db = getSql();
  try {
    if (action === "card") {
      const l = await getLease(db, leaseId);
      if (!l) return NextResponse.json({ error: "Rental not found." }, { status: 404 });
      return NextResponse.json({ redirectUrl: await cardUpdateUrl(l, leaseUrl(siteUrl(req), leaseId)) });
    }
    await setTrialCancelled(db, leaseId, action === "cancel");
    expirePublicData(SHOPS_TAG);
    revalidatePath("/rent-a-shop");
    revalidateLanding();
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof RentalError) return NextResponse.json({ error: e.message }, { status: 409 });
    logError("rental manage failed", e);
    return NextResponse.json({ error: "Something went wrong and nothing was changed. Please try again, or contact us." }, { status: 502 });
  }
}
