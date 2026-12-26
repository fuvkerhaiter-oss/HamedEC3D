import { Check } from "lucide-react";
import { notFound } from "next/navigation";
import { BrandLogo, BrandName } from "@/components/Brand";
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
  const on = !!s?.enabled && !missing.length;
  const lease = ctx.leases[0];
  const price = (n: number | null | undefined) => (typeof n === "number" ? toDecimalString({ amount: n, currency: s?.currency ?? "EUR" }) : "");
  const done = (k: (typeof missing)[number]) => !missing.includes(k);
  return (
    <>
      <PageTitle title="Checkout" description="Let shoppers buy in your 3D shop without leaving for another store. They pay straight into your own Stripe account: we never hold your money and take nothing from your sales." />
      {provider.isTest && <div className="mb-5"><Callout tone="warn" title="Test mode">No real money moves yet. You can set everything up and place test orders.</Callout></div>}
      {stripe === "again" && <div className="mb-5"><Callout tone="warn">That Stripe page has expired. Press “Continue at Stripe” to open a new one.</Callout></div>}
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Panel title={<span className="flex items-center gap-3"><BrandLogo id="stripe" size={32} />1. Your Stripe account</span>} actions={done("stripe") ? <Pill tone="green">Ready</Pill> : connected ? <Pill tone="amber">Not finished</Pill> : undefined}>
            {done("stripe") ? <p className="text-sm text-ink-soft">Your account can take payments. Payouts, fees and receipts are in your <a href="https://dashboard.stripe.com" target="_blank" rel="noopener noreferrer" className="font-semibold text-ink underline"><BrandName id="stripe">Stripe dashboard</BrandName></a>.</p> : (
              <>
                <p className="mb-4 text-sm text-ink-soft">{connected ? (s?.details_submitted ? "Stripe is checking your details. This can take a day or two. Open Stripe to see if it needs anything else." : "Stripe still needs some details from you.") : "Stripe checks who you are and pays your sales to your bank account. It's free to open; Stripe takes its own fee per payment."}</p>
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
            <CheckoutSwitch on={on} ready={!missing.length} />
          </Panel>
          <Callout title="What changes">Products in your currency get a “Buy now” button that opens your checkout page here. Orders appear under Orders with the address and your supplier link.</Callout>
          <Callout title="What stays yours">You are the seller: delivery, returns, refunds, invoices and taxes. Keep your delivery times honest, because shoppers see them before they pay.</Callout>
        </div>
      </div>
    </>
  );
}
