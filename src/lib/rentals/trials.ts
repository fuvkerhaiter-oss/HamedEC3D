/**
 * Free trials for shop rentals, database side. Flow: booking form → lease `pending_payment` + hosted card check
 * (TRIAL_HOLD authorised, never captured) → verified webhook → the hold is released, a subscription with a 7-day
 * trial starts and the shop opens → the first rent is taken when the trial ends, then every month/year.
 *
 * Dates: `renews_at` = end of the trial/paid period; `ends_at` = when the shop closes: renews_at + a few days of
 * grace while it renews, or exactly renews_at once the tenant cancelled. Only a paid invoice moves them forward.
 */
import { inTx, type Db } from "../db/client";
import { notify } from "../admin/services/notifications";
import { leaseUrl } from "../checkout/order-link";
import { button, detailRows, note, renderEmail } from "../email/layout";
import { publicSiteUrl } from "../email/outbox";
import { getEmailProvider } from "../email/provider";
import { logError } from "../log";
import { formatMoney } from "../money";
import { getPaymentProvider } from "../payments/registry";
import type { PaymentEvent, PaymentProvider, TrialBilling } from "../payments/types";
import type { WebhookResult } from "../payments/webhook";
import { canActivate } from "./availability";
import { rentalPlan } from "./pricing";
import { day, LEASE_REF_PREFIX, liveLeases, lockShop, RentalError, shopLabel, toLite, trialUsed, type LeaseRow } from "./service";
import { addDays, billingInterval, RENEWAL_GRACE_DAYS, TRIAL_DAYS, trialEnd } from "./trial";

type GetProvider = (id: string) => PaymentProvider | null;

const rent = (l: LeaseRow) => `${formatMoney({ amount: l.amount, currency: l.currency })} per ${billingInterval(l.plan)}`;
const label = (l: LeaseRow) => `WEGO SHIIIP ${shopLabel(l.shop_id)} rental · ${rentalPlan(l.plan).name} · ${l.reference}`;

function billingOf(l: LeaseRow, getProvider: GetProvider): TrialBilling {
  const trials = l.provider ? getProvider(l.provider)?.trials : undefined;
  if (!trials) throw new RentalError("Payments are not available right now. Please try again later.");
  return trials;
}

// ───────────────────────── webhook ─────────────────────────

/** hold.authorized and subscription.* events. Runs inside the webhook transaction; a thrown error = provider retries. */
export async function handleTrialEvent(db: Db, provider: PaymentProvider, event: PaymentEvent, leaseId: string | null): Promise<WebhookResult> {
  const trials = provider.trials;
  if (!trials) return { status: "ignored", reason: "Provider has no trials" };
  const [l] = leaseId
    ? await db<LeaseRow[]>`select * from public.shop_leases where id = ${leaseId} for update`
    : await db<LeaseRow[]>`select * from public.shop_leases where provider = ${provider.id} and provider_subscription_id = ${event.subscriptionId ?? ""} for update`;
  if (!l) {
    // Other products on the same Stripe account can have subscriptions too: only ours carry a lease reference.
    if (event.type === "hold.authorized") await trials.releaseHold(event.providerPaymentId);
    return { status: "ignored", reason: "Unknown rental" };
  }
  if (event.type === "hold.authorized") return openTrial(db, trials, l, event);
  if (!event.subscriptionId || event.subscriptionId !== l.provider_subscription_id) return { status: "ignored", reason: "Not this rental's subscription" };
  if (event.type === "subscription.paid") return recordRent(db, trials, l, event, provider.id);
  if (event.type === "subscription.payment_failed") return rentFailed(db, l, event);
  return syncSubscription(db, trials, l);
}

const result = (l: LeaseRow, leaseStatus: string, changed: boolean): WebhookResult => ({ status: "rental", leaseId: l.id, leaseStatus, changed });

async function openTrial(db: Db, trials: TrialBilling, l: LeaseRow, event: PaymentEvent): Promise<WebhookResult> {
  if (l.status === "active") return result(l, l.status, false);
  const hold = await trials.getHold(event.providerPaymentId);
  if (hold.status === "released") return result(l, l.status, false);

  await lockShop(db, l.shop_id);
  const free = canActivate(toLite(l), await liveLeases(db, l.shop_id), new Date(), false);
  const refusal =
    hold.status !== "authorized" || !l.hold_amount || hold.amount.amount !== l.hold_amount || hold.amount.currency !== l.currency || !hold.customerId || !hold.paymentMethodId
      ? "The card check did not match the booking"
      : !free
        ? `${shopLabel(l.shop_id)} was taken meanwhile`
        : (await trialUsed(db, l, l.id))
          ? "The free trial was already used"
          : null;
  if (refusal) {
    await trials.releaseHold(event.providerPaymentId);
    await db`update public.shop_leases set status = 'cancelled', hold_payment_id = ${event.providerPaymentId}, cancelled_at = now(), cancel_reason = ${refusal}, updated_at = now() where id = ${l.id}`;
    await email(db, l, "shop_trial_refused", `trial-refused:${l.id}`, {
      subject: `Your shop trial didn't start (${l.reference})`, eyebrow: "Trial not started", heading: "Your trial didn't start",
      paragraphs: [`${refusal}. You have not been charged, and the temporary hold on your card is released.`, "You can pick another shop or book without a trial on our rental page, or reply to this email and we'll help."],
    });
    return result(l, "cancelled", true);
  }

  // From the event, not the clock: a retried delivery must repeat exactly the same request (idempotency).
  const ends = trialEnd(new Date(event.occurredAt));
  const sub = await trials.startSubscription({
    orderId: `${LEASE_REF_PREFIX}${l.id}`, customerId: hold.customerId!, paymentMethodId: hold.paymentMethodId!,
    amount: { amount: l.amount, currency: l.currency }, interval: billingInterval(l.plan), trialEnd: ends, label: label(l), idempotencyKey: `lease-trial:${l.id}`,
  });
  await trials.releaseHold(event.providerPaymentId);
  const [u] = await db<LeaseRow[]>`
    update public.shop_leases set status = 'active', hold_payment_id = ${event.providerPaymentId}, provider_customer_id = ${hold.customerId}, provider_subscription_id = ${sub.id},
           starts_at = now(), trial_ends_at = ${ends}, renews_at = ${ends}, ends_at = ${addDays(ends, RENEWAL_GRACE_DAYS)}, cancelled_at = null, cancel_reason = null, updated_at = now()
     where id = ${l.id} returning *`;
  await email(db, u!, "shop_trial_started", `trial-started:${l.id}`, {
    subject: `Your ${TRIAL_DAYS}-day free trial has started: ${shopLabel(l.shop_id)} (${l.reference})`, eyebrow: "Free trial started", heading: `Welcome to the 3D store, ${l.brand_name}!`,
    paragraphs: [
      `${shopLabel(l.shop_id)} is yours. You pay nothing until ${day(ends)}.`,
      `On ${day(ends)} we charge ${rent(l)} to your card, and it renews automatically until you cancel. Cancel on your rental page before that date and you pay nothing.`,
      `The temporary hold of ${formatMoney({ amount: l.hold_amount!, currency: l.currency })} on your card is released. Your bank may take a few days to show it.`,
      `Next step: sign in at ${publicSiteUrl()}/seller with this email address. Import your products from Shopify or a file, or add them by hand, then open your shop. Prefer our help? Reply to this email with your logo and products.`,
      "We check every brand before its name goes on the sign, usually within 2 business days.",
    ],
    rows: [{ label: "Booking", value: l.reference }, { label: "Shop", value: shopLabel(l.shop_id) }, { label: "Plan", value: rentalPlan(l.plan).name }, { label: "Today", value: formatMoney({ amount: 0, currency: l.currency }) }, { label: "First payment", value: `${formatMoney({ amount: l.amount, currency: l.currency })} on ${day(ends)}` }],
    action: "Manage or cancel my trial",
  });
  await notify(db, {
    kind: "rental_paid", severity: "info", title: `New free trial: ${shopLabel(l.shop_id)} · ${l.brand_name}`,
    body: `${rentalPlan(l.plan).name}, first payment ${formatMoney({ amount: l.amount, currency: l.currency })} on ${ends.toISOString().slice(0, 10)}. Approve the brand name for the 3D sign and contact them about their branding.`,
    link: "/admin/rentals", dedupeKey: `rental-trial:${l.id}`,
  });
  return result(l, "active", true);
}

async function recordRent(db: Db, trials: TrialBilling, l: LeaseRow, event: PaymentEvent, providerId: string): Promise<WebhookResult> {
  // Same rule as every payment: believe the provider's own records, not the event.
  const [inv, sub] = await Promise.all([trials.getInvoice(event.invoiceId!), trials.getSubscription(l.provider_subscription_id!)]);
  if (!inv.paid) throw new Error(`Invoice ${event.invoiceId} is not paid at ${providerId}`);
  const rows = await db`
    insert into public.shop_lease_payments (lease_id, provider, provider_invoice_id, provider_payment_id, amount, currency, period_end)
    values (${l.id}, ${providerId}, ${event.invoiceId!}, ${inv.paymentId}, ${inv.amount.amount}, ${inv.amount.currency}, ${sub.currentPeriodEnd})
    on conflict (provider, provider_invoice_id) do nothing returning id`;
  if (!rows.length) return result(l, l.status, false);

  const paid = formatMoney(inv.amount);
  if (inv.amount.amount !== l.amount || inv.amount.currency !== l.currency) {
    await review(db, l, `Rental ${l.reference}: rent amount differs`, `Received ${paid}, the rent is ${rent(l)}. Check it at ${providerId}.`, `rental-mismatch:${event.invoiceId}`);
  }
  await lockShop(db, l.shop_id);
  if (l.status !== "active" || !canActivate(toLite(l), await liveLeases(db, l.shop_id), new Date(), false)) {
    await review(db, l, `Rental ${l.reference}: rent paid for a closed shop`, `${l.brand_name} (${l.email}) paid ${paid} after ${shopLabel(l.shop_id)} was closed or rented to someone else. Refund it at ${providerId}.`, `rental-late-rent:${event.invoiceId}`);
    return result(l, l.status, false);
  }
  const end = sub.currentPeriodEnd;
  await db`update public.shop_leases set paid_at = coalesce(paid_at, now()), provider_payment_id = coalesce(${inv.paymentId}, provider_payment_id),
             renews_at = ${end}, ends_at = ${l.cancel_at_period_end ? end : addDays(end, RENEWAL_GRACE_DAYS)}, updated_at = now() where id = ${l.id}`;
  await notify(db, {
    kind: "rental_paid", severity: "info", title: `Rent paid: ${shopLabel(l.shop_id)} · ${l.brand_name}`, body: `${paid}, next payment ${end.toISOString().slice(0, 10)}.`,
    link: "/admin/rentals", dedupeKey: `rental-rent:${event.invoiceId}`,
  });
  return result(l, "active", true);
}

async function rentFailed(db: Db, l: LeaseRow, event: PaymentEvent): Promise<WebhookResult> {
  if (l.status !== "active") return result(l, l.status, false);
  await email(db, l, "shop_rent_failed", `rent-failed:${event.invoiceId}`, {
    subject: `We couldn't charge your card for ${shopLabel(l.shop_id)} (${l.reference})`, eyebrow: "Payment problem", heading: "Your payment didn't go through",
    paragraphs: [`We tried to charge ${rent(l)} for ${shopLabel(l.shop_id)}, and your bank refused it.`, `Please update your card on your rental page. If the rent isn't paid by ${day(l.ends_at)}, your shop closes.`],
    action: "Update my card",
  });
  await notify(db, { kind: "rental_review", severity: "warning", title: `Rent not paid: ${shopLabel(l.shop_id)} · ${l.brand_name}`, body: `The card was refused. The tenant was emailed; the shop closes on ${day(l.ends_at)} if it stays unpaid.`, link: "/admin/rentals", dedupeKey: `rental-rent-failed:${event.invoiceId}` });
  return result(l, l.status, false);
}

/** Cancelled / resumed / ended at the provider (its customer page, its retry rules, or our own calls). */
async function syncSubscription(db: Db, trials: TrialBilling, l: LeaseRow): Promise<WebhookResult> {
  if (l.status !== "active") return result(l, l.status, false);
  const s = await trials.getSubscription(l.provider_subscription_id!);
  if (s.status === "ended") {
    await closeLease(db, l, "The subscription ended");
    return result(l, "cancelled", true);
  }
  if (s.cancelAtPeriodEnd === l.cancel_at_period_end) return result(l, l.status, false);
  await setCancelling(db, l, s.cancelAtPeriodEnd);
  return result(l, l.status, true);
}

const closeLease = (db: Db, l: LeaseRow, reason: string) =>
  db`update public.shop_leases set status = 'cancelled', cancelled_at = now(), cancel_reason = ${reason}, ends_at = least(ends_at, now()), updated_at = now() where id = ${l.id}`;

/** Uses our own renews_at: the provider's period can already be the next, still unpaid one. */
async function setCancelling(db: Db, l: LeaseRow, cancel: boolean): Promise<void> {
  if (!l.renews_at) return;
  await db`update public.shop_leases set cancel_at_period_end = ${cancel}, ends_at = ${cancel ? l.renews_at : addDays(l.renews_at, RENEWAL_GRACE_DAYS)}, updated_at = now() where id = ${l.id}`;
}

// ───────────────────────── tenant ─────────────────────────

/** Tenant stops (or restarts) the automatic renewal. The shop stays open until the end of the trial or paid period. */
export async function setTrialCancelled(db: Db, leaseId: string, cancel: boolean, getProvider: GetProvider = getPaymentProvider): Promise<LeaseRow> {
  return inTx(db, async (tx) => {
    const [l] = await tx<LeaseRow[]>`select * from public.shop_leases where id = ${leaseId} for update`;
    if (!l?.provider_subscription_id || l.status !== "active" || !l.renews_at || l.renews_at <= new Date()) throw new RentalError("This rental can't be changed any more. Please contact us.");
    if (l.cancel_at_period_end !== cancel) {
      await billingOf(l, getProvider).setCancelAtPeriodEnd(l.provider_subscription_id, cancel);
      await setCancelling(tx, l, cancel);
      if (cancel) {
        await email(tx, l, "shop_rental_cancelled", `trial-cancelled:${l.id}:${Date.now()}`, {
          subject: `Cancelled: ${shopLabel(l.shop_id)} (${l.reference})`, eyebrow: "Cancelled", heading: "Your cancellation is confirmed",
          paragraphs: [`We won't charge your card again. ${shopLabel(l.shop_id)} stays open until ${day(l.renews_at)}.`, "Changed your mind? You can restart it on your rental page before that date."],
          action: "Open my rental page",
        });
      }
    }
    return { ...l, cancel_at_period_end: cancel, ends_at: cancel ? l.renews_at : addDays(l.renews_at, RENEWAL_GRACE_DAYS) };
  });
}

export async function cardUpdateUrl(l: LeaseRow, returnUrl: string, getProvider: GetProvider = getPaymentProvider): Promise<string> {
  if (!l.provider_customer_id) throw new RentalError("This rental has no saved card.");
  return billingOf(l, getProvider).billingPortalUrl(l.provider_customer_id, returnUrl);
}

// ───────────────────────── daily cron ─────────────────────────

/** Tells tenants 2–3 days ahead that the trial ends and the card will be charged. Once per lease. */
export async function queueTrialReminders(db: Db): Promise<number> {
  const due = await db<LeaseRow[]>`
    select * from public.shop_leases where status = 'active' and not cancel_at_period_end and paid_at is null and trial_ends_at > now() and trial_ends_at < now() + interval '3 days'`;
  let queued = 0;
  for (const l of due) {
    queued += await email(db, l, "shop_trial_reminder", `trial-reminder:${l.id}`, {
      subject: `Your free trial ends on ${day(l.trial_ends_at)} (${shopLabel(l.shop_id)})`, eyebrow: "Trial ending soon", heading: "Your free trial ends soon",
      paragraphs: [`On ${day(l.trial_ends_at)} we charge ${rent(l)} to your card and ${shopLabel(l.shop_id)} stays yours.`, "Not for you? Cancel on your rental page before that date and you pay nothing."],
      action: "Manage or cancel my trial",
    });
  }
  return queued;
}

/** Shops whose rent stayed unpaid through the grace days: stop further charges, then close them. */
export async function closeUnpaidRentals(db: Db, getProvider: GetProvider = getPaymentProvider): Promise<number> {
  const due = await db<LeaseRow[]>`select * from public.shop_leases where status = 'active' and provider_subscription_id is not null and ends_at < now()`;
  let closed = 0;
  for (const l of due) {
    try {
      await billingOf(l, getProvider).cancelSubscription(l.provider_subscription_id!);
      await closeLease(db, l, l.cancel_at_period_end ? "Cancelled by the tenant" : "Rent not paid");
      closed++;
    } catch (e) {
      logError(`closing unpaid rental ${l.reference} failed`, e); // the others still run; retried tomorrow
    }
  }
  return closed;
}

// ───────────────────────── messages ─────────────────────────

const review = (db: Db, l: LeaseRow, title: string, body: string, dedupeKey: string) =>
  notify(db, { kind: "rental_review", severity: "critical", title, body: body.slice(0, 900), link: `/admin/rentals?q=${l.reference}`, dedupeKey });

/** Queues one email to the tenant; returns 1 when queued, 0 when it was already sent. */
async function email(db: Db, l: LeaseRow, template: string, dedupeKey: string, m: { subject: string; eyebrow: string; heading: string; paragraphs: string[]; rows?: { label: string; value: string }[]; action?: string }): Promise<number> {
  const site = publicSiteUrl();
  const link = leaseUrl(site, l.id);
  const text = [`Hi ${l.contact_name},`, "", ...m.paragraphs.flatMap((p) => [p, ""]), ...(m.rows ? [...m.rows.map((r) => `${r.label}: ${r.value}`), ""] : []), ...(m.action ? [`${m.action}: ${link}`, ""] : []), "WEGO SHIIIP"].join("\n");
  const html = renderEmail({
    subject: m.subject, siteUrl: site, eyebrow: m.eyebrow, heading: m.heading, intro: m.paragraphs[0]!,
    content: m.paragraphs.slice(1).map((p) => note(p, "muted")).join("") + (m.rows ? detailRows(m.rows) : "") + (m.action ? button(link, m.action) : ""),
  });
  const rows = await db`insert into public.email_outbox (to_address, subject, body_text, body_html, template, status, dedupe_key)
           values (${l.email}, ${m.subject}, ${text}, ${html}, ${template}, ${getEmailProvider() ? "queued" : "not_configured"}, ${dedupeKey})
           on conflict (dedupe_key) where dedupe_key is not null do nothing returning id`;
  return rows.length;
}
