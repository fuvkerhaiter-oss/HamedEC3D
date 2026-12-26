import { NextResponse } from "next/server";
import { z } from "zod";
import { getSql, isDbConfigured } from "@/lib/db/client";
import { clientIp, rateLimitedShared } from "@/lib/rate-limit";
import { sendCustomerMessage } from "@/lib/support/message";

export const dynamic = "force-dynamic";

const Body = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email().max(254),
  orderNumber: z.string().trim().regex(/^#?\d{1,12}$/).optional().or(z.literal("")),
  message: z.string().trim().min(10).max(3000),
  website: z.string().max(0).optional(), // honeypot: bots fill every field
});

/**
 * Customer message → admin notification (always, so nothing is lost) + email to SUPPORT_EMAIL with the
 * customer as reply-to (when an email provider is configured).
 */
export async function POST(req: Request) {
  if (await rateLimitedShared(`contact:${clientIp(req)}`, 3, 10 * 60_000)) return NextResponse.json({ error: "Too many messages. Please try again later." }, { status: 429 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const f = parsed.error.issues[0]?.path[0];
    return NextResponse.json({ error: f === "message" ? "Please write at least a short message (10+ characters)." : f === "email" ? "Please enter a valid email." : "Please check the form." }, { status: 400 });
  }
  const { name, email, orderNumber, message } = parsed.data;
  if (!isDbConfigured()) return NextResponse.json({ error: "Messaging is not available right now. Please email us directly." }, { status: 503 });
  await sendCustomerMessage(getSql(), { name, email, orderNumber: orderNumber ? orderNumber.replace("#", "") : null, message });
  return NextResponse.json({ ok: true });
}
