/** Emails of the rewards club. */
import { button, note, p, renderEmail } from "./layout";
import type { EmailContent } from "./templates";

export function giveawayWonEmail(g: { title: string; prize: string; url: string }): EmailContent {
  const subject = `You won: ${g.title}`;
  const text = `Good news!\n\nYou were drawn as a winner of “${g.title}” at WEGO SHIIIP.\n\nYour prize: ${g.prize}\n\nPlease answer this email within 14 days with the name and address we should send it to. We send it free of charge: we never ask for a payment, a card number or a password.\n\nYour club page: ${g.url}\n\nWEGO SHIIIP · Happy Family, Happy Animals`;
  const html = renderEmail({
    subject,
    eyebrow: "Giveaway",
    heading: "You won!",
    intro: `You were drawn as a winner of “${g.title}”.`,
    preheader: `Your prize: ${g.prize}`,
    content: [
      p(`Your prize: ${g.prize}`),
      p("Please answer this email within 14 days with the name and address we should send it to."),
      note("We send it free of charge. We never ask for a payment, a card number or a password."),
      button(g.url, "Open my club page"),
    ].join(""),
    footerNote: "You received this email because you entered this giveaway with your WEGO SHIIIP account.",
  });
  return { subject, text, html };
}
