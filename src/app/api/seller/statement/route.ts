/** A renter's statement: every sale with commission and costs, and every withdrawal. */
import { toCsv } from "@/lib/csv";
import { getSql } from "@/lib/db/client";
import { toDecimalString } from "@/lib/money";
import { requireSeller } from "@/lib/tenants/access";
import { renterShare } from "@/lib/tenants/checkout/fees";
import { listShopOrders } from "@/lib/tenants/checkout/orders";
import { orderName } from "@/lib/tenants/checkout/rules";
import { ordersVisible } from "@/lib/tenants/checkout/setup";
import { listWithdrawals } from "@/lib/tenants/checkout/wallet";

export async function GET() {
  const ctx = await requireSeller();
  const sql = ctx && getSql();
  if (!sql || !(await ordersVisible(sql, ctx.tenant.id))) return new Response("Not found", { status: 404 });
  const [orders, out] = await Promise.all([listShopOrders(sql, ctx.tenant.id, "all", 5000), listWithdrawals(sql, ctx.tenant.id, 5000)]);
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const rows = [
    ...orders.filter((o) => o.paid_at).map((o) => {
      const d = (n: number) => toDecimalString({ amount: n, currency: o.currency });
      return { at: o.paid_at!, row: [day(o.paid_at!), "sale", orderName(o.number), o.currency, d(o.total), d(o.refunded_total), String(o.commission_bps / 100), d(o.commission - o.commission_returned), d(o.processing), d(renterShare(o)), o.is_test ? "TEST" : ""] };
    }),
    ...out.filter((w) => w.status !== "failed").map((w) => ({ at: w.created_at, row: [day(w.created_at), "withdrawal", w.destination ?? "", w.currency, "", "", "", "", "", toDecimalString({ amount: -w.amount, currency: w.currency }), w.is_test ? "TEST" : ""] })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
  const csv = toCsv(["date", "type", "reference", "currency", "paid by customer", "refunded", "commission %", "commission", "card costs", "your balance changes by", "test"], rows.map((r) => r.row));
  return new Response(`\uFEFF${csv}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="statement.csv"', "Cache-Control": "private, no-store" } });
}
