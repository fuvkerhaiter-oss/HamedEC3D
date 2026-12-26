import { notFound } from "next/navigation";
import { getSql } from "@/lib/db/client";
import { formatMoney } from "@/lib/money";
import { connectProvider } from "@/lib/payments/connect";
import { orderName } from "@/lib/tenants/checkout/rules";

export const dynamic = "force-dynamic";

/** DEVELOPMENT ONLY stand-in for a renter's Stripe payment page. Not a real payment. */
export default async function ShopPaymentSimulator({ searchParams }: { searchParams: Promise<{ session?: string }> }) {
  if (process.env.NODE_ENV === "production" || connectProvider().provider?.id !== "dev-simulator") notFound();
  const { session = "" } = await searchParams;
  const [o] = await getSql()<{ number: number; total: number; currency: "EUR" | "USD"; seller: { brand: string } }[]>`select number, total, currency, seller from public.tenant_orders where session_id = ${session}`;
  if (!o) notFound();
  return (
    <main className="flex min-h-dvh items-center justify-center bg-ink p-6 text-cream">
      <form action="/api/dev/shop-payment" method="post" className="w-full max-w-sm space-y-3 rounded-3xl bg-cream p-8 text-center text-ink">
        <p className="rounded-full bg-amber px-3 py-1 text-xs font-semibold uppercase tracking-wider">Development simulator · not a real payment</p>
        <h1 className="pt-3 font-display text-2xl">{orderName(o.number)} · {o.seller.brand}</h1>
        <p className="font-display text-4xl">{formatMoney({ amount: o.total, currency: o.currency })}</p>
        <input type="hidden" name="session" value={session} />
        <button name="outcome" value="pay" className="w-full rounded-full bg-ink py-3 font-semibold text-cream">Simulate successful payment</button>
        <button name="outcome" value="leave" className="w-full rounded-full border border-ink py-3 font-semibold">Simulate a closed payment page</button>
      </form>
    </main>
  );
}
