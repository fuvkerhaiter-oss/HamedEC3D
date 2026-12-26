import { NextResponse } from "next/server";
import { purgeRateLimitBuckets } from "@/lib/rate-limit";
import { expireStalePendingOrders } from "@/lib/checkout/service";
import { cleanupOrphans } from "@/lib/admin/services/images";
import { CATALOG_TAG, expirePublicData, SHOPS_TAG, STOREFRONT_TAG } from "@/lib/cache/public-data";
import { isCronAuthorized } from "@/lib/cron-auth";
import { purgeOldEntries } from "@/lib/club/events";
import { getSql, isDbConfigured } from "@/lib/db/client";
import { flushEmailOutbox } from "@/lib/email/outbox";
import { logError } from "@/lib/log";
import { syncMissingPaymentFinancials } from "@/lib/payments/financials";
import { processDueFulfillmentJobs } from "@/lib/fulfillment/worker";
import { syncSupplierOrders } from "@/lib/fulfillment/tracking-sync";
import { getPaymentProvider } from "@/lib/payments/registry";
import { queueRentalReminders } from "@/lib/rentals/service";
import { closeUnpaidRentals, queueTrialReminders } from "@/lib/rentals/trials";
import { getMediaStorage } from "@/lib/media/storage";
import { pauseReason, tryModel } from "@/lib/agent/health";
import { modelLines } from "@/lib/agent/model";
import { purgeOldChats } from "@/lib/agent/store";
import { connectProvider } from "@/lib/payments/connect";
import { maintainWithdrawals } from "@/lib/tenants/checkout/wallet";
import { closeStaleShopOrders, settleCommissions } from "@/lib/tenants/checkout/orders";
import { checkoutAllowed } from "@/lib/tenants/checkout/setup";
import { purgeHelperRows } from "@/lib/usage/cleanup";
import { updateUsage } from "@/lib/usage/watch";
import { purgeOldVisits } from "@/lib/visitors/service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Backstop job (Vercel Cron, see vercel.json; sends `Authorization: Bearer $CRON_SECRET`): retries unsent
 * customer emails, releases stock held by checkouts that were never paid, and fills Stripe fee records. Both also run inline after
 * each payment/checkout, so this only catches what failed there.
 * Steps are independent: one failing (e.g. Stripe briefly down) is logged and never skips the others; the
 * response is 500 with the failed step names so the cron dashboard shows it.
 */
export async function GET(req: Request) {
  if (!isCronAuthorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isDbConfigured()) return NextResponse.json({ error: "Database not configured" }, { status: 503 });
  const db = getSql();
  const failed: string[] = [];
  const step = async <T,>(name: string, run: () => Promise<T>): Promise<T | null> => {
    try {
      return await run();
    } catch (e) {
      failed.push(name);
      logError(`cron maintenance: ${name} failed`, e);
      return null;
    }
  };

  const expired = await step("expire-pending", () => expireStalePendingOrders(db));
  if (expired) expirePublicData(CATALOG_TAG); // released stock
  // Daily backstop for the fulfillment worker (the frequent tick is /api/cron/fulfillment).
  const jobs = await step("fulfillment", () => processDueFulfillmentJobs(db, { limit: 10 }));
  const sync = await step("supplier-sync", () => syncSupplierOrders(db, { limit: 50 }));
  const rentalReminders = await step("rental-reminders", () => queueRentalReminders(db)); // rentals ending within 7 days
  const trialReminders = await step("trial-reminders", () => queueTrialReminders(db)); // free trials ending within 3 days
  const rentalsClosed = await step("close-unpaid-rentals", () => closeUnpaidRentals(db));
  if (rentalsClosed) expirePublicData(SHOPS_TAG);
  const visitsPurged = await step("visit-retention", () => purgeOldVisits(db)); // visitor log retention (privacy policy)
  const clubEntriesPurged = await step("giveaway-retention", () => purgeOldEntries(db)); // see the giveaway rules
  await step("stale-shop-orders", async () => ((await checkoutAllowed(db)) ? closeStaleShopOrders(db) : 0)); // renters' payment pages nobody finished
  const { provider: connect } = connectProvider();
  // Also with the checkout switched off: money already earned must keep moving.
  if (connect && (await step("shop-money-tables", async () => (await db`select to_regclass('public.tenant_withdrawals') is not null as ok`)[0]?.ok === true))) {
    await step("shop-commission-returns", () => settleCommissions(db, connect));
    await step("shop-withdrawals", () => maintainWithdrawals(db, connect));
  }
  const rateBuckets = await step("rate-limit-purge", () => purgeRateLimitBuckets(db));
  // Hidden because its model turned everyone away (no credit left, for example)? Ask again: maybe it is a new month.
  const goldieBack = await step("assistant-wake", async () => ((await pauseReason(db)) ? (await tryModel(db, modelLines(req.headers.get("x-vercel-oidc-token")))).back : false));
  if (goldieBack) expirePublicData(STOREFRONT_TAG);
  const chatsPurged = await step("assistant-chats", () => purgeOldChats(db)); // 30 days, as the privacy policy says
  const helperRows = await step("helper-rows", () => purgeHelperRows(db)); // bots' visits, old sessions, logs and alerts
  // Sundays: files no product or shop uses any more (a day of grace; stops by itself when the result looks wrong).
  const files = new Date().getUTCDay() !== 0 ? null : await step("unused-files", async () => {
    const out: Record<string, unknown> = {};
    for (const kind of ["images", "models"] as const) {
      const storage = getMediaStorage(process.env, kind);
      const r = storage && (await cleanupOrphans(db, storage, null, 24 * 60));
      if (r) out[kind] = r.stopped ?? `${r.deleted.length} of ${r.scanned} removed`;
    }
    return out;
  });
  const usage = await step("usage-watch", () => updateUsage(db)); // after the cleaning: warns before a plan limit is reached
  if (usage?.changed) expirePublicData(STOREFRONT_TAG);
  const emails = await step("email-outbox", () => flushEmailOutbox(db, 100));
  const financials = await step("payment-financials", () => syncMissingPaymentFinancials(db, (id) => getPaymentProvider(id))); // Stripe fees

  return NextResponse.json(
    { expired, rentalReminders, trialReminders, rentalsClosed, visitsPurged, clubEntriesPurged, chatsPurged, rateBuckets, helperRows, files, usage: usage && { saver: usage.saver, items: usage.items.map((i) => `${i.id} ${Math.round(i.share * 100)}%`) }, emails, financials, jobs: jobs?.processed ?? null, sync, failed },
    { status: failed.length ? 500 : 200 },
  );
}
