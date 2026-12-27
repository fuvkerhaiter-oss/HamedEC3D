/** The assistant's door: one message (or pressed button) in, the answer out as it is written (one JSON event per line). */
import { revalidatePath } from "next/cache";
import { after, NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession, needsMfaEnrollment } from "@/lib/admin/guard";
import { answer } from "@/lib/agent/answer";
import { type AgentEvent, MAX_MESSAGE } from "@/lib/agent/events";
import { pauseReason } from "@/lib/agent/health";
import { modelLines } from "@/lib/agent/model";
import { loadAgentSettings, rateConversation } from "@/lib/agent/store";
import { expirePublicData, SHOPS_TAG, STOREFRONT_TAG } from "@/lib/cache/public-data";
import { MAX_LINE_QUANTITY } from "@/lib/cart/pricing";
import { siteUrl } from "@/lib/checkout/order-link";
import { getSql, isDbConfigured } from "@/lib/db/client";
import { logError } from "@/lib/log";
import { clientIp, rateLimitedShared } from "@/lib/rate-limit";
import { getAuthUser } from "@/lib/supabase/server";
import { getSellerContext } from "@/lib/tenants/access";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const Body = z
  .strictObject({
    audience: z.enum(["shopper", "renter", "owner"]),
    conversation: z.strictObject({ id: z.string().uuid(), secret: z.string().min(20).max(100) }).optional(),
    message: z.string().trim().min(1).max(MAX_MESSAGE).optional(),
    decision: z.strictObject({ id: z.string().uuid(), approve: z.boolean() }).optional(),
    rating: z.union([z.literal(1), z.literal(-1)]).optional(),
    page: z.string().max(200),
    market: z.enum(["EU", "US"]),
    cart: z.array(z.strictObject({ variantId: z.string().min(1).max(80), quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY) })).max(50),
  })
  .refine((b) => [b.message, b.decision, b.rating].filter((x) => x !== undefined).length === 1);

const json = (status: number, body: unknown) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  // JSON only: a form on another website can't send it with a visitor's session.
  if (!(req.headers.get("content-type") ?? "").startsWith("application/json")) return json(415, { error: "Invalid request." });
  const lines = modelLines(req.headers.get("x-vercel-oidc-token"));
  if (!isDbConfigured() || !lines.length) return json(503, { error: "The assistant isn't available right now." });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json(400, { error: "Please write a message of up to 2,000 characters." });
  const { rating, ...body } = parsed.data;
  const ip = clientIp(req);
  if ((await rateLimitedShared(`agent:${ip}`, 20, 5 * 60_000)) || (await rateLimitedShared(`agent-day:${ip}`, 150, 24 * 60 * 60_000))) {
    return json(429, { error: "That was a lot of messages. Please take a short break and try again." });
  }

  const db = getSql();
  if (rating) {
    if (body.conversation) await rateConversation(db, body.conversation, rating);
    return json(200, { ok: true });
  }
  const [settings, paused] = await Promise.all([loadAgentSettings(db), pauseReason(db)]);
  if (paused || !(body.audience === "owner" || (body.audience === "renter" ? settings.renters : settings.shoppers))) return json(503, { error: "The assistant isn't available right now." });

  // Who is asking comes from the session, never from the request. Only a confirmed email address opens orders.
  let user: Parameters<typeof answer>[0]["user"] = null;
  let shop: Parameters<typeof answer>[0]["shop"] = null;
  let admin: Parameters<typeof answer>[0]["admin"] = null;
  if (body.audience === "owner") {
    const s = await getAdminSession();
    if (!s || needsMfaEnrollment(s) || !s.permissions.has("analytics.view")) return json(401, { error: "Please sign in to the admin area again." });
    admin = { permissions: s.permissions };
    user = { id: s.user.id, email: s.user.email };
  } else if (body.audience === "renter") {
    const s = await getSellerContext();
    if (s.kind !== "ok" || !s.email) return json(401, { error: "Please sign in to your shop account again." });
    shop = { tenant: s.tenant, leases: s.leases };
    user = { id: s.userId, email: s.email };
  } else {
    const u = await getAuthUser();
    if (u?.email && (u.email_confirmed_at || u.confirmed_at)) user = { id: u.id, email: u.email };
  }

  let changed = false, hide = false;
  const enc = new TextEncoder();
  const gone = new AbortController();
  const stream = new ReadableStream<Uint8Array>({
    async start(ctl) {
      const emit = (e: AgentEvent) => {
        if (e.t === "refresh") changed = true;
        try {
          ctl.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
        } catch {
          gone.abort(); // the window was closed: stop thinking, it costs money
        }
      };
      try {
        await answer({ db, lines, settings, body, user, shop, admin, siteUrl: siteUrl(req), visitor: ip, emit, onPause: () => { hide = true; }, signal: gone.signal });
      } catch (e) {
        logError("[agent] route", e);
        emit({ t: "error", message: "Something went wrong on my side. Please try again.", closed: false });
      }
      try {
        ctl.close();
      } catch {
        /* already closed by the visitor */
      }
    },
    cancel: () => gone.abort(),
  });
  after(() => {
    if (hide) expirePublicData(STOREFRONT_TAG); // the button in the corner goes
    if (!changed) return;
    expirePublicData(SHOPS_TAG);
    revalidatePath("/store");
    revalidatePath("/seller", "layout");
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" } });
}
