/** Stripe's messages about shop renters' own accounts and payments ("connected accounts" endpoint, its own secret). */
import { after, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { expirePublicData, SHOPS_TAG } from "@/lib/cache/public-data";
import { getSql, isDbConfigured, type Tx } from "@/lib/db/client";
import { flushEmailOutbox } from "@/lib/email/outbox";
import { logError } from "@/lib/log";
import { connectProvider } from "@/lib/payments/connect";
import { WebhookVerificationError } from "@/lib/payments/types";
import { settleCommissions } from "@/lib/tenants/checkout/orders";
import { handleConnectWebhook } from "@/lib/tenants/checkout/webhook";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { provider } = connectProvider();
  if (!provider || !isDbConfigured()) return NextResponse.json({ error: "Not configured" }, { status: 404 });
  const raw = await req.text();
  try {
    const result = await getSql().begin((tx) => handleConnectWebhook(tx as unknown as Tx, provider, raw, req.headers));
    if (result.status === "processed" && result.type?.startsWith("account.")) {
      expirePublicData(SHOPS_TAG); // the Buy buttons of this shop
      revalidatePath("/store");
    }
    if (result.status === "processed") {
      after(async () => {
        if (result.type === "refunded") await settleCommissions(getSql(), provider).catch((e) => logError("commission return failed", e));
        await flushEmailOutbox(getSql()).catch((e) => logError("email flush failed", e));
      });
    }
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof WebhookVerificationError) return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
    logError("connect webhook failed", e);
    return NextResponse.json({ error: "Processing failed" }, { status: 500 }); // Stripe sends it again
  }
}
