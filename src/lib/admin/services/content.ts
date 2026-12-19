/** CMS pages (draft → publish), and the provider-independent email service. */
import type { Db } from "../../db/client";
import { logActivity, type Actor } from "../audit";
import { slugify } from "./products";
import { LEGAL_PAGES } from "../../legal/templates";
import { FRENCH_LEGAL_PAGES } from "../../legal/texts/fr";
import { fillLegalPlaceholders, legalFactsFromEnv } from "../../legal/fill";

export async function listPages(db: Db) {
  return db<{ id: string; slug: string; title: string; status: string; published_at: Date | null; updated_at: Date; has_unpublished_changes: boolean; draft_body: string }[]>`
    select id, slug, title, status, published_at, updated_at, (published_body is distinct from draft_body) as has_unpublished_changes, draft_body
      from public.cms_pages order by title`;
}

export async function getPage(db: Db, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [p] = await db<{ id: string; slug: string; title: string; draft_body: string; published_body: string | null; status: string; published_at: Date | null; updated_at: Date }[]>`
    select * from public.cms_pages where id = ${id}`;
  return p ?? null;
}

export async function savePage(db: Db, actor: Actor, p: { id?: string; slug: string; title: string; body: string }) {
  const slug = slugify(p.slug || p.title);
  if (!slug) throw new Error("Slug is required");
  if (p.id) {
    await db`update public.cms_pages set slug = ${slug}, title = ${p.title}, draft_body = ${p.body}, updated_by = ${actor.id} where id = ${p.id}`;
    await logActivity(db, actor, { action: "page.save_draft", entity: "page", entityId: p.id, summary: `Saved draft of ${p.title}` });
    return p.id;
  }
  const [row] = await db<{ id: string }[]>`insert into public.cms_pages (slug, title, draft_body, updated_by) values (${slug}, ${p.title}, ${p.body}, ${actor.id}) returning id`;
  await logActivity(db, actor, { action: "page.create", entity: "page", entityId: row!.id, summary: `Created page ${p.title}` });
  return row!.id;
}

/**
 * Creates the missing legal pages (terms, privacy, returns, shipping, cookies, legal notice, about) as DRAFTS,
 * pre-filled with the seller details from Settings. Existing pages are never touched. Nothing is published.
 */
export async function addLegalTemplates(db: Db, actor: Actor): Promise<string[]> {
  const [row] = await db<{ value: Record<string, unknown> }[]>`select value from public.store_settings where key = ${"store.seller"}`;
  const facts = legalFactsFromEnv(row?.value ?? {});
  const added: string[] = [];
  for (const p of LEGAL_PAGES) {
    const rows = await db<{ id: string }[]>`insert into public.cms_pages (slug, title, draft_body, status, updated_by)
      values (${p.slug}, ${p.title}, ${fillLegalPlaceholders(p.body, facts)}, ${"draft"}, ${actor.id})
      on conflict (slug) do nothing returning id`;
    if (rows.length) {
      added.push(p.title);
      await logActivity(db, actor, { action: "page.create", entity: "page", entityId: rows[0]!.id, summary: `Added legal template ${p.title}` });
    }
  }
  return added;
}

/**
 * Loads the French legal texts as DRAFTS (replacing the current draft text of those pages), filled with the seller
 * details from Settings. Published text and titles stay live and unchanged until someone presses Publish.
 */
export async function loadFrenchLegalTexts(db: Db, actor: Actor): Promise<string[]> {
  const [row] = await db<{ value: Record<string, unknown> }[]>`select value from public.store_settings where key = ${"store.seller"}`;
  const facts = legalFactsFromEnv(row?.value ?? {});
  for (const p of FRENCH_LEGAL_PAGES) {
    const body = fillLegalPlaceholders(p.body, facts);
    const [saved] = await db<{ id: string }[]>`insert into public.cms_pages (slug, title, draft_body, status, updated_by)
      values (${p.slug}, ${p.title}, ${body}, ${"draft"}, ${actor.id})
      on conflict (slug) do update set draft_body = excluded.draft_body, updated_by = excluded.updated_by,
        title = case when cms_pages.published_body is null then excluded.title else cms_pages.title end
      returning id`;
    await logActivity(db, actor, { action: "page.save_draft", entity: "page", entityId: saved!.id, summary: `Loaded French draft of ${p.title}` });
  }
  return FRENCH_LEGAL_PAGES.map((p) => p.title);
}

export async function setPagePublished(db: Db, actor: Actor, id: string, publish: boolean) {
  if (publish) {
    const [p] = await db<{ draft_body: string }[]>`select draft_body from public.cms_pages where id = ${id}`;
    if (!p?.draft_body.trim()) throw new Error("Write some content before publishing");
    if (p.draft_body.trimStart().startsWith("TEMPLATE")) throw new Error("This is still a template: fill the [brackets], have it checked, and delete the first “TEMPLATE —” line before publishing");
    await db`update public.cms_pages set published_body = draft_body, status = 'published', published_at = now(), updated_by = ${actor.id} where id = ${id}`;
  } else {
    await db`update public.cms_pages set status = 'unpublished', updated_by = ${actor.id} where id = ${id}`;
  }
  await logActivity(db, actor, { action: publish ? "page.publish" : "page.unpublish", entity: "page", entityId: id, summary: publish ? "Published page" : "Unpublished page" });
}

// ───────────────────────── Email ─────────────────────────

import { getEmailProvider } from "../../email/provider";
import { textToHtml } from "../../email/templates";
export { getEmailProvider, type EmailProvider } from "../../email/provider";

export function emailStatus(): { configured: boolean; detail: string } {
  return getEmailProvider()
    ? { configured: true, detail: "Email provider configured." }
    : { configured: false, detail: "No email provider is configured. Emails are logged with status “not configured” and are NOT delivered." };
}

/** Queues + sends an email. Without a provider the message is recorded as not_configured (never pretended as sent). */
export async function sendEmail(db: Db, msg: { to: string; subject: string; text: string; html?: string; template?: string; orderId?: string | null }) {
  const provider = getEmailProvider();
  const html = msg.html ?? textToHtml(msg.subject, msg.text);
  const [row] = await db<{ id: string }[]>`
    insert into public.email_outbox (to_address, subject, body_text, body_html, template, status, provider, related_order_id)
    values (${msg.to}, ${msg.subject}, ${msg.text}, ${html}, ${msg.template ?? null}, ${provider ? "queued" : "not_configured"}, ${provider?.id ?? null}, ${msg.orderId ?? null})
    returning id`;
  if (!provider) return { id: row!.id, status: "not_configured" as const };
  try {
    const res = await provider.send({ to: msg.to, subject: msg.subject, text: msg.text, html });
    await db`update public.email_outbox set status = 'sent', provider_message_id = ${res.messageId}, sent_at = now() where id = ${row!.id}`;
    return { id: row!.id, status: "sent" as const };
  } catch (e) {
    await db`update public.email_outbox set status = 'failed', error = ${String((e as Error).message).slice(0, 500)} where id = ${row!.id}`;
    return { id: row!.id, status: "failed" as const };
  }
}

export async function listEmails(db: Db) {
  return db<{ id: string; to_address: string; subject: string; status: string; provider: string | null; error: string | null; created_at: Date }[]>`
    select id, to_address, subject, status, provider, error, created_at from public.email_outbox order by created_at desc limit 50`;
}
