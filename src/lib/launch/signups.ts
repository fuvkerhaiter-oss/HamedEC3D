/**
 * "Notify me when ordering opens" (launch_signups). Rules:
 * - explicit consent: the exact consent sentence and time are stored with the address;
 * - double opt-in when an email provider exists: the address counts only after the confirmation link is used;
 * - the launch email goes out ONLY when the owner clicks "Send launch email" (sendLaunchEmails), only to confirmed,
 *   still-subscribed addresses, once each (notified_at), and only while checkout is actually open;
 * - tokens are random 32-byte values; only their SHA-256 hashes are stored.
 * Responses to the public never say whether an address was already on the list.
 */
import { createHash, randomBytes } from "node:crypto";
import type { Db } from "../db/client";
import type { Actor } from "../admin/audit";
import { logActivity } from "../admin/audit";
import { getEmailProvider } from "../email/provider";
import type { EmailProvider } from "../email/provider";
import { publicSiteUrl } from "../email/outbox";
import { launchConfirmEmail, launchOpenEmail } from "../email/launch-templates";

export const CONSENT_TEXT = "Email me once when online ordering opens at WEGO SHIIIP. I can unsubscribe at any time.";
export const CONFIRM_RESEND_MINUTES = 10;

export type SignupSource = "product" | "cart" | "other";

export function newToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(`launch-signup:v1:${token}`).digest("hex");
}

/** A token as it appears in a link: base64url, 43 chars. Anything else is refused before touching the database. */
export function isTokenShaped(token: string | null | undefined): token is string {
  return typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token);
}

export interface SignupInput {
  email: string;
  market: "EU" | "US";
  productSlug?: string | null;
  source: SignupSource;
}

/**
 * Records consent and (with an email provider) sends the confirmation link. Idempotent per address: a repeat
 * sign-up refreshes the link at most every CONFIRM_RESEND_MINUTES; an unsubscribed address that signs up again is
 * re-subscribed (new consent, new confirmation). Returns what happened, for logs/tests only (never shown publicly).
 */
export async function createSignup(db: Db, input: SignupInput, env: NodeJS.ProcessEnv = process.env, provider: EmailProvider | null = getEmailProvider(env)): Promise<"confirmation_sent" | "stored_unconfirmed" | "already_confirmed" | "recently_sent"> {
  const email = input.email.trim().toLowerCase();
  const [product] = input.productSlug
    ? await db<{ id: string }[]>`select id from public.products where slug = ${input.productSlug} and status = 'published' and deleted_at is null`
    : [];
  const [existing] = await db<{ id: string; confirmed_at: Date | null; unsubscribed_at: Date | null; confirm_sent_at: Date | null }[]>`
    select id, confirmed_at, unsubscribed_at, confirm_sent_at from public.launch_signups where email = ${email}`;
  if (existing && existing.confirmed_at && !existing.unsubscribed_at) return "already_confirmed";
  if (existing && !existing.unsubscribed_at && existing.confirm_sent_at && Date.now() - existing.confirm_sent_at.getTime() < CONFIRM_RESEND_MINUTES * 60_000) {
    return "recently_sent";
  }
  const confirm = newToken();
  const unsub = newToken();
  const sentAt = provider ? new Date() : null;
  if (existing) {
    await db`update public.launch_signups
                set market = ${input.market}, product_id = coalesce(${product?.id ?? null}, product_id), source = ${input.source},
                    consent_text = ${CONSENT_TEXT}, consent_at = now(), confirm_token_hash = ${confirm.hash}, confirm_sent_at = ${sentAt},
                    confirmed_at = null, unsubscribed_at = null, unsubscribe_token_hash = ${unsub.hash}
              where id = ${existing.id}`;
  } else {
    await db`insert into public.launch_signups (email, market, product_id, source, consent_text, confirm_token_hash, confirm_sent_at, unsubscribe_token_hash)
             values (${email}, ${input.market}, ${product?.id ?? null}, ${input.source}, ${CONSENT_TEXT}, ${confirm.hash}, ${sentAt}, ${unsub.hash})`;
  }
  if (!provider) return "stored_unconfirmed";
  const site = publicSiteUrl(env);
  const mail = launchConfirmEmail(`${site}/notify?confirm=${confirm.token}`, `${site}/notify?unsubscribe=${unsub.token}`);
  const r = await provider.send({ to: email, subject: mail.subject, text: mail.text, html: mail.html });
  await db`insert into public.email_outbox (to_address, subject, body_text, body_html, template, status, provider, provider_message_id, sent_at)
           values (${email}, ${mail.subject}, ${mail.text}, ${mail.html}, 'launch_confirm', 'sent', ${provider.id}, ${r.messageId}, now())`;
  return "confirmation_sent";
}

/** Confirmation link → confirmed. The token is single-use. */
export async function confirmSignup(db: Db, token: string): Promise<boolean> {
  if (!isTokenShaped(token)) return false;
  const rows = await db`update public.launch_signups set confirmed_at = now(), confirm_token_hash = null
                         where confirm_token_hash = ${hashToken(token)} and unsubscribed_at is null returning id`;
  return rows.length === 1;
}

/** Unsubscribe link (in every email). Keeps the row (proof of the consent history) but never emails it again. */
export async function unsubscribeSignup(db: Db, token: string): Promise<boolean> {
  if (!isTokenShaped(token)) return false;
  const rows = await db`update public.launch_signups set unsubscribed_at = coalesce(unsubscribed_at, now()), confirm_token_hash = null
                         where unsubscribe_token_hash = ${hashToken(token)} returning id`;
  return rows.length === 1;
}

export interface SignupRow {
  email: string;
  market: string;
  source: string;
  product: string | null;
  consentAt: Date;
  confirmedAt: Date | null;
  unsubscribedAt: Date | null;
  notifiedAt: Date | null;
}

export async function listSignups(db: Db, limit = 500): Promise<SignupRow[]> {
  return db<SignupRow[]>`
    select s.email, s.market, s.source, p.slug as product, s.consent_at as "consentAt", s.confirmed_at as "confirmedAt",
           s.unsubscribed_at as "unsubscribedAt", s.notified_at as "notifiedAt"
      from public.launch_signups s left join public.products p on p.id = s.product_id
     order by s.created_at desc limit ${limit}`;
}

export async function signupCounts(db: Db): Promise<{ total: number; confirmed: number; pending: number; unsubscribed: number; toNotify: number }> {
  const [r] = await db<{ total: number; confirmed: number; pending: number; unsubscribed: number; to_notify: number }[]>`
    select count(*)::int as total,
           count(*) filter (where confirmed_at is not null and unsubscribed_at is null)::int as confirmed,
           count(*) filter (where confirmed_at is null and unsubscribed_at is null)::int as pending,
           count(*) filter (where unsubscribed_at is not null)::int as unsubscribed,
           count(*) filter (where confirmed_at is not null and unsubscribed_at is null and notified_at is null)::int as to_notify
      from public.launch_signups`;
  return { total: r?.total ?? 0, confirmed: r?.confirmed ?? 0, pending: r?.pending ?? 0, unsubscribed: r?.unsubscribed ?? 0, toNotify: r?.to_notify ?? 0 };
}

/**
 * The owner's "Send launch email" click. Refuses unless checkout is open (the email says ordering is open) and an
 * email provider exists. Each address gets it once: rows are claimed (notified_at) in the same statement that picks
 * them, so a double click or two admins at once can't send twice. Each email carries its own unsubscribe link.
 */
export async function sendLaunchEmails(
  db: Db,
  actor: Actor,
  opts: { checkoutOpen: boolean; env?: NodeJS.ProcessEnv; batch?: number; provider?: EmailProvider | null },
): Promise<{ sent: number; failed: number }> {
  const env = opts.env ?? process.env;
  if (!opts.checkoutOpen) throw new Error("Online ordering is still closed: open checkout first (see the checks above).");
  const provider = opts.provider === undefined ? getEmailProvider(env) : opts.provider;
  if (!provider) throw new Error("No email provider is configured (RESEND_API_KEY + EMAIL_FROM).");
  const site = publicSiteUrl(env);
  const claimed = await db<{ id: string; email: string }[]>`
    update public.launch_signups set notified_at = now()
     where id in (select id from public.launch_signups
                   where confirmed_at is not null and unsubscribed_at is null and notified_at is null
                   order by created_at limit ${opts.batch ?? 200} for update skip locked)
     returning id, email`;
  let sent = 0;
  let failed = 0;
  for (const row of claimed) {
    const unsub = newToken();
    await db`update public.launch_signups set unsubscribe_token_hash = ${unsub.hash} where id = ${row.id}`;
    const mail = launchOpenEmail(site, `${site}/notify?unsubscribe=${unsub.token}`);
    try {
      const r = await provider.send({ to: row.email, subject: mail.subject, text: mail.text, html: mail.html });
      await db`insert into public.email_outbox (to_address, subject, body_text, body_html, template, status, provider, provider_message_id, sent_at)
               values (${row.email}, ${mail.subject}, ${mail.text}, ${mail.html}, 'launch_open', 'sent', ${provider.id}, ${r.messageId}, now())`;
      sent++;
    } catch (e) {
      // Release the claim so a later click retries this address.
      await db`update public.launch_signups set notified_at = null where id = ${row.id}`;
      await db`insert into public.email_outbox (to_address, subject, body_text, body_html, template, status, provider, error)
               values (${row.email}, ${mail.subject}, ${mail.text}, ${mail.html}, 'launch_open', 'failed', ${provider.id}, ${String((e as Error).message).slice(0, 500)})`;
      failed++;
    }
  }
  await logActivity(db, actor, { action: "launch.notify", entity: "launch_signups", summary: `Launch email: ${sent} sent, ${failed} failed` });
  return { sent, failed };
}
