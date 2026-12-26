/** Every order behind the commission figures, for the accountant. */
import { requireApi } from "@/lib/admin/guard";
import { toCsv } from "@/lib/csv";
import { toDecimalString } from "@/lib/money";
import { connectProvider } from "@/lib/payments/connect";
import { orderName } from "@/lib/tenants/checkout/rules";

export async function GET(req: Request) {
  const gate = await requireApi("analytics.view");
  if (gate instanceof Response) return gate;
  const show = new URL(req.url).searchParams.get("show") ?? "month";
  const now = new Date();
  const at = (m: number, y = now.getUTCFullYear()) => new Date(Date.UTC(y, m, 1));
  const m = now.getUTCMonth();
  const [from, to] = show === "last" ? [at(m - 1), at(m)] : show === "year" ? [at(0), at(12)] : show === "all" ? [new Date(0), at(12)] : [at(m), at(m + 1)];
  const rows = await gate.sql<{ number: number; brand: string; legal: string | null; vat: string | null; paid_at: Date; currency: "EUR" | "USD"; total: number; refunded_total: number; commission_bps: number; commission: number; commission_returned: number; processing: number; is_test: boolean }[]>`
    select o.number, t.brand_name as brand, o.seller->>'legalName' as legal, o.seller->>'vatId' as vat, o.paid_at, o.currency, o.total, o.refunded_total, o.commission_bps, o.commission, o.commission_returned, o.processing, o.is_test
      from public.tenant_orders o join public.tenant_accounts t on t.id = o.tenant_id
     where o.paid_at >= ${from} and o.paid_at < ${to} and o.is_test = ${connectProvider().provider?.isTest ?? false} order by o.paid_at`;
  const d = (n: number, currency: "EUR" | "USD") => toDecimalString({ amount: n, currency });
  const csv = toCsv(["order", "paid on", "shop", "legal name", "VAT number", "currency", "paid by shopper", "refunded", "commission %", "commission", "commission returned", "card costs", "test"],
    rows.map((r) => [orderName(r.number), r.paid_at.toISOString().slice(0, 10), r.brand, r.legal, r.vat, r.currency, d(r.total, r.currency), d(r.refunded_total, r.currency), String(r.commission_bps / 100), d(r.commission, r.currency), d(r.commission_returned, r.currency), d(r.processing, r.currency), r.is_test ? "TEST" : ""]));
  return new Response(`\uFEFF${csv}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="commission-${show}.csv"`, "Cache-Control": "private, no-store" } });
}
