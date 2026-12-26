/** A renter's checkout: their Stripe account, seller details, delivery, and who may sell right now. Server only. */
import { getSetting } from "../../admin/services/settings";
import type { Db } from "../../db/client";
import type { ConnectProvider } from "../../payments/connect";
import type { CheckoutInput } from "../schema";
import { TenantError, type TenantRow } from "../service";
import { FEES_SETTING, parseFeeSettings, ratesAt } from "./fees";
import { missingSteps, type CheckoutSetup } from "./rules";

/** The super admin's switch for the whole mall (off until set). Nothing below runs, and no new table is read, while it is off. */
export const CHECKOUT_SETTING = "tenants.checkout";
export const checkoutAllowed = async (db: Db): Promise<boolean> => (await getSetting(db, CHECKOUT_SETTING)) === true;

/** "Every sale through the checkout": products then lose their outside Buy links. Only with real payments, so a test never closes a shop. */
export async function outsideLinksClosed(db: Db, provider: ConnectProvider | null): Promise<boolean> {
  return !!provider && !provider.isTest && (await checkoutAllowed(db)) && parseFeeSettings(await getSetting(db, FEES_SETTING))?.onlyCheckout === true;
}

/** The renter's Orders pages: while checkout is offered, and afterwards for as long as they have orders to finish. */
export async function ordersVisible(db: Db, tenantId: string): Promise<boolean> {
  const on = await getSetting(db, CHECKOUT_SETTING);
  if (on === null) return false; // never switched on: the tables may not even exist
  if (on === true) return true;
  return (await db`select 1 from public.tenant_orders where tenant_id = ${tenantId} and paid_at is not null limit 1`).length > 0;
}

export type SetupRow = CheckoutSetup & { tenant_id: string };

export async function getSetup(db: Db, tenantId: string): Promise<SetupRow | null> {
  const [row] = await db<SetupRow[]>`select * from public.tenant_checkout where tenant_id = ${tenantId}`;
  return row ?? null;
}

/** Seller details, delivery and returns. The Stripe account and the switch are left alone. */
export async function saveSetup(db: Db, tenantId: string, i: CheckoutInput): Promise<void> {
  await db`
    insert into public.tenant_checkout (tenant_id, currency, legal_name, address, country, registration, vat_id, support_email, ship_countries, ship_price, ship_free_from, ship_days_min, ship_days_max, returns_policy, accepted_terms_at)
    values (${tenantId}, ${i.currency}, ${i.legalName}, ${i.address}, ${i.country}, ${i.registration}, ${i.vatId}, ${i.supportEmail}, ${i.shipCountries}, ${i.shipPrice}, ${i.shipFreeFrom}, ${i.shipDaysMin}, ${i.shipDaysMax}, ${i.returnsPolicy}, now())
    on conflict (tenant_id) do update set currency = excluded.currency, legal_name = excluded.legal_name, address = excluded.address, country = excluded.country, registration = excluded.registration,
      vat_id = excluded.vat_id, support_email = excluded.support_email, ship_countries = excluded.ship_countries, ship_price = excluded.ship_price, ship_free_from = excluded.ship_free_from,
      ship_days_min = excluded.ship_days_min, ship_days_max = excluded.ship_days_max, returns_policy = excluded.returns_policy,
      accepted_terms_at = coalesce(public.tenant_checkout.accepted_terms_at, now()), updated_at = now()`;
}

/** Creates the renter's own Stripe account on first use, then returns a link to Stripe's sign-up form. */
export async function startStripe(db: Db, provider: ConnectProvider, tenant: TenantRow, o: { country: string; email: string | null; returnUrl: string; refreshUrl: string }): Promise<string> {
  const have = await getSetup(db, tenant.id);
  let account = have?.stripe_account_id && have.stripe_test === provider.isTest ? have.stripe_account_id : null;
  if (!account) {
    account = await provider.createAccount({ tenantId: tenant.id, email: o.email, country: o.country, website: tenant.website });
    await db`
      insert into public.tenant_checkout (tenant_id, stripe_account_id, stripe_test, currency) values (${tenant.id}, ${account}, ${provider.isTest}, ${o.country === "US" ? "USD" : "EUR"})
      on conflict (tenant_id) do update set stripe_account_id = excluded.stripe_account_id, stripe_test = excluded.stripe_test, charges_enabled = false, payouts_enabled = false, details_submitted = false, updated_at = now()`;
  }
  return provider.onboardingUrl(account, o);
}

/** Asks Stripe whether this account may take payments now. */
export async function refreshStripe(db: Db, provider: ConnectProvider, accountId: string): Promise<void> {
  const a = await provider.getAccount(accountId);
  await db`update public.tenant_checkout set charges_enabled = ${a.chargesEnabled}, payouts_enabled = ${a.payoutsEnabled}, details_submitted = ${a.detailsSubmitted}, updated_at = now()
           where stripe_account_id = ${accountId} and stripe_test = ${provider.isTest}`;
}

export async function setCheckoutEnabled(db: Db, tenantId: string, on: boolean, paymentsAreTest: boolean): Promise<void> {
  const fees = parseFeeSettings(await getSetting(db, FEES_SETTING));
  if (on && (!fees || missingSteps(await getSetup(db, tenantId), paymentsAreTest).length)) throw new TenantError("Finish the steps above first.");
  // Turning it on = agreeing to today's commission; kept as proof.
  if (on) await db`update public.tenant_checkout set enabled = true, accepted_fees = ${db.json(JSON.parse(JSON.stringify(ratesAt(fees!))))}, accepted_fees_at = now(), updated_at = now() where tenant_id = ${tenantId}`;
  else await db`update public.tenant_checkout set enabled = false, updated_at = now() where tenant_id = ${tenantId}`;
}

/** Of these renters, the ones whose shoppers can pay here now, with the currency they sell in. */
export async function openCheckouts(db: Db, tenantIds: readonly string[], paymentsAreTest: boolean): Promise<Map<string, "EUR" | "USD">> {
  if (!tenantIds.length || !(await checkoutAllowed(db)) || !parseFeeSettings(await getSetting(db, FEES_SETTING))) return new Map(); // no sale without clear rates
  const rows = await db<SetupRow[]>`select * from public.tenant_checkout where enabled and tenant_id in ${db([...tenantIds])}`;
  return new Map(rows.filter((r) => !missingSteps(r, paymentsAreTest).length).map((r) => [r.tenant_id, r.currency]));
}

// ───────────────────────────── sizes and colours ─────────────────────────────

export interface OptionRow {
  id: string;
  product_id: string;
  label: string;
  price: number;
  supplier_cost: number | null;
  available: boolean;
  sort: number;
}
export const MAX_OPTIONS = 60;
export interface OptionInput {
  label: string;
  price: number;
  cost: number | null;
  available: boolean;
}

export async function listOptions(db: Db, productIds: readonly string[]): Promise<OptionRow[]> {
  if (!productIds.length) return [];
  return db<OptionRow[]>`select * from public.tenant_product_options where product_id in ${db([...productIds])} order by product_id, sort, label`;
}

/** Replaces a product's options (same label = same option, so orders and links stay right). Shelf price = the lowest one. */
export async function saveOptions(db: Db, tenantId: string, productId: string, options: readonly OptionInput[]): Promise<void> {
  const [own] = await db<{ id: string }[]>`select id from public.tenant_products where id = ${productId} and tenant_id = ${tenantId} for update`;
  if (!own) throw new TenantError("That product no longer exists.");
  const labels = options.map((o) => o.label);
  if (new Set(labels).size !== labels.length) throw new TenantError("Two options have the same name.");
  if (labels.length) await db`delete from public.tenant_product_options where product_id = ${productId} and label not in ${db(labels)}`;
  else await db`delete from public.tenant_product_options where product_id = ${productId}`;
  for (const [sort, o] of options.entries()) {
    await db`insert into public.tenant_product_options (product_id, label, price, supplier_cost, available, sort) values (${productId}, ${o.label}, ${o.price}, ${o.cost}, ${o.available}, ${sort})
             on conflict (product_id, label) do update set price = excluded.price, supplier_cost = excluded.supplier_cost, available = excluded.available, sort = excluded.sort`;
  }
  const open = options.filter((o) => o.available);
  if (options.length) await db`update public.tenant_products set price = ${Math.min(...(open.length ? open : options).map((o) => o.price))}, updated_at = now() where id = ${productId}`;
}
