import { NextResponse } from "next/server";
import { z } from "zod";
import { getSql, isDbConfigured } from "@/lib/db/client";
import { createSignup } from "@/lib/launch/signups";
import { logError } from "@/lib/log";
import { clientIp, rateLimitedShared } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const Body = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  consent: z.literal(true),
  market: z.enum(["EU", "US"]).default("EU"),
  productSlug: z.string().trim().regex(/^[a-z0-9-]{1,120}$/).optional().nullable(),
  source: z.enum(["product", "cart", "other"]).default("other"),
  website: z.string().max(0).optional(), // honeypot
});

const DONE = { ok: true, message: "Thanks! If this address can receive email, we've sent a link to confirm. We'll email you once when ordering opens." };

/**
 * "Notify me when ordering opens". Same-site only (proxy CSRF guard), zod-validated, rate limited per IP and per
 * address, explicit consent required. The answer never reveals whether an address was already on the list.
 */
export async function POST(req: Request) {
  if (await rateLimitedShared(`notify:${clientIp(req)}`, 5, 10 * 60_000)) {
    return NextResponse.json({ error: "Too many attempts. Please try again later." }, { status: 429 });
  }
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const f = parsed.error.issues[0]?.path[0];
    return NextResponse.json({ error: f === "consent" ? "Please tick the box to agree to the email." : f === "email" ? "Please enter a valid email." : "Please check the form." }, { status: 400 });
  }
  if (parsed.data.website) return NextResponse.json(DONE); // bot: pretend success, store nothing
  if (!isDbConfigured()) return NextResponse.json({ error: "Sign-up is not available right now." }, { status: 503 });
  if (await rateLimitedShared(`notify-email:${parsed.data.email}`, 3, 60 * 60_000)) return NextResponse.json(DONE);
  try {
    await createSignup(getSql(), { email: parsed.data.email, market: parsed.data.market, productSlug: parsed.data.productSlug ?? null, source: parsed.data.source });
  } catch (e) {
    logError("notify signup failed", e);
    return NextResponse.json({ error: "Something went wrong. Please try again in a minute." }, { status: 500 });
  }
  return NextResponse.json(DONE);
}
