/** Discount codes: admin CRUD + server-side validation used by cart pricing and order creation. */
import { normalizeCode, validateCoupon, type CouponContext, type CouponRecord, type CouponResult } from "../../coupons/validate";
import type { Db } from "../../db/client";
import type { CurrencyCode } from "../../money";
import { memberLevel } from "../../club/service";
import { logActivity, type Actor } from "../audit";

interface DiscountRow {
  id: string;
  code: string;
  name: string;
  kind: "percent" | "fixed";
  basis_points: number | null;
  amount: number | null;
  currency: CurrencyCode | null;
  min_subtotal: number | null;
  starts_at: Date | null;
  ends_at: Date | null;
  max_redemptions: number | null;
  per_customer_limit: number | null;
  is_active: boolean;
  applies_to: "all" | "category" | "product";
  target_ids: string[];
  /** members = club members (from min_level); personal = only user_id. */
  audience: "public" | "members" | "personal";
  user_id: string | null;
  min_level: number | null;
  /** Shown on /club and in the 3D store. */
  is_listed: boolean;
  headline: string;
  owner_email?: string | null;
  created_at: Date;
  redemption_count: number;
}

/** Why this person can't use a members-only or personal code; null = they can. */
async function audienceProblem(db: Db, row: DiscountRow, userId: string | null): Promise<string | null> {
  if (row.audience === "public") return null;
  if (!userId) return "Sign in to use this code.";
  if (row.audience === "personal") return row.user_id === userId ? null : "This code is not valid.";
  const level = await memberLevel(db, userId);
  if (level === null) return "This code is for club members. Joining is free.";
  return row.min_level && level < row.min_level ? `This code is for club members from level ${row.min_level}.` : null;
}

/** `userId`: the signed-in shopper, read on the server from their session (never from the request body). */
export async function loadCouponForCode(
  db: Db, code: string, ctx: CouponContext, customerEmail?: string | null, userId?: string | null,
): Promise<{ record: CouponRecord | null; result: CouponResult }> {
  const [row] = await db<DiscountRow[]>`
    select d.*, (select count(*)::int from public.discount_redemptions r join public.orders o on o.id = r.order_id
                  where r.discount_id = d.id and o.status not in ('cancelled', 'failed') and not (d.audience = 'personal' and o.status = 'refunded')) as redemption_count
      from public.discounts d where lower(d.code) = lower(${normalizeCode(code)})`;
  let customerRedemptions = 0;
  if (row && row.per_customer_limit !== null && customerEmail) {
    const [c] = await db<{ n: number }[]>`
      select count(*)::int as n from public.discount_redemptions r join public.orders o on o.id = r.order_id
       where r.discount_id = ${row.id} and lower(o.email) = lower(${customerEmail}) and o.status not in ('cancelled','failed')`;
    customerRedemptions = c?.n ?? 0;
  }
  const record: CouponRecord | null = row
    ? {
        id: row.id, code: row.code, kind: row.kind, basisPoints: row.basis_points, amount: row.amount, currency: row.currency,
        minSubtotal: row.min_subtotal, startsAt: row.starts_at, endsAt: row.ends_at, maxRedemptions: row.max_redemptions,
        redemptionCount: row.redemption_count, perCustomerLimit: row.per_customer_limit, customerRedemptions,
        isActive: row.is_active, appliesTo: row.applies_to, targetIds: row.target_ids,
      }
    : null;
  let result = validateCoupon(record, ctx);
  if (row && result.ok) {
    const problem = await audienceProblem(db, row, userId ?? null);
    if (problem) result = { ok: false, reason: problem };
  } else if (row?.audience === "personal" && row.user_id === userId && record && record.maxRedemptions !== null && record.redemptionCount >= record.maxRedemptions) {
    result = { ok: false, reason: "This voucher is on another order. If that order was never paid, the voucher comes back within 2 hours." };
  }
  return { record, result };
}

export async function listCoupons(db: Db) {
  return db<DiscountRow[]>`
    select d.*, u.email as owner_email, (select count(*)::int from public.discount_redemptions r where r.discount_id = d.id) as redemption_count
      from public.discounts d left join auth.users u on u.id = d.user_id order by d.created_at desc limit 500`;
}

export interface CouponInput {
  id?: string;
  code: string;
  name: string;
  kind: "percent" | "fixed";
  basisPoints: number | null;
  amount: number | null;
  currency: CurrencyCode | null;
  minSubtotal: number | null;
  startsAt: Date | null;
  endsAt: Date | null;
  maxRedemptions: number | null;
  perCustomerLimit: number | null;
  isActive: boolean;
  appliesTo: "all" | "category" | "product";
  targetIds: string[];
  audience?: "public" | "members" | "personal";
  /** Personal codes: the account they belong to. */
  ownerEmail?: string | null;
  minLevel?: number | null;
  isListed?: boolean;
  headline?: string;
}

export async function saveCoupon(db: Db, actor: Actor, c: CouponInput): Promise<string> {
  const code = normalizeCode(c.code);
  if (!/^[A-Z0-9_-]{3,40}$/.test(code)) throw new Error("Code must be 3–40 letters, digits, - or _");
  const audience = c.audience ?? "public";
  let userId: string | null = null;
  if (audience === "personal") {
    const [u] = await db<{ id: string }[]>`select id from auth.users where lower(email) = lower(${c.ownerEmail?.trim() ?? ""}) limit 1`;
    if (!u) throw new Error("No customer account uses that email. A personal code needs the email of an account");
    userId = u.id;
  }
  if (c.isListed && audience !== "personal" && !c.headline?.trim()) throw new Error("Write the headline customers will read for this offer");
  const vals = {
    code, name: c.name, kind: c.kind,
    basis_points: c.kind === "percent" ? c.basisPoints : null,
    amount: c.kind === "fixed" ? c.amount : null,
    currency: c.currency, min_subtotal: c.minSubtotal, starts_at: c.startsAt, ends_at: c.endsAt,
    max_redemptions: c.maxRedemptions, per_customer_limit: c.perCustomerLimit, is_active: c.isActive,
    applies_to: c.appliesTo, target_ids: c.appliesTo === "all" ? [] : c.targetIds,
    audience, user_id: userId, min_level: audience === "members" ? (c.minLevel ?? null) : null, is_listed: audience !== "personal" && !!c.isListed, headline: c.headline?.trim() ?? "",
  };
  if (c.id) {
    const [before] = await db`select * from public.discounts where id = ${c.id}`;
    await db`update public.discounts set ${db(vals)} where id = ${c.id}`;
    await logActivity(db, actor, { action: "discount.update", entity: "discount", entityId: c.id, summary: `Updated code ${code}`, before, after: vals });
    return c.id;
  }
  const [row] = await db<{ id: string }[]>`insert into public.discounts ${db({ ...vals, created_by: actor.id })} returning id`;
  await logActivity(db, actor, { action: "discount.create", entity: "discount", entityId: row!.id, summary: `Created code ${code}`, after: vals });
  return row!.id;
}
