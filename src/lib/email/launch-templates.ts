/** Emails for "Notify me when ordering opens" (lib/launch/signups.ts). Factual, no promises beyond "ordering is open". */
import { button, link, note, p, renderEmail } from "./layout";
import type { EmailContent } from "./templates";

function origin(url: string): string {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}`;
  } catch {
    return "";
  }
}

/** Double opt-in: the address is only used after this link is followed. */
export function launchConfirmEmail(confirmUrl: string, unsubscribeUrl: string): EmailContent {
  const subject = "Confirm: email me when WEGO SHIIIP opens ordering";
  const text = `Hello,\n\nPlease confirm that you want one email from WEGO SHIIIP when online ordering opens:\n\n${confirmUrl}\n\nIf you didn't ask for this, ignore this email: without confirmation we won't email you.\nNo longer interested? ${unsubscribeUrl}\n\nWEGO SHIIIP · Happy Family, Happy Animals`;
  const html = renderEmail({
    subject,
    siteUrl: origin(confirmUrl) || undefined,
    eyebrow: "Please confirm",
    heading: "One click to confirm.",
    intro: "Please confirm that you want one email from WEGO SHIIIP when online ordering opens.",
    preheader: "Confirm your WEGO SHIIIP ordering-opens email",
    content: [
      button(confirmUrl, "Yes, email me"),
      note("If you didn't ask for this, ignore this email: without confirmation we won't email you."),
      p(`No longer interested? ${link(unsubscribeUrl, "Unsubscribe")}.`),
    ].join(""),
    footerNote: "You received this email because this address was entered on wegoshiiip.com to be told when ordering opens.",
  });
  return { subject, text, html };
}

/** Sent once, only after the owner clicks "Send launch email" and only while checkout is open. */
export function launchOpenEmail(siteUrl: string, unsubscribeUrl: string): EmailContent {
  const subject = "Online ordering is open at WEGO SHIIIP";
  const text = `Hello,\n\nYou asked us to tell you: online ordering is now open at WEGO SHIIIP.\n\nShop pet products: ${siteUrl}/catalog\n\nThis is the only email we send for this request.\nUnsubscribe: ${unsubscribeUrl}\n\nWEGO SHIIIP · Happy Family, Happy Animals`;
  const html = renderEmail({
    subject,
    siteUrl,
    eyebrow: "We're open",
    heading: "Online ordering is open.",
    intro: "You asked us to tell you: you can now order from WEGO SHIIIP online.",
    preheader: "Online ordering is open at WEGO SHIIIP",
    content: [
      button(`${siteUrl}/catalog`, "Shop pet products"),
      p(`This is the only email we send for this request. ${link(unsubscribeUrl, "Unsubscribe")}.`),
    ].join(""),
    footerNote: "You received this email because you asked to be told when ordering opens, and confirmed it.",
  });
  return { subject, text, html };
}
