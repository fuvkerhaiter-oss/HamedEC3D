import { NextResponse } from "next/server";
import { z } from "zod";
import { getSql, isDbConfigured } from "@/lib/db/client";
import { confirmSignup, unsubscribeSignup } from "@/lib/launch/signups";
import { logError } from "@/lib/log";
import { clientIp, rateLimitedShared } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const Form = z.object({ action: z.enum(["confirm", "unsubscribe"]), token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });

/**
 * Button on /notify (a POST, so email link scanners that pre-open links can't confirm or unsubscribe on their own).
 * Same-site only (proxy CSRF guard), rate limited, single-use tokens. Redirects back with the outcome.
 */
export async function POST(req: Request) {
  const back = (done: string) => NextResponse.redirect(new URL(`/notify?done=${done}`, req.url), { status: 303 });
  if (await rateLimitedShared(`notify-confirm:${clientIp(req)}`, 20, 10 * 60_000)) return back("limited");
  const fd = await req.formData().catch(() => null);
  const parsed = Form.safeParse({ action: fd?.get("action"), token: fd?.get("token") });
  if (!parsed.success || !isDbConfigured()) return back("invalid");
  try {
    const db = getSql();
    if (parsed.data.action === "confirm") return back((await confirmSignup(db, parsed.data.token)) ? "confirmed" : "invalid");
    return back((await unsubscribeSignup(db, parsed.data.token)) ? "unsubscribed" : "invalid");
  } catch (e) {
    logError("notify confirm failed", e);
    return back("error");
  }
}
