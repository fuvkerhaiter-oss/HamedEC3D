import Link from "@/components/SmartLink";
import { BrandText } from "@/components/Brand";
import { Badge, Card, CsvLink, EmptyState, fmtDate, fmtMoney, Notice, PageHeader, Stat, Table } from "@/features/admin/ui";
import { requirePage } from "@/lib/admin/guard";
import { getSql } from "@/lib/db/client";
import { toDecimalString } from "@/lib/money";
import { connectProvider } from "@/lib/payments/connect";
import { percentText, ratesAt } from "@/lib/tenants/checkout/fees";
import { checkoutAllowed } from "@/lib/tenants/checkout/setup";
import { loadFees, readEarnings, type EarningsRow } from "@/lib/tenants/checkout/wallet";
import { CommissionForm } from "./CommissionForm";

export const metadata = { title: "Commission" };
export const dynamic = "force-dynamic";

const PERIODS = { month: "This month", last: "Last month", year: "This year", all: "All time" } as const;
type Period = keyof typeof PERIODS;
function range(p: Period, now: Date): [Date, Date] {
  const [y, m] = [now.getUTCFullYear(), now.getUTCMonth()];
  const at = (yy: number, mm: number) => new Date(Date.UTC(yy, mm, 1));
  return p === "month" ? [at(y, m), at(y, m + 1)] : p === "last" ? [at(y, m - 1), at(y, m)] : p === "year" ? [at(y, 0), at(y + 1, 0)] : [new Date(0), at(y + 1, 0)];
}

export default async function CommissionPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const session = await requirePage("analytics.view");
  const sql = getSql();
  const { show = "month" } = await searchParams;
  const period = (show in PERIODS ? show : "month") as Period;
  const { provider, reason } = connectProvider();
  const [fees, on, [t]] = await Promise.all([loadFees(sql), checkoutAllowed(sql), sql<{ ok: boolean }[]>`select to_regclass('public.tenant_withdrawals') is not null as ok`]);
  const isTest = provider?.isTest ?? false;
  const rows = t?.ok ? await readEarnings(sql, isTest, ...range(period, new Date())) : [];
  const sum = (k: "sales" | "commission" | "processing" | "orders", c: string) => rows.filter((r) => r.currency === c).reduce((s, r) => s + r[k], 0);
  const both = (k: "sales" | "commission" | "processing") => [...new Set(rows.map((r) => r.currency))].map((c) => fmtMoney(sum(k, c), c)).join(" · ") || fmtMoney(0, "EUR");
  const dec = (n: number) => toDecimalString({ amount: n, currency: "EUR" }).replace(/\.00$/, "");
  const now = fees && ratesAt(fees);
  const form = fees?.next ?? now; // an announced increase stays in the form, so saving other rules doesn't cancel it
  return (
    <>
      <PageHeader title="Commission" description="Your share of the sales in rented shops. Stripe moves it to your account with every payment." actions={rows.length ? <CsvLink href={`/api/admin/commission-export?show=${period}`}>Download (CSV)</CsvLink> : undefined} />
      {!t?.ok && <div className="mb-4"><Notice tone="warn" title="The database needs an update">Run docs/live-database-update.sql in the Supabase SQL editor.</Notice></div>}
      {t?.ok && !on && <div className="mb-4"><Notice tone="info" title="Checkout in rented shops is off">You earn commission once you turn it on in <Link href="/admin/rentals/tenants" className="underline">Shop tenants</Link>. You can set your rates now.{reason && <> <BrandText>{reason}</BrandText></>}</Notice></div>}
      {isTest && <div className="mb-4"><Notice tone="warn" title="Test mode">These are test sales. No real money moves.</Notice></div>}
      {fees?.next && <div className="mb-4"><Notice tone="info" title={`New rates from ${fmtDate(fees.next.from, false)}`}>Commission {percentText(fees.percentBps)} → {percentText(fees.next.percentBps)}, card costs {percentText(fees.processingBps)} → {percentText(fees.next.processingBps)}. Until then the old rates count.</Notice></div>}

      <nav aria-label="Period" className="mb-4 flex flex-wrap gap-2">
        {(Object.entries(PERIODS) as [Period, string][]).map(([k, label]) => <Link key={k} href={`/admin/commission?show=${k}`} aria-current={k === period ? "page" : undefined} className={`rounded-full px-4 py-2 text-sm font-semibold ring-1 ${k === period ? "bg-ink text-white ring-ink" : "bg-white ring-line hover:bg-sand"}`}>{label}</Link>)}
      </nav>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Your commission" value={both("commission")} hint="After refunds" />
        <Stat label="Sales in rented shops" value={both("sales")} hint={`${rows.reduce((s, r) => s + r.orders, 0)} orders, refunds taken off`} />
        <Stat label="Charged for card costs" value={both("processing")} hint="Stripe's card fees come out of this" />
        <Stat label="Your rate now" value={now ? percentText(now.percentBps) : "Not set"} tone={now ? "default" : "warn"} hint={now ? `+ ${percentText(now.processingBps)} and ${fmtMoney(now.processingFixed.EUR, "EUR")} card costs` : "Nobody can sell until you set it"} />
      </div>

      <Card className="mt-6" title="By shop" pad={false}>
        {rows.length === 0 ? <div className="p-5"><EmptyState title="No sales in this period">Sales with checkout in rented shops show up here.</EmptyState></div> : (
          <Table head={["Shop", "Orders", "Sales", "Commission", "Card costs"]}>
            {rows.map((r: EarningsRow) => (
              <tr key={`${r.tenant_id}${r.currency}`}>
                <td><Link href={`/admin/rentals/tenants/${r.tenant_id}`} className="font-semibold hover:underline">{r.brand}</Link>{isTest && <> <Badge tone="amber">test</Badge></>}</td>
                <td className="tabular-nums">{r.orders}</td><td className="tabular-nums">{fmtMoney(r.sales, r.currency)}</td><td className="font-semibold tabular-nums">{fmtMoney(r.commission, r.currency)}</td><td className="tabular-nums">{fmtMoney(r.processing, r.currency)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>

      {session.permissions.has("settings.manage") && (
        <Card className="mt-6" title="Rates and rules">
          <CommissionForm v={{ percent: form ? dec(form.percentBps) : "", processing: form ? dec(form.processingBps) : "1.5", fixedEur: form ? dec(form.processingFixed.EUR) : "0.25", fixedUsd: form ? dec(form.processingFixed.USD) : "0.30", holdDays: String(fees?.holdDays ?? 14), minEur: dec(fees?.minWithdrawal.EUR ?? 2000), minUsd: dec(fees?.minWithdrawal.USD ?? 2000), instant: fees?.instant ?? false, onlyCheckout: fees?.onlyCheckout ?? false }} />
          <ul className="mt-6 list-disc space-y-1 border-t border-line pl-5 pt-4 text-sm text-ink-soft">
            <li>Every order keeps the rates it was placed with.</li>
            <li>After a refund, the same part of your commission goes back to the renter. The card costs stay, because Stripe keeps its fee too.</li>
            <li>If a renter owes more than their balance holds, Stripe takes it from your account. The waiting time protects you: money only leaves once an order was sent and the time is over.</li>
            <li>Your commission is a service you sell to renters, so it needs invoices, and usually VAT. Ask your accountant.</li>
          </ul>
        </Card>
      )}
    </>
  );
}
