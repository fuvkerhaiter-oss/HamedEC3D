/** Tools for everyone: the shop's published help, renting a shop, and passing a chat to a human. */
import { z } from "zod";
import { GUIDES, type GuideBlock } from "../../content/guides";
import { formatMoney } from "../../money";
import { loadPublicShops } from "../../rentals/public";
import { LAUNCH_PROMO, promoActive, quoteAll, rentalPlan } from "../../rentals/pricing";
import { TRIAL_DAYS } from "../../rentals/trial";
import { rateLimitedShared } from "../../rate-limit";
import { listPublishedPages, getPublishedPage } from "../../storefront/settings";
import { sendCustomerMessage } from "../../support/message";
import { type HelpDoc, searchHelp } from "../knowledge";
import { markHandedOver, noteGap } from "../store";
import { defineTool, ToolProblem } from "../tool";

const blockText = (b: GuideBlock): string =>
  b.type === "p" ? b.text : b.type === "h2" ? `# ${b.text}` : b.type === "list" ? b.items.map((i) => `• ${i}`).join("\n") : b.type === "steps" ? b.items.map((i, n) => `${n + 1}. ${i.title}: ${i.text}`).join("\n") : b.rows.map((r) => `${r.keys.join(" + ")}: ${r.label}`).join("\n");

async function helpDocs(): Promise<HelpDoc[]> {
  const pages = await Promise.all((await listPublishedPages()).map((p) => getPublishedPage(p.slug)));
  return [
    ...pages.filter((p) => p !== null).map((p) => ({ title: p.title, href: `/pages/${p.slug}`, body: p.body })),
    ...GUIDES.map((g) => ({ title: g.title, href: `/guides/${g.slug}`, body: `${g.description}\n\n${g.blocks.map(blockText).join("\n\n")}` })),
  ];
}

export const searchHelpTool = defineTool({
  name: "search_help",
  description: "Search everything the shop has published: terms, returns, privacy, shipping rules, guides, how the 3D store works. Search in English with a few key words, whatever language the person uses.",
  input: z.strictObject({ query: z.string().min(2).max(200) }),
  doing: "Reading our help pages",
  async run({ query }) {
    const docs = await helpDocs();
    const found = searchHelp(docs, query);
    return { passages: found, pages: docs.map((d) => ({ title: d.title, href: d.href })), ...(found.length ? {} : { note: "Nothing published about this. Don't guess: offer to contact the team." }) };
  },
});

export const rentalInfoTool = defineTool({
  name: "rental_info",
  description: "Prices, plans, free trial and free shops for brands that want to rent a shop in the 3D mall.",
  input: z.strictObject({}),
  doing: "Checking the free shops",
  async run(_input, ctx) {
    const shops = await loadPublicShops();
    const free = shops.filter((s) => s.state === "available");
    return {
      plans: quoteAll(ctx.market === "US" ? "USD" : "EUR", ctx.now).map((q) => ({ plan: rentalPlan(q.plan).name, months: rentalPlan(q.plan).months, price: formatMoney({ amount: q.amount, currency: q.currency }) })),
      ...(promoActive(ctx.now) ? { introductory_price_until: LAUNCH_PROMO.endsAt.slice(0, 10) } : {}),
      free_trial: `${TRIAL_DAYS} days free on the monthly and yearly plans, once per business; a card check is needed and it renews until cancelled online.`,
      free_shops: free.length,
      all_shops: shops.length,
      examples: free.slice(0, 6).map((s) => ({ shop: s.label, where: s.where })),
      book_here: "/rent-a-shop",
    };
  },
});

export const showLinksTool = defineTool({
  name: "show_links",
  description: "Show one to four buttons to pages of this site, for example when the next step happens on a page.",
  input: z.strictObject({ links: z.array(z.strictObject({ label: z.string().min(2).max(40), path: z.string().max(200).regex(/^\/(?!\/)[A-Za-z0-9/_?=&.-]*$/, "A path of this site, like /catalog") })).min(1).max(4) }),
  doing: "Finding the right page",
  async run({ links }, ctx) {
    if (links.some((l) => /^\/(api|auth|admin|dev)(\/|$)/.test(l.path))) throw new ToolProblem("That is not a page for visitors.");
    ctx.show({ kind: "links", items: links.map((l) => ({ label: l.label, href: l.path })) });
    return "Shown.";
  },
});

export const contactTeamTool = defineTool({
  name: "contact_team",
  description: "Pass the question to the human team of WEGO SHIIIP, who answer by email. Write the message yourself from the chat, complete enough that nobody has to ask again. If the person isn't signed in, ask for their email first.",
  input: z.strictObject({
    name: z.string().trim().min(1).max(120).describe("How the person called themselves; 'Visitor' if unknown"),
    email: z.string().trim().toLowerCase().email().max(254).optional().describe("Leave out when they are signed in"),
    order_number: z.string().regex(/^\d{1,12}$/).optional(),
    message: z.string().trim().min(20).max(2500),
  }),
  doing: "Writing to our team",
  async confirm(i, ctx) {
    const email = ctx.user?.email ?? i.email;
    if (!email) throw new ToolProblem("Ask for their email address first: the team answers by email.");
    return { title: "Send this to our team?", lines: [i.message, `We answer to ${email}.`], button: "Send" };
  },
  async run(i, ctx) {
    if (await rateLimitedShared(`agent-contact:${ctx.user?.id ?? ctx.visitor}`, 3, 60 * 60_000, { db: ctx.db })) throw new ToolProblem("They already sent several messages. The team will answer by email; they can write more on the contact page later.");
    await sendCustomerMessage(ctx.db, { name: i.name, email: (ctx.user?.email ?? i.email)!, orderNumber: i.order_number ?? null, message: `${i.message}\n\n(Sent from the assistant's chat)` });
    await markHandedOver(ctx.db, ctx.conversationId);
    return "Sent. The team answers by email.";
  },
});

export const noteGapTool = defineTool({
  name: "note_unanswered_question",
  description: "Tell the owner that the shop has no answer to a fair question, so they can add one. General words only: no names, addresses, order numbers or other personal details.",
  input: z.strictObject({ question: z.string().trim().min(10).max(200).describe("In English, as a general question") }),
  doing: "Noting your question",
  async run({ question }, ctx) {
    if (/@|\d{5,}/.test(question)) throw new ToolProblem("Leave out personal details.");
    await noteGap(ctx.db, ctx.audience, question);
    return "Noted for the owner.";
  },
});
