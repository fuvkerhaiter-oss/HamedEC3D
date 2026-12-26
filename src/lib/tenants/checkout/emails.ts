/** Emails of renters' orders, queued in the same transaction as the change they are about (sent by the outbox). */
import { shopOrderUrl } from "../../checkout/order-link";
import type { Db } from "../../db/client";
import { addressCard, button, detailRows, escapeHtml, h2, itemTable, note, orderHero, p, renderEmail, totalsTable, trackingCard } from "../../email/layout";
import { publicSiteUrl } from "../../email/outbox";
import { getEmailProvider } from "../../email/provider";
import { formatMoney } from "../../money";
import type { ShopOrderRow, ShopOrderItem } from "./orders";
import { orderName } from "./rules";

async function queue(db: Db, to: string | null, template: string, dedupe: string, m: { subject: string; text: string; html: string }) {
  if (!to) return;
  await db`insert into public.email_outbox (to_address, subject, body_text, body_html, template, status, dedupe_key)
           values (${to}, ${m.subject.slice(0, 200)}, ${m.text}, ${m.html}, ${template}, ${getEmailProvider() ? "queued" : "not_configured"}, ${dedupe})
           on conflict (dedupe_key) where dedupe_key is not null do nothing`;
}

export const addressLines = (o: Pick<ShopOrderRow, "ship_to">): string[] => {
  const a = o.ship_to;
  return a ? [a.name, a.line1, a.line2 ?? "", [a.postalCode, a.city].filter(Boolean).join(" "), a.region ?? "", a.country].filter(Boolean) : [];
};

const fmt = (o: ShopOrderRow, amount: number) => formatMoney({ amount, currency: o.currency }, o.currency === "EUR" ? "en-IE" : "en-US");
const sellerLines = (o: ShopOrderRow) => [o.seller.legalName, o.seller.address, `Registration: ${o.seller.registration}`, o.seller.vatId ? `VAT: ${o.seller.vatId}` : "", o.seller.email].filter(Boolean);

export async function emailOrderPaid(db: Db, o: ShopOrderRow, items: readonly ShopOrderItem[], renterEmail: string | null): Promise<void> {
  const site = publicSiteUrl();
  const [link, name] = [shopOrderUrl(site, o.id), orderName(o.number)];
  const lines = items.map((i) => `${i.quantity} × ${i.title}${i.option_label ? ` (${i.option_label})` : ""}: ${fmt(o, i.unit_price * i.quantity)}`);
  const days = `${o.seller.daysMin}–${o.seller.daysMax} business days`;
  await queue(db, o.customer_email, "shop_order_paid", `shop-order:${o.id}:paid`, {
    subject: `Your order ${name} at ${o.seller.brand}`,
    text: [`Hello${o.customer_name ? ` ${o.customer_name}` : ""},`, "", `${o.seller.brand} has received your order ${name}.`, "", ...lines, `Delivery: ${fmt(o, o.shipping_total)}`, `Total paid: ${fmt(o, o.total)}`, "", "Delivery to:", ...addressLines(o), "", `Expected delivery: ${days}`, "", "You bought from:", ...sellerLines(o), "", "Returns:", o.seller.returnsPolicy, "", `Follow your order: ${link}`, "", `Questions? Write to ${o.seller.email}. WEGO SHIIIP runs the 3D mall; the seller of your order is ${o.seller.legalName}.`].join("\n"),
    html: renderEmail({
      subject: `Your order ${name}`, siteUrl: site, eyebrow: "Order confirmed", heading: `Thank you! ${o.seller.brand} has your order.`, intro: `We'll email you when it is on its way. Expected delivery: ${days}.`,
      content: orderHero(o.number, fmt(o, o.total), "Total paid") + itemTable(items.map((i) => ({ name: i.title, variant: i.option_label ?? undefined, quantity: i.quantity, amount: fmt(o, i.unit_price * i.quantity) })))
        + totalsTable([{ label: "Items", value: fmt(o, o.items_total) }, { label: "Delivery", value: fmt(o, o.shipping_total) }, { label: "Total paid", value: fmt(o, o.total), emphasis: true }])
        + button(link, "Follow my order") + addressCard("Delivery to", addressLines(o)) + addressCard("You bought from", sellerLines(o)) + h2("Returns") + p(o.seller.returnsPolicy)
        + note(escapeHtml(`Questions? Write to ${o.seller.email}. WEGO SHIIIP runs the 3D mall; the seller of your order is ${o.seller.legalName}.`), "muted"),
    }),
  });
  const seller = `${site}/seller/orders/${o.id}`;
  await queue(db, renterEmail, "shop_order_new", `shop-order:${o.id}:new`, {
    subject: `New order ${name}: ${fmt(o, o.total)}`,
    text: [`You have a new order: ${name}, ${fmt(o, o.total)}.`, "", ...lines, "", "The delivery address and your supplier links are in your dashboard:", seller].join("\n"),
    html: renderEmail({
      subject: `New order ${name}`, siteUrl: site, eyebrow: "New order", heading: `You sold something: ${fmt(o, o.total)}`, intro: "It is paid. Order it from your supplier, then add the tracking number so your customer can follow it.",
      content: itemTable(items.map((i) => ({ name: i.title, variant: i.option_label ?? undefined, quantity: i.quantity }))) + button(seller, "Open the order"),
    }),
  });
}

/** A bank refused or sent back a withdrawal. */
export async function emailWithdrawalFailed(db: Db, w: { id: string; tenant_id: string; amount: number; currency: "EUR" | "USD"; destination: string | null }, reason: string | null): Promise<void> {
  const [t] = await db<{ email: string | null }[]>`select coalesce(c.support_email, t.contact_email) as email from public.tenant_accounts t left join public.tenant_checkout c on c.tenant_id = t.id where t.id = ${w.tenant_id}`;
  const [site, amount] = [publicSiteUrl(), formatMoney({ amount: w.amount, currency: w.currency }, w.currency === "EUR" ? "en-IE" : "en-US")];
  const why = reason ? `Stripe says: ${reason}` : "Stripe gave no reason.";
  await queue(db, t?.email ?? null, "shop_withdrawal_failed", `shop-withdrawal:${w.id}:failed`, {
    subject: `Your withdrawal of ${amount} didn't arrive`,
    text: [`Your withdrawal of ${amount}${w.destination ? ` to ${w.destination}` : ""} didn't go through. ${why}`, "", "The money is back in your balance. Check your bank details at Stripe, then withdraw it again:", `${site}/seller/balance`].join("\n"),
    html: renderEmail({ subject: "Withdrawal failed", siteUrl: site, eyebrow: "Withdrawal", heading: `Your withdrawal of ${amount} didn't arrive`, intro: "The money is back in your balance. Check your bank details at Stripe, then withdraw it again.", content: p(why) + button(`${site}/seller/balance`, "Open my balance") }),
  });
}

/** Tells every renter who sells with checkout about an announced increase, 15 days before it counts. */
export async function emailFeeChange(db: Db, from: Date, now: string, next: string): Promise<number> {
  const site = publicSiteUrl();
  const date = from.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const rows = await db<{ id: string; email: string | null }[]>`select t.id, coalesce(c.support_email, t.contact_email) as email from public.tenant_checkout c join public.tenant_accounts t on t.id = c.tenant_id where c.accepted_fees_at is not null`;
  for (const r of rows) {
    await queue(db, r.email, "shop_fees_change", `shop-fees:${from.toISOString()}:${r.id}`, {
      subject: `Our commission changes on ${date}`,
      text: [`From ${date} the commission on sales with checkout in your shop changes.`, "", `Until then: ${now}`, `From ${date}: ${next}`, "", "Orders placed before that date keep the old rate. If you don't agree, you can turn checkout off in your dashboard before then:", `${site}/seller/checkout`].join("\n"),
      html: renderEmail({ subject: "Our commission changes", siteUrl: site, eyebrow: "Your shop", heading: `Our commission changes on ${date}`, intro: "Orders placed before that date keep the old rate.", content: detailRows([{ label: "Until then", value: now }, { label: `From ${date}`, value: next }]) + p("If you don't agree, you can turn checkout off in your dashboard before then.") + button(`${site}/seller/checkout`, "Open checkout settings") }),
    });
  }
  return rows.length;
}

export async function emailOrderShipped(db: Db, o: ShopOrderRow): Promise<void> {
  const site = publicSiteUrl();
  const [link, name] = [shopOrderUrl(site, o.id), orderName(o.number)];
  await queue(db, o.customer_email, "shop_order_shipped", `shop-order:${o.id}:shipped`, {
    subject: `Your order ${name} is on its way`,
    text: [`${o.seller.brand} has shipped your order ${name}.`, "", `Carrier: ${o.carrier}`, `Tracking number: ${o.tracking_number}`, ...(o.tracking_url ? [o.tracking_url] : []), "", `Follow your order: ${link}`].join("\n"),
    html: renderEmail({
      subject: `Your order ${name} is on its way`, siteUrl: site, eyebrow: "On its way", heading: "Your parcel is on its way", intro: `${o.seller.brand} has shipped your order ${name}.`,
      content: trackingCard({ carrier: o.carrier ?? "", trackingNumber: o.tracking_number ?? "", trackingUrl: o.tracking_url }) + button(link, "See my order", "ghost"),
    }),
  });
}

export async function emailOrderRefunded(db: Db, o: ShopOrderRow, amount: number): Promise<void> {
  const site = publicSiteUrl();
  const name = orderName(o.number);
  await queue(db, o.customer_email, "shop_order_refunded", `shop-order:${o.id}:refund:${o.refunded_total}`, {
    subject: `Refund for your order ${name}`,
    text: [`${o.seller.brand} has refunded ${fmt(o, amount)} for your order ${name}. Your bank may take some days to show it.`, "", `Your order: ${shopOrderUrl(site, o.id)}`].join("\n"),
    html: renderEmail({
      subject: `Refund for your order ${name}`, siteUrl: site, eyebrow: "Refund", heading: `${fmt(o, amount)} is on its way back to you`, intro: "It goes to the card or account you paid with. Your bank may take some days to show it.",
      content: detailRows([{ label: "Order", value: name }, { label: "Seller", value: o.seller.brand }, { label: "Refunded so far", value: fmt(o, o.refunded_total) }]) + button(shopOrderUrl(site, o.id), "See my order", "ghost"),
    }),
  });
}
