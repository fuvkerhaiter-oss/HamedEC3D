/**
 * A renter's balance and withdrawals. The money itself is in the renter's Stripe balance; this decides how much of it
 * may leave now. An order counts as withdrawable when it was sent, isn't disputed, and its waiting time is over (the
 * time is fixed when the order is placed). That protects shoppers, and the platform, which would have to cover refunds
 * a renter can no longer pay. Losses (a refund's lost card fee) count at once.
 */
import { getSetting } from "../../admin/services/settings";
import { notify } from "../../admin/services/notifications";
import { inTx, type Db } from "../../db/client";
import { logError } from "../../log";
import { formatMoney } from "../../money";
import type { ConnectProvider, Destination, Payout } from "../../payments/connect";
import { StripeApiError } from "../../payments/stripe";
import { TenantError } from "../service";
import { emailWithdrawalFailed } from "./emails";
import { AUTO_WITHDRAW_DAYS, FEES_SETTING, parseFeeSettings, type FeeCurrency, type FeeSettings } from "./fees";
import { getSetup } from "./setup";

export const loadFees = async (db: Db): Promise<FeeSettings | null> => parseFeeSettings(await getSetting(db, FEES_SETTING));

export interface WithdrawalRow {
  id: string;
  tenant_id: string;
  account_id: string;
  is_test: boolean;
  amount: number;
  currency: FeeCurrency;
  method: "standard" | "instant";
  destination: string | null;
  destination_id: string | null;
  status: "requested" | "on_the_way" | "paid" | "failed";
  provider_payout_id: string | null;
  arrives_at: Date | null;
  failure: string | null;
  automatic: boolean;
  created_at: Date;
}

export interface Wallet {
  currency: FeeCurrency;
  /** Everything earned so far, after commission, costs and refunds. */
  earned: number;
  /** May be withdrawn now. */
  ready: number;
  /** Waiting: not sent yet, disputed, or inside the waiting time. */
  held: number;
  /** When the next waiting amount unlocks, if its order has been sent. */
  nextUnlock: Date | null;
  onTheWay: number;
  withdrawn: number;
}

/** Balance per currency on this Stripe account. All sums are made by the database from the orders themselves. */
export async function readWallets(db: Db, tenantId: string, accountId: string, now = new Date()): Promise<Wallet[]> {
  const orders = await db<{ currency: FeeCurrency; earned: number; released: number; next_unlock: Date | null }[]>`
    select currency, sum(share)::bigint as earned, coalesce(sum(share) filter (where released), 0)::bigint as released, min(unlocks) filter (where sent and not released and unlocks > ${now}) as next_unlock
      from (select currency, share, unlocks, sent, (share < 0 or (sent and unlocks <= ${now})) as released
              from (select currency, total - refunded_total - commission - processing + commission_returned as share, paid_at + make_interval(days => hold_days) as unlocks,
                           (status in ('shipped', 'delivered') and review is null) as sent
                      from public.tenant_orders where tenant_id = ${tenantId} and account_id = ${accountId} and paid_at is not null) a) b
     group by currency`;
  const out = await db<{ currency: FeeCurrency; on_the_way: number; paid: number }[]>`
    select currency, coalesce(sum(amount) filter (where status in ('requested', 'on_the_way')), 0)::bigint as on_the_way, coalesce(sum(amount) filter (where status = 'paid'), 0)::bigint as paid
      from public.tenant_withdrawals where tenant_id = ${tenantId} and account_id = ${accountId} group by currency`;
  return orders.map((o) => {
    const w = out.find((x) => x.currency === o.currency);
    const [earned, released, onTheWay, withdrawn] = [Number(o.earned), Number(o.released), Number(w?.on_the_way ?? 0), Number(w?.paid ?? 0)];
    return { currency: o.currency, earned, held: earned - released, ready: Math.max(0, released - onTheWay - withdrawn), nextUnlock: o.next_unlock, onTheWay, withdrawn };
  });
}

export const listWithdrawals = (db: Db, tenantId: string, limit = 50): Promise<WithdrawalRow[]> =>
  db<WithdrawalRow[]>`select * from public.tenant_withdrawals where tenant_id = ${tenantId} order by created_at desc limit ${limit}` as unknown as Promise<WithdrawalRow[]>;

const say = (amount: number, currency: FeeCurrency) => formatMoney({ amount, currency }, currency === "EUR" ? "en-IE" : "en-US");

async function record(db: Db, id: string, p: Payout): Promise<void> {
  await db`update public.tenant_withdrawals set status = ${p.status}, provider_payout_id = ${p.id}, arrives_at = ${p.arrivesAt}, failure = ${p.failure?.slice(0, 300) ?? null}, updated_at = now() where id = ${id} and status = 'requested'`;
}

/** Asks Stripe to pay. A clear "no" frees the money again; no answer keeps it reserved until the retry finds out. */
async function send(db: Db, provider: ConnectProvider, w: WithdrawalRow): Promise<"sent" | "unknown"> {
  try {
    await record(db, w.id, await provider.createPayout(w.account_id, { withdrawalId: w.id, amount: w.amount, currency: w.currency, method: w.method, destinationId: w.destination_id }));
    return "sent";
  } catch (e) {
    logError("[withdrawal]", e);
    if (!(e instanceof StripeApiError) || e.status < 400 || e.status >= 500 || e.status === 409 || e.status === 429) return "unknown";
    await db`update public.tenant_withdrawals set status = 'failed', failure = ${e.message.slice(0, 300)}, updated_at = now() where id = ${w.id} and status = 'requested'`;
    throw new TenantError("Stripe didn't accept this withdrawal. Your money is still in your balance. Check your bank details at Stripe, then try again.");
  }
}

export interface WithdrawInput {
  amount: number;
  currency: FeeCurrency;
  method: "standard" | "instant";
  destinationId: string | null;
}

export async function withdraw(db: Db, provider: ConnectProvider, tenantId: string, i: WithdrawInput, o: { automatic?: boolean; now?: Date } = {}): Promise<"sent" | "unknown"> {
  const [fees, setup] = await Promise.all([loadFees(db), getSetup(db, tenantId)]);
  if (!fees || !setup?.stripe_account_id || setup.stripe_test !== provider.isTest) throw new TenantError("Connect your Stripe account first.");
  const account = setup.stripe_account_id;
  if (!setup.payouts_enabled) throw new TenantError("Stripe needs your bank account or some details first. Open your Stripe page to finish.");
  if (!Number.isSafeInteger(i.amount) || i.amount < 1) throw new TenantError("Enter an amount like 50 or 24.90.");
  if (!o.automatic && i.amount < fees.minWithdrawal[i.currency]) throw new TenantError(`You can withdraw from ${say(fees.minWithdrawal[i.currency], i.currency)}.`);
  let to: Destination | null = null;
  if (i.destinationId || i.method === "instant") {
    to = (await provider.getDestinations(account)).find((d) => d.id === i.destinationId) ?? null;
    if (!to) throw new TenantError("Choose where the money should go.");
    if (to.currency !== i.currency) throw new TenantError(`That account can't receive ${i.currency}.`);
    if (i.method === "instant" && (!fees.instant || !to.instant)) throw new TenantError("Instant withdrawals aren't possible to that account.");
  }
  const settled = await provider.getAvailable(account, i.currency, i.method === "instant");
  if (i.amount > settled) throw new TenantError(`Stripe is still settling some of your payments. ${say(Math.max(0, settled), i.currency)} can leave now; the rest follows in a few days.`);

  // One at a time per renter: the row lock makes two clicks count each other.
  const row = await inTx(db, async (tx) => {
    await tx`select tenant_id from public.tenant_checkout where tenant_id = ${tenantId} for update`;
    const [t] = await tx<{ suspended: boolean }[]>`select suspended from public.tenant_accounts where id = ${tenantId}`;
    if (t?.suspended) throw new TenantError("Your shop is paused by our team, so withdrawals wait too. Contact us to sort it out.");
    const wallet = (await readWallets(tx, tenantId, account, o.now)).find((w) => w.currency === i.currency);
    if (!wallet || i.amount > wallet.ready) throw new TenantError(`You can withdraw up to ${say(wallet?.ready ?? 0, i.currency)} now.`);
    const [w] = await tx<WithdrawalRow[]>`
      insert into public.tenant_withdrawals (tenant_id, account_id, is_test, amount, currency, method, destination, destination_id, automatic)
      values (${tenantId}, ${account}, ${provider.isTest}, ${i.amount}, ${i.currency}, ${i.method}, ${to?.label ?? null}, ${to?.id ?? null}, ${o.automatic ?? false}) returning *`;
    return w!;
  });
  return send(db, provider, row);
}

/** Stripe's news about a withdrawal. A payment the bank sends back turns "paid" into "failed", and the money is in the balance again. */
export async function applyPayout(db: Db, accountId: string, e: { payoutId: string; withdrawalId: string | null; status: Payout["status"]; failure: string | null }): Promise<boolean> {
  const [w] = await db<WithdrawalRow[]>`
    select * from public.tenant_withdrawals where account_id = ${accountId} and (provider_payout_id = ${e.payoutId} or (provider_payout_id is null and id::text = ${e.withdrawalId ?? ""})) for update`;
  if (!w || w.status === e.status || w.status === "failed" || (w.status === "paid" && e.status !== "failed")) return false;
  await db`update public.tenant_withdrawals set status = ${e.status}, provider_payout_id = ${e.payoutId}, failure = ${e.failure?.slice(0, 300) ?? null}, updated_at = now() where id = ${w.id}`;
  if (e.status === "failed") await emailWithdrawalFailed(db, w, e.failure);
  return true;
}

/** Daily: finish withdrawals whose answer from Stripe got lost, and send out money that may not wait any longer. */
export async function maintainWithdrawals(db: Db, provider: ConnectProvider, now = new Date()): Promise<{ retried: number; automatic: number }> {
  let [retried, automatic] = [0, 0];
  // Stripe remembers a request for 24 hours, so the same one can be repeated safely within that time only.
  const open = await db<WithdrawalRow[]>`select * from public.tenant_withdrawals where status = 'requested' and is_test = ${provider.isTest} and created_at < ${new Date(now.getTime() - 120_000)} limit 100`;
  for (const w of open) {
    if (now.getTime() - w.created_at.getTime() < 23 * 3_600_000) {
      if ((await send(db, provider, w).catch(() => "sent" as const)) === "sent") retried++;
    } else await notify(db, { kind: "shop_withdrawal", severity: "critical", title: "A renter's withdrawal has no answer from Stripe", body: `${say(w.amount, w.currency)}, reference ${w.id}. Look for it in Stripe under the renter's payouts; the amount stays reserved until then.`, link: `/admin/rentals/tenants/${w.tenant_id}`, dedupeKey: `withdrawal-lost:${w.id}` });
  }

  const limit = new Date(now.getTime() - AUTO_WITHDRAW_DAYS * 86_400_000);
  const old = await db<{ tenant_id: string; account_id: string; currency: FeeCurrency }[]>`
    select o.tenant_id, o.account_id, o.currency
      from public.tenant_orders o join public.tenant_checkout c on c.tenant_id = o.tenant_id and c.stripe_account_id = o.account_id and c.stripe_test = ${provider.isTest}
     where o.paid_at < ${limit} group by 1, 2, 3
    having sum(o.total - o.refunded_total - o.commission - o.processing + o.commission_returned)
         > coalesce((select sum(w.amount) from public.tenant_withdrawals w where w.tenant_id = o.tenant_id and w.account_id = o.account_id and w.currency = o.currency and w.status <> 'failed'), 0)`;
  for (const x of old) {
    try {
      const ready = (await readWallets(db, x.tenant_id, x.account_id, now)).find((w) => w.currency === x.currency)?.ready ?? 0;
      const amount = Math.min(ready, await provider.getAvailable(x.account_id, x.currency, false));
      if (amount < 1) throw new TenantError("Nothing can be paid out: the orders aren't sent, are disputed, or the money isn't settled.");
      await withdraw(db, provider, x.tenant_id, { amount, currency: x.currency, method: "standard", destinationId: null }, { automatic: true, now });
      automatic++;
    } catch (e) {
      await notify(db, { kind: "shop_withdrawal", severity: "warning", title: "Money of a renter has waited for 75 days", body: `Stripe allows 90 days. ${e instanceof TenantError ? e.message : "The automatic withdrawal failed."}`, link: `/admin/rentals/tenants/${x.tenant_id}`, dedupeKey: `withdrawal-old:${x.tenant_id}:${now.toISOString().slice(0, 7)}` });
      if (!(e instanceof TenantError)) logError("[automatic withdrawal]", e);
    }
  }
  return { retried, automatic };
}

// ───────────────────────────── the platform's earnings ─────────────────────────────

export interface EarningsRow {
  tenant_id: string;
  brand: string;
  currency: FeeCurrency;
  orders: number;
  /** Paid by shoppers, minus refunds. */
  sales: number;
  /** Commission after what was given back. */
  commission: number;
  /** Charged to renters for card costs. */
  processing: number;
}

export async function readEarnings(db: Db, isTest: boolean, from: Date, to: Date): Promise<EarningsRow[]> {
  const rows = await db<EarningsRow[]>`
    select o.tenant_id, t.brand_name as brand, o.currency, count(*)::int as orders, sum(o.total - o.refunded_total)::bigint as sales, sum(o.commission - o.commission_returned)::bigint as commission, sum(o.processing)::bigint as processing
      from public.tenant_orders o join public.tenant_accounts t on t.id = o.tenant_id
     where o.paid_at >= ${from} and o.paid_at < ${to} and o.is_test = ${isTest} group by 1, 2, 3 order by 6 desc`;
  return rows.map((r) => ({ ...r, sales: Number(r.sales), commission: Number(r.commission), processing: Number(r.processing) }));
}
