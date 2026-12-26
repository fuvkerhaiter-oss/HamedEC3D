/** Messages from Stripe about renters' accounts and payments. Each is handled once, in one transaction. */
import type { Db } from "../../db/client";
import { notify } from "../../admin/services/notifications";
import type { ConnectProvider } from "../../payments/connect";
import { applyDispute, applyPayment, applyRefundTotal, closeUnpaid } from "./orders";
import { refreshStripe } from "./setup";
import { applyPayout } from "./wallet";

export type ConnectResult = { status: "processed" | "duplicate" | "ignored"; type?: string };

export async function handleConnectWebhook(db: Db, provider: ConnectProvider, rawBody: string, headers: Headers): Promise<ConnectResult> {
  const e = await provider.verifyWebhook(rawBody, headers);
  // A live address also receives test messages: they must never touch live orders, nor the other way round.
  if (!e || e.test !== provider.isTest) return { status: "ignored" };
  const fresh = await db`
    insert into public.payment_events (provider, provider_event_id, event_type, payload)
    values (${`${provider.id}-connect`}, ${e.eventId}, ${e.type}, ${db.json(JSON.parse(JSON.stringify(e)))}) on conflict (provider, provider_event_id) do nothing returning id`;
  if (!fresh.length) return { status: "duplicate", type: e.type };

  let changed = false;
  switch (e.type) {
    case "session.paid":
      // Believe Stripe's own record of the session, not the message.
      if (e.orderId) changed = await applyPayment(db, e.orderId, e.accountId, e.sessionId, await provider.getPayment(e.accountId, e.sessionId));
      break;
    case "session.closed":
      if (e.orderId) changed = await closeUnpaid(db, e.orderId, e.accountId, e.sessionId);
      break;
    case "refunded":
      changed = await applyRefundTotal(db, e.accountId, e.paymentId, e.refundedTotal);
      break;
    case "disputed":
      changed = await applyDispute(db, e.accountId, e.paymentId, e.reason);
      break;
    case "payout":
      changed = await applyPayout(db, e.accountId, e);
      break;
    case "account.updated":
      await refreshStripe(db, provider, e.accountId);
      changed = true;
      break;
    case "account.disconnected": {
      const [t] = await db<{ tenant_id: string }[]>`
        update public.tenant_checkout set stripe_account_id = null, charges_enabled = false, payouts_enabled = false, details_submitted = false, enabled = false, updated_at = now()
         where stripe_account_id = ${e.accountId} returning tenant_id`;
      if (t) await notify(db, { kind: "shop_checkout", severity: "warning", title: "A shop renter disconnected Stripe", body: "Their checkout is off until they connect again.", link: `/admin/rentals/tenants/${t.tenant_id}` });
      changed = !!t;
      break;
    }
  }
  return { status: changed ? "processed" : "ignored", type: e.type };
}
