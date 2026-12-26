import { Check } from "lucide-react";
import { notFound } from "next/navigation";
import { BrandLogo } from "@/components/Brand";
import Link from "@/components/SmartLink";
import { fmtDay, fmtPrice } from "@/features/rentals/format";
import { feesOf, percentText, ratesAt } from "@/lib/tenants/checkout/fees";
import { loadFees } from "@/lib/tenants/checkout/wallet";
import { CheckoutForm, CheckoutSwitch, ConnectStripe } from "@/features/seller/checkout-forms";
import { Callout, PageTitle, Panel, Pill } from "@/features/seller/ui";
import { getSql } from "@/lib/db/client";
import { logError } from "@/lib/log";
import { marketCountries } from "@/lib/markets";
import { toDecimalString } from "@/lib/money";
import { connectProvider } from "@/lib/payments/connect";
import { countryName, countryOptions } from "@/lib/storefront/supporters";
import { requireSeller } from "@/lib/tenants/access";
import { missingSteps } from "@/lib/tenants/checkout/rules";
import { checkoutAllowed, getSetup, refreshStripe } from "@/lib/tenants/checkout/setup";

export const metadata = { title: "Checkout" };

export default async function SellerCheckoutPage({ searchParams }: { searchParams: Promise<{ stripe?: string }> }) {
  const ctx = await requireSeller();
  if (!ctx) return null;
  const sql = getSql();
  const { provider } = connectProvider();
  if (!provider || !(await checkoutAllowed(sql))) notFound();
  const { stripe } = await searchParams;
  let s = await getSetup(sql, ctx.tenant.id);
  const connected = !!s?.stripe_account_id && s.stripe_test === provider.isTest;
  if (connected && !s!.charges_enabled) {
    // Back from Stripe, or still waiting for its approval: ask Stripe itself.
    await refreshStripe(sql, provider, s!.stripe_account_id!).catch((e) => logError("[stripe status]", e));
    s = await getSetup(sql, ctx.tenant.id);
  }
  const missing = missingSteps(s, provider.isTest);
  const fees = await loadFees(sql);
  const rates = fees && ratesAt(fees);
  const cur = s?.currency ?? "EUR";
  const example = rates && feesOf(5000, cur, rates);
  const on = !!s?.enabled && !missing.length && !!rates;
  const lease = ctx.leases[0];
  const price = (n: number | null | undefined) => (typeof n === "number" ? toDecimalString({ amount: n, currency: s?.currency ?? "EUR" }) : "");
  const done = (k: (typeof missing)[number]) => !missing.includes(k);
  return (
    <>
      <PageTitle title="Checkout" description="Let shoppers buy in your 3D shop without leaving for another store. They pay on your own Stripe account. We take a commission on each sale; the rest is yours to withdraw." />
      {provider.isTest && <div className="mb-5"><Callout tone="warn" title="Test mode">No real money moves yet. You can set everything up and place test orders.</Callout></div>}
      {stripe === "again" && <div className="mb-5"><Callout tone="warn">That Stripe page has expired. Press “Continue at Stripe” to open a new one.</Callout></div>}
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Panel title={<span className="flex items-center gap-3"><BrandLogo id="stripe" size={32} />1. Your Stripe account</span>} actions={done("stripe") ? <Pill tone="green">Ready</Pill> : connected ? <Pill tone="amber">Not finished</Pill> : undefined}>
            {done("stripe") ? <p className="text-sm text-ink-soft">Your account can take payments. See what you earned and withdraw it under <Link href="/seller/balance" className="font-semibold text-ink underline">Balance</Link>.</p> : (
              <>
                <p className="mb-4 text-sm text-ink-soft">{connected ? (s?.details_submitted ? "Stripe is checking your details. This can take a day or two. Open Stripe to see if it needs anything else." : "Stripe still needs some details from you.") : "Stripe checks who you are and pays your sales to your bank account. It's free to open."}</p>
                <ConnectStripe started={connected} country={s?.country ?? lease?.country ?? "FR"} countries={countryOptions()} />
              </>
            )}
          </Panel>
          <Panel title="2. Seller, delivery and returns" actions={done("seller") && done("delivery") ? <Pill tone="green">Ready</Pill> : undefined}>
            <CheckoutForm
              allCountries={countryOptions()}
              shipTo={marketCountries().map(({ country }) => ({ code: country, name: countryName(country) })).sort((a, b) => a.name.localeCompare(b.name))}
              v={{
                currency: s?.currency ?? (lease?.currency === "USD" ? "USD" : "EUR"), legalName: s?.legal_name ?? lease?.company_name ?? "", address: s?.address ?? "", country: s?.country ?? lease?.country ?? "FR", registration: s?.registration ?? "",
                vatId: s?.vat_id ?? lease?.vat_id ?? "", supportEmail: s?.support_email ?? ctx.tenant.contact_email ?? "", shipCountries: s?.ship_countries ?? [], shipPrice: s?.legal_name ? price(s.ship_price) : "", shipFreeFrom: price(s?.ship_free_from),
                shipDaysMin: String(s?.ship_days_min ?? ""), shipDaysMax: String(s?.ship_days_max ?? ""), returnsPolicy: s?.returns_policy ?? "", terms: !!s?.accepted_terms_at,
              }}
            />
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel title={on ? "Checkout is on" : "3. Turn it on"}>
            <ul className="mb-4 space-y-2 text-sm">
              {([["stripe", "Stripe account"], ["seller", "Seller details"], ["delivery", "Delivery and returns"]] as const).map(([k, label]) => (
                <li key={k} className="flex items-center gap-2.5"><span className={`flex h-5 w-5 items-center justify-center rounded-full ${done(k) ? "bg-brand-light text-white" : "bg-sand ring-1 ring-line"}`}>{done(k) && <Check aria-hidden className="h-3.5 w-3.5" />}</span>{label}<span className="sr-only">{done(k) ? "done" : "still open"}</span></li>
              ))}
            </ul>
            {rates && (
              <div className="mb-4 rounded-xl bg-sand/60 p-4 text-sm ring-1 ring-line">
                <p className="font-semibold">What a sale costs you</p>
                <dl className="mt-2 space-y-1">
                  <div className="flex justify-between gap-3"><dt className="text-ink-soft">Our commission</dt><dd>{percentText(rates.percentBps)}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-ink-soft">Card costs</dt><dd>{percentText(rates.processingBps)} + {fmtPrice(rates.processingFixed[cur], cur)}</dd></div>
                  <div className="flex justify-between gap-3 border-t border-line pt-1"><dt className="text-ink-soft">On {fmtPrice(5000, cur)} you get</dt><dd className="font-semibold">{fmtPrice(5000 - example!.commission - example!.processing, cur)}</dd></div>
                </dl>
                <p className="mt-2 text-xs text-ink-soft">Of everything the customer pays, delivery included. You can withdraw it {fees!.holdDays} days after the payment, once the order is sent. We tell you 15 days before the rates go up.</p>
              </div>
            )}
            {fees?.next && <div className="mb-4"><Callout tone="warn" title={`New rates from ${fmtDay(fees.next.from)}`}>Commission {percentText(fees.next.percentBps)}, card costs {percentText(fees.next.processingBps)} + {fmtPrice(fees.next.processingFixed[cur], cur)}. Orders placed before keep the old rates.</Callout></div>}
            {!on && !missing.length && rates && <p className="mb-3 text-xs text-ink-soft">By turning it on you accept these rates.</p>}
            <CheckoutSwitch on={on} ready={!missing.length && !!rates} />
          </Panel>
          <Callout title="What changes">Products in your currency get a “Buy now” button that opens your checkout page here. Orders appear under Orders with the address and your supplier link.</Callout>
          <Callout title="What stays yours">You are the seller: delivery, returns, refunds, invoices to your customers and taxes. Keep your delivery times honest, because shoppers see them before they pay.</Callout>
        </div>
      </div>
    </>
  );
}
