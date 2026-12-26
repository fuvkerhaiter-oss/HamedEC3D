"use server";
/** Shop renters: their checkout (Stripe account, seller details, delivery), product options and orders. */
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { bool, optStr } from "@/lib/admin/form";
import { expirePublicData, SHOPS_TAG } from "@/lib/cache/public-data";
import type { Sql } from "@/lib/db/client";
import { flushEmailOutbox, publicSiteUrl } from "@/lib/email/outbox";
import { logError } from "@/lib/log";
import { inTx } from "@/lib/db/client";
import { connectProvider } from "@/lib/payments/connect";
import { sellerAction } from "@/lib/tenants/access";
import { addTracking, markDelivered, markOrdered, refundShopOrder } from "@/lib/tenants/checkout/orders";
import { withdraw } from "@/lib/tenants/checkout/wallet";
import { checkoutAllowed, getSetup, saveOptions, saveSetup, setCheckoutEnabled, startStripe } from "@/lib/tenants/checkout/setup";
import { CheckoutInput, OptionsInput, TrackingInput } from "@/lib/tenants/schema";
import { TenantError } from "@/lib/tenants/service";
import { parsePrice } from "@/lib/tenants/import/item";

const id = z.string().regex(/^[0-9a-f-]{36}$/, "Invalid id");

async function payments(sql: Sql) {
  const { provider } = connectProvider();
  if (!provider || !(await checkoutAllowed(sql))) throw new TenantError("Checkout isn't available at the moment.");
  return provider;
}
function refreshShop() {
  expirePublicData(SHOPS_TAG);
  revalidatePath("/store");
  revalidatePath("/seller", "layout");
}
const sendMail = (sql: Sql) => after(() => flushEmailOutbox(sql).catch((e) => logError("email flush failed", e)));

export const connectStripeAction = sellerAction(z.object({ country: z.string().regex(/^[A-Z]{2}$/, "Choose a country") }), async ({ country }, { sql, tenant }) => {
  const provider = await payments(sql);
  const page = `${publicSiteUrl()}/seller/checkout`;
  let url: string;
  try {
    url = await startStripe(sql, provider, tenant, { country, email: tenant.contact_email, returnUrl: `${page}?stripe=back`, refreshUrl: `${page}?stripe=again` });
  } catch (e) {
    logError("[connect stripe]", e);
    return { ok: false, error: "Stripe couldn't open an account. It doesn't support businesses in every country: check yours at stripe.com/global. Otherwise try again, or tell the WEGO SHIIIP team." };
  }
  redirect(url);
});

export const saveCheckoutAction = sellerAction(CheckoutInput, async (input, { sql, tenant }) => {
  await payments(sql);
  await saveSetup(sql, tenant.id, input);
  refreshShop();
  return { ok: true, message: "Saved." };
});

export const checkoutSwitchAction = sellerAction(z.object({ on: bool }), async ({ on }, { sql, tenant }) => {
  const provider = await payments(sql);
  await setCheckoutEnabled(sql, tenant.id, on, provider.isTest);
  refreshShop();
  return { ok: true, message: on ? "Checkout is on: shoppers can pay in your shop." : "Checkout is off. Your products use their own links again." };
});

export const saveOptionsAction = sellerAction(z.object({ id, options: OptionsInput }), async ({ id, options }, { sql, tenant }) => {
  await payments(sql);
  await inTx(sql, (tx) => saveOptions(tx, tenant.id, id, options));
  refreshShop();
  return { ok: true, message: options.length ? "Options saved. The shelf shows the lowest price." : "Options removed." };
});

export const withdrawAction = sellerAction(
  z.object({ amount: z.string().transform((v, ctx) => parsePrice(v) || (ctx.addIssue({ code: "custom", message: "Enter an amount like 50 or 24.90" }), z.NEVER)), currency: z.enum(["EUR", "USD"]), destination: z.string().max(100).optional(), method: z.enum(["standard", "instant"]).default("standard") }),
  async ({ amount, currency, destination, method }, { sql, tenant }) => {
    const { provider } = connectProvider();
    if (!provider) throw new TenantError("Withdrawals aren't available right now.");
    const r = await withdraw(sql, provider, tenant.id, { amount, currency, method, destinationId: destination ?? null });
    revalidatePath("/seller", "layout");
    return { ok: true, message: r === "sent" ? "On its way. We'll email you if anything goes wrong." : "Stripe hasn't answered yet. We keep checking; you don't need to do it again." };
  },
);

/** Opens the renter's own page at Stripe: bank account, debit card, receipts, tax forms. */
export const stripePageAction = sellerAction(z.object({}), async (_i, { sql, tenant }) => {
  const { provider } = connectProvider();
  const setup = await getSetup(sql, tenant.id);
  if (!provider || !setup?.stripe_account_id || setup.stripe_test !== provider.isTest) throw new TenantError("Connect your Stripe account first.");
  let url: string;
  try {
    const page = `${publicSiteUrl()}/seller/balance`;
    url = setup.details_submitted ? await provider.dashboardUrl(setup.stripe_account_id) : await provider.onboardingUrl(setup.stripe_account_id, { returnUrl: page, refreshUrl: page });
  } catch (e) {
    logError("[stripe page]", e);
    return { ok: false, error: "Stripe couldn't be opened. Please try again." };
  }
  redirect(url);
});

export const orderedAction = sellerAction(z.object({ id, supplierRef: optStr(120) }), async ({ id, supplierRef }, { sql, tenant }) => {
  await markOrdered(sql, tenant.id, id, supplierRef);
  revalidatePath("/seller", "layout");
  return { ok: true, message: "Saved." };
});

export const trackingAction = sellerAction(TrackingInput.extend({ id }), async ({ id, carrier, number, url }, { sql, tenant }) => {
  await addTracking(sql, tenant.id, id, { carrier, number, url });
  sendMail(sql);
  revalidatePath("/seller", "layout");
  return { ok: true, message: "Saved. Your customer can follow the parcel." };
});

export const deliveredAction = sellerAction(z.object({ id }), async ({ id }, { sql, tenant }) => {
  await markDelivered(sql, tenant.id, id);
  revalidatePath("/seller", "layout");
  return { ok: true };
});

export const refundAction = sellerAction(
  z.object({ id, amount: z.string().transform((v, ctx) => {
    const n = parsePrice(v);
    if (n) return n;
    ctx.addIssue({ code: "custom", message: "Enter an amount like 24.90" });
    return z.NEVER;
  }) }),
  async ({ id, amount }, { sql, tenant }) => {
    const { provider } = connectProvider();
    if (!provider) throw new TenantError("Refunds aren't available right now. Please contact us.");
    await refundShopOrder(sql, provider, tenant.id, id, amount);
    sendMail(sql);
    revalidatePath("/seller", "layout");
    return { ok: true, message: "Refunded. Your customer gets an email." };
  },
);
