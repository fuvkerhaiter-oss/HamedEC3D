/** A message from a customer to the shop's team (contact form and assistant): always an admin alert, plus an email when one is set up. */
import { notify } from "../admin/services/notifications";
import type { Db } from "../db/client";
import { getEmailProvider } from "../email/provider";
import { customerMessageEmail } from "../email/templates";
import { logError } from "../log";

export async function sendCustomerMessage(db: Db, m: { name: string; email: string; orderNumber: string | null; message: string }): Promise<void> {
  const mail = customerMessageEmail(m);
  await notify(db, { kind: "customer_message", title: mail.subject, body: mail.text, link: `mailto:${m.email}` });
  const to = process.env.SUPPORT_EMAIL ?? process.env.EMAIL_REPLY_TO;
  const provider = getEmailProvider();
  let status: "sent" | "failed" | "not_configured" = "not_configured";
  let messageId: string | null = null;
  if (provider && to) {
    try {
      messageId = (await provider.send({ to, subject: mail.subject, text: mail.text, html: mail.html, replyTo: m.email })).messageId;
      status = "sent";
    } catch (e) {
      logError("contact email failed", e);
      status = "failed";
    }
  }
  await db`insert into public.email_outbox (to_address, subject, body_text, body_html, template, status, provider, provider_message_id, sent_at)
           values (${to ?? "(SUPPORT_EMAIL not set)"}, ${mail.subject}, ${mail.text}, ${mail.html}, 'customer_message', ${status}, ${provider?.id ?? null}, ${messageId}, ${status === "sent" ? new Date() : null})`;
}
