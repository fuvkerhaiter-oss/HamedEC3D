/**
 * Daily cleaning of rows that only helped to run the shop, so the database stays small. Orders, payments, invoices,
 * customers, sent emails and every history the database itself protects from deletion (admin activity, order automation,
 * stock movements) are never touched here: they are proof.
 */
import type { Db } from "../db/client";

/** Visits by bots are only interesting for a short while; people's visits have their own, longer limit (lib/visitors). */
export const BOT_VISIT_DAYS = 14;

export async function purgeHelperRows(db: Db): Promise<Record<string, number>> {
  const n = async (q: PromiseLike<{ count: number }>) => (await q).count;
  return {
    botVisits: await n(db`delete from public.site_visits where is_bot and started_at < now() - make_interval(days => ${BOT_VISIT_DAYS})`),
    adminSessions: await n(db`delete from public.admin_sessions where least(expires_at, coalesce(revoked_at, expires_at)) < now() - interval '30 days'`),
    alerts: await n(db`delete from public.admin_notifications where created_at < now() - interval '180 days'`),
    shopStats: await n(db`delete from public.tenant_product_stats where day < current_date - 400`),
  };
}
