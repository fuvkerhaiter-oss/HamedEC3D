import { notFound } from "next/navigation";
import { BrandLogo } from "@/components/Brand";
import Link from "@/components/SmartLink";
import { fmtDay, fmtPrice } from "@/features/rentals/format";
import { RowAction } from "@/features/seller/forms";
import { Callout, PageTitle, Panel, Pill, StatCard } from "@/features/seller/ui";
import { WithdrawForm } from "@/features/seller/WithdrawForm";
import { getSql } from "@/lib/db/client";
import { logError } from "@/lib/log";
import { toDecimalString } from "@/lib/money";
import { connectProvider } from "@/lib/payments/connect";
import { requireSeller } from "@/lib/tenants/access";
import { percentText, renterShare, unlocksAt } from "@/lib/tenants/checkout/fees";
import { listShopOrders } from "@/lib/tenants/checkout/orders";
import { orderName } from "@/lib/tenants/checkout/rules";
import { getSetup, ordersVisible, refreshStripe } from "@/lib/tenants/checkout/setup";
import { listWithdrawals, loadFees, readWallets, type WithdrawalRow } from "@/lib/tenants/checkout/wallet";
import { stripePageAction } from "../checkout-actions";

export const metadata = { title: "Balance" };
const STATE: Record<WithdrawalRow["status"], { label: string; tone: "green" | "amber" | "red" }> = { requested: { label: "Being checked", tone: "amber" }, on_the_way: { label: "On its way", tone: "amber" }, paid: { label: "Arrived", tone: "green" }, failed: { label: "Didn't arrive", tone: "red" } };

export default async function SellerBalancePage() {
  const ctx = await requireSeller();
  if (!ctx) return null;
  const sql = getSql();
  if (!(await ordersVisible(sql, ctx.tenant.id))) notFound();
  const { provider } = connectProvider();
  let setup = await getSetup(sql, ctx.tenant.id);
  const account = provider && setup?.stripe_account_id && setup.stripe_test === provider.isTest ? setup.stripe_account_id : null;
  if (!account || !provider) {
    return (
      <>
        <PageTitle title="Balance" />
        <Panel><p className="text-sm text-ink-soft">Your earnings show up here once you sell with checkout. <Link href="/seller/checkout" className="font-semibold text-ink underline">Set up checkout</Link></p></Panel>
      </>
    );
  }
  if (!setup!.payouts_enabled) {
    await refreshStripe(sql, provider, account).catch((e) => logError("[stripe status]", e));
    setup = await getSetup(sql, ctx.tenant.id);
  }
  const [fees, wallets, orders, out, targets] = await Promise.all([
    loadFees(sql), readWallets(sql, ctx.tenant.id, account), listShopOrders(sql, ctx.tenant.id, "all", 60), listWithdrawals(sql, ctx.tenant.id),
    provider.getDestinations(account).catch((e) => { logError("[stripe accounts]", e); return []; }),
  ]);
  const currency = setup!.currency;
  const wallet = wallets.find((w) => w.currency === currency) ?? { currency, earned: 0, ready: 0, held: 0, nextUnlock: null, onTheWay: 0, withdrawn: 0 };
  const settled = await provider.getAvailable(account, currency, false).catch((e) => { logError("[stripe balance]", e); return null; });
  const money = (n: number) => fmtPrice(n, currency);
  const canTake = Math.max(0, Math.min(wallet.ready, settled ?? wallet.ready));
  const min = fees?.minWithdrawal[currency] ?? 0;
  const mine = targets.filter((d) => d.currency === currency).sort((a, b) => Number(b.isDefault) - Number(a.isDefault)).map((d) => ({ id: d.id, kind: d.kind, label: d.label, instant: d.instant && !!fees?.instant }));
  return (
    <>
      <PageTitle title="Balance" description="What you earned with checkout, after our commission. Withdraw it to your bank account or debit card." actions={<><a href="/api/seller/statement" className="btn-ghost px-5 py-2.5">Download statement (CSV)</a><RowAction action={stripePageAction} fields={{}} className="btn-ghost px-5 py-2.5"><BrandLogo id="stripe" className="mr-2" />My bank details at Stripe</RowAction></>} />
      {provider.isTest && <div className="mb-5"><Callout tone="warn" title="Test mode">These are test sales. No real money moves.</Callout></div>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Ready to withdraw" value={money(wallet.ready)} tone={wallet.ready > 0 ? "good" : "default"} />
        <StatCard label="Waiting" value={money(wallet.held)} hint={wallet.nextUnlock ? `More unlocks on ${fmtDay(wallet.nextUnlock)}` : wallet.held > 0 ? "Add tracking to your orders to unlock it" : "Unlocks after sending"} />
        <StatCard label="On its way to you" value={money(wallet.onTheWay)} />
        <StatCard label="Withdrawn so far" value={money(wallet.withdrawn)} />
      </div>
      {wallet.earned < wallet.onTheWay + wallet.withdrawn && <div className="mt-5"><Callout tone="warn" title={`${money(wallet.onTheWay + wallet.withdrawn - wallet.earned)} will be taken off your next sales`}>You refunded orders after withdrawing their money.</Callout></div>}

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Panel title="Your sales" pad={false}>
            {orders.length === 0 ? <p className="px-5 py-10 text-center text-sm text-ink-soft">No sales yet.</p> : (
              <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Your sales">
                <table className="w-full min-w-[35rem] text-sm">
                  <thead><tr className="text-left text-xs uppercase tracking-wider text-ink-soft"><th className="px-5 py-3 font-semibold">Order</th><th className="px-3 py-3 text-right font-semibold">Paid</th><th className="px-3 py-3 text-right font-semibold">Commission</th><th className="px-3 py-3 text-right font-semibold">Card costs</th><th className="px-3 py-3 text-right font-semibold">Yours</th><th className="px-5 py-3 font-semibold">Withdraw from</th></tr></thead>
                  <tbody>
                    {orders.filter((o) => o.paid_at && o.account_id === account).map((o) => {
                      const m = (n: number) => fmtPrice(n, o.currency);
                      const from = unlocksAt(o.paid_at!, o.hold_days);
                      const sent = o.status === "shipped" || o.status === "delivered";
                      return (
                        <tr key={o.id} className="border-t border-line">
                          <td className="px-5 py-3"><Link href={`/seller/orders/${o.id}`} className="font-mono font-semibold hover:underline">{orderName(o.number)}</Link><span className="block text-xs text-ink-soft">{fmtDay(o.paid_at)}</span></td>
                          <td className="px-3 py-3 text-right tabular-nums">{m(o.total)}{o.refunded_total > 0 && <span className="block text-xs text-red-700">−{m(o.refunded_total)} refunded</span>}</td>
                          <td className="px-3 py-3 text-right tabular-nums">−{m(o.commission - o.commission_returned)}<span className="block text-xs text-ink-soft">{percentText(o.commission_bps)}</span></td>
                          <td className="px-3 py-3 text-right tabular-nums">−{m(o.processing)}</td>
                          <td className="px-3 py-3 text-right font-semibold tabular-nums">{m(renterShare(o))}</td>
                          <td className="px-5 py-3">{o.status === "refunded" ? "Refunded" : o.review ? <Pill tone="red">On hold</Pill> : !sent ? <Pill tone="amber">Send it first</Pill> : from > new Date() ? fmtDay(from) : <Pill tone="green">Now</Pill>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
          {out.length > 0 && (
            <Panel title="Your withdrawals" pad={false}>
              <ul className="divide-y divide-line text-sm">
                {out.map((w) => (
                  <li key={w.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5">
                    <b className="w-24 tabular-nums">{fmtPrice(w.amount, w.currency)}</b>
                    <span className="min-w-0 flex-1 basis-44 text-ink-soft">{w.destination ?? "Your default account"}<span className="block text-xs">{fmtDay(w.created_at)}{w.automatic && ", sent automatically"}{w.status === "on_the_way" && w.arrives_at && `, expected ${fmtDay(w.arrives_at)}`}{w.failure && `. ${w.failure}`}</span></span>
                    <Pill tone={STATE[w.status].tone}>{STATE[w.status].label}</Pill>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
        <div className="space-y-6">
          <Panel title="Withdraw">
            {!setup!.payouts_enabled || mine.length === 0 ? (
              <div className="space-y-3 text-sm"><p className="text-ink-soft">Tell Stripe where to send your money: your bank account, or a debit card where Stripe supports it.</p><RowAction action={stripePageAction} fields={{}} className="btn-primary px-5 py-2.5">Add it at Stripe</RowAction></div>
            ) : canTake < Math.max(1, min) ? (
              <p className="text-sm text-ink-soft">{wallet.ready >= Math.max(1, min) ? "Stripe is still settling your payments. This takes a few days." : `You can withdraw from ${money(min)}. There is ${money(canTake)} ready now.`}</p>
            ) : (
              <>
                <WithdrawForm key={canTake} currency={currency} symbol={currency === "EUR" ? "€" : "$"} max={toDecimalString({ amount: canTake, currency })} min={toDecimalString({ amount: min, currency })} targets={mine} />
                {canTake < wallet.ready && <p className="mt-3 text-xs text-ink-soft">Stripe is still settling {money(wallet.ready - canTake)}. It follows in a few days.</p>}
              </>
            )}
          </Panel>
          <Callout title="How it works">
            {fees ? <>Money unlocks {fees.holdDays} days after the payment, once the order has been sent. </> : null}Stripe keeps it safe until you withdraw it. After a refund you get the matching part of our commission back; the card costs are not returned, because Stripe keeps them too.
          </Callout>
        </div>
      </div>
    </>
  );
}
