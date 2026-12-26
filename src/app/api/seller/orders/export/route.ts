/** Orders a renter still has to place, one line per product, for a supplier's bulk order sheet. */
import { toCsv } from "@/lib/csv";
import { getSql } from "@/lib/db/client";
import { toDecimalString } from "@/lib/money";
import { requireSeller } from "@/lib/tenants/access";
import { listShopOrders } from "@/lib/tenants/checkout/orders";
import { orderName } from "@/lib/tenants/checkout/rules";
import { ordersVisible } from "@/lib/tenants/checkout/setup";

export async function GET() {
  const ctx = await requireSeller();
  const sql = ctx && getSql();
  if (!sql || !(await ordersVisible(sql, ctx.tenant.id))) return new Response("Not found", { status: 404 });
  const orders = (await listShopOrders(sql, ctx.tenant.id, "todo", 500)).filter((o) => o.status === "paid");
  const csv = toCsv(
    ["order", "product", "option", "quantity", "supplier link", "supplier note", "name", "address", "address 2", "city", "postcode", "region", "country", "phone", "paid", "currency", "test order", "check first"],
    orders.flatMap((o) => o.items.map((i) => [orderName(o.number), i.title, i.option_label, i.quantity, i.supplier_url, i.supplier_note, o.ship_to?.name, o.ship_to?.line1, o.ship_to?.line2, o.ship_to?.city, o.ship_to?.postalCode, o.ship_to?.region, o.ship_to?.country, o.customer_phone, toDecimalString({ amount: i.unit_price * i.quantity, currency: o.currency }), o.currency, o.is_test ? "TEST" : "", o.review])),
  );
  return new Response(`\uFEFF${csv}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="orders-to-place.csv"', "Cache-Control": "private, no-store" } });
}
