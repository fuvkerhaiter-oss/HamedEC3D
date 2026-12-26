import { notFound } from "next/navigation";
import Link from "@/components/SmartLink";
import { fmtDay, fmtPrice } from "@/features/rentals/format";
import { PageTitle, Panel, Pill } from "@/features/seller/ui";
import { getSql } from "@/lib/db/client";
import { requireSeller } from "@/lib/tenants/access";
import { countShopOrders, listShopOrders, orderProfit, ORDER_FILTERS, type OrderFilter } from "@/lib/tenants/checkout/orders";
import { orderName, STATUS_LABEL } from "@/lib/tenants/checkout/rules";
import { ordersVisible } from "@/lib/tenants/checkout/setup";
import { countryName } from "@/lib/storefront/supporters";
import { STATUS_TONE } from "./tone";

export const metadata = { title: "Orders" };
const TABS: [OrderFilter, string][] = [["todo", "To order"], ["ordered", "Ordered"], ["shipped", "On the way"], ["done", "Finished"], ["all", "All"]];

export default async function SellerOrdersPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const ctx = await requireSeller();
  if (!ctx) return null;
  const sql = getSql();
  if (!(await ordersVisible(sql, ctx.tenant.id))) notFound();
  const { show = "todo" } = await searchParams;
  const filter = (show in ORDER_FILTERS ? show : "todo") as OrderFilter;
  const [orders, counts] = await Promise.all([listShopOrders(sql, ctx.tenant.id, filter), countShopOrders(sql, ctx.tenant.id)]);
  return (
    <>
      <PageTitle title="Orders" description="Order each one from your supplier, then add the tracking number. Your customer gets an email." actions={counts.todo > 0 ? <a href="/api/seller/orders/export" className="btn-ghost px-5 py-2.5">Download orders to place (CSV)</a> : undefined} />
      <nav aria-label="Filter orders" className="mb-4 flex flex-wrap gap-2">
        {TABS.map(([k, label]) => (
          <Link key={k} href={`/seller/orders?show=${k}`} aria-current={k === filter ? "page" : undefined} className={`rounded-full px-4 py-2 text-sm font-semibold ring-1 transition ${k === filter ? "bg-ink text-white ring-ink" : "bg-white ring-line hover:bg-sand"}`}>{label} <span className="tabular-nums opacity-70">{counts[k]}</span></Link>
        ))}
      </nav>
      <Panel pad={false}>
        {orders.length === 0 ? <p className="px-5 py-12 text-center text-sm text-ink-soft">{filter === "todo" ? "Nothing to order right now." : "No orders here yet."}</p> : (
          <ul className="divide-y divide-line">
            {orders.map((o) => {
              const profit = orderProfit(o, o.items);
              return (
                <li key={o.id}>
                  <Link href={`/seller/orders/${o.id}`} className="flex flex-wrap items-center gap-x-5 gap-y-1 px-5 py-4 transition hover:bg-sand/50">
                    <span className="w-20 font-mono text-sm font-semibold">{orderName(o.number)}</span>
                    <span className="min-w-0 flex-1 basis-52"><span className="block truncate font-semibold">{o.items.map((i) => `${i.quantity} × ${i.title}${i.option_label ? ` (${i.option_label})` : ""}`).join(", ")}</span><span className="text-sm text-ink-soft">{o.customer_name ?? "Customer"}, {countryName(o.country)} · {fmtDay(o.paid_at ?? o.created_at)}</span></span>
                    <span className="flex gap-1.5">{o.is_test && <Pill>Test</Pill>}{o.review && <Pill tone="red">Needs a look</Pill>}<Pill tone={STATUS_TONE[o.status]}>{STATUS_LABEL[o.status]}</Pill></span>
                    <span className="w-28 text-right"><b className="block tabular-nums">{fmtPrice(o.total, o.currency)}</b>{profit !== null && <span className={`text-xs tabular-nums ${profit > 0 ? "text-brand-light" : "text-red-700"}`}>{fmtPrice(profit, o.currency)} profit</span>}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </>
  );
}
