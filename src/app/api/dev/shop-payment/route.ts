/** DEVELOPMENT ONLY: plays "the shopper paid / left" on the simulated payment page of a renter's shop. */
import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getSql, type Tx } from "@/lib/db/client";
import { shopOrderUrl, siteUrl } from "@/lib/checkout/order-link";
import { connectProvider, createConnectSimulator } from "@/lib/payments/connect";
import { handleConnectWebhook } from "@/lib/tenants/checkout/webhook";

export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production" || connectProvider().provider?.id !== "dev-simulator") return NextResponse.json({ error: "Not found" }, { status: 404 });
  const sim = createConnectSimulator({ secret: process.env.DEV_PAYMENT_WEBHOOK_SECRET!, baseUrl: siteUrl(req) });
  const fd = await req.formData();
  const sessionId = String(fd.get("session") ?? "");
  const pay = fd.get("outcome") === "pay";
  const [o] = await getSql()<{ id: string; account_id: string; country: string; total: number; commission: number; processing: number; currency: "EUR" | "USD" }[]>`select id, account_id, country, total, currency, commission, processing from public.tenant_orders where session_id = ${sessionId}`;
  if (!o) return NextResponse.json({ error: "Unknown session" }, { status: 404 });
  sim.payments.set(sessionId, {
    orderId: o.id, paid: pay, paymentId: pay ? `sim_pi_${o.id}` : null, amount: o.total, currency: o.currency, email: String(fd.get("email") || "shopper@example.com"), name: "Test Shopper", phone: "+33 6 00 00 00 00", platformFee: o.commission + o.processing,
    shipTo: { name: "Test Shopper", line1: "12 rue de la Simulation", line2: null, city: "Testville", postalCode: "75001", region: null, country: o.country },
  });
  const { rawBody, headers } = sim.signed({ eventId: randomUUID(), accountId: o.account_id, test: true, type: pay ? "session.paid" : "session.closed", sessionId, orderId: o.id });
  await getSql().begin((tx) => handleConnectWebhook(tx as unknown as Tx, sim, rawBody, headers));
  return NextResponse.redirect(`${shopOrderUrl(siteUrl(req), o.id)}${pay ? "&paid=1" : ""}`, 303);
}
