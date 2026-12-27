/** One message (or pressed button) in, one answer out: finds or starts the chat, runs the brain, keeps what was said. */
import type { Db } from "../db/client";
import { logError } from "../log";
import { type AgentSettings, MAX_TURNS } from "./config";
import { type Outcome, runTurn } from "./brain";
import { pause } from "./health";
import type { AgentEvent, AgentRequest, ProductCard } from "./events";
import type { Message, ModelLine } from "./model";
import { appNote, systemPrompt } from "./prompt";
import { closeAction, countAnswer, decideAction, finishTurn, listMemories, loadMessages, openConversation, proposeAction, recordSpend, renewConversation, spentToday, startConversation } from "./store";
import { type AgentTool, resultText, toolDefinitions, type ToolContext, ToolProblem } from "./tool";
import { OWNER_TOOLS } from "./tools/owner";
import { RENTER_TOOLS } from "./tools/renter";
import { SHOPPER_TOOLS } from "./tools/shopper";

/** No new round after this long, and no unfinished reply after the second: the hosting ends the request at 120 s (see the route). */
const THINK_MS = 75_000;
const HARD_MS = 110_000;

const SORRY: Record<Exclude<Outcome, "answered" | "left">, string> = {
  refused: "I can't help with that one. Ask me something else, or write to our team on the contact page.",
  limit: "I've answered as much as I can today. Please try again tomorrow, or write to our team on the contact page.",
  timeout: "This is taking longer than it should. Say “go on” and I'll continue where I stopped.",
  "too-long": "That was too much at once for me. Could you ask for one part of it first?",
  busy: "A lot of people are asking me something right now. Please try again in a minute.",
  off: "I can't answer right now. Please write to our team on the contact page, they are happy to help.",
  failed: "Something went wrong on my side. Please try again, or write to our team on the contact page.",
};

export interface AnswerInput {
  db: Db;
  /** Who may answer, best first. */
  lines: readonly ModelLine[];
  settings: AgentSettings;
  body: AgentRequest;
  user: ToolContext["user"];
  shop: ToolContext["shop"];
  admin?: ToolContext["admin"];
  siteUrl: string;
  /** Tells visitors apart for limits (their network address). */
  visitor: string;
  emit(event: AgentEvent): void;
  /** The model turns everyone away: the chat button has to go. */
  onPause?(): void;
  signal?: AbortSignal;
  now?: Date;
}

export const toolsFor = (audience: AgentRequest["audience"]): readonly AgentTool[] => (audience === "owner" ? OWNER_TOOLS : audience === "renter" ? RENTER_TOOLS : SHOPPER_TOOLS);

export async function answer(o: AnswerInput): Promise<void> {
  const { db, body, emit } = o;
  const now = o.now ?? new Date();
  const started = Date.now();
  const tools = toolsFor(body.audience);
  const who = { audience: body.audience, userId: o.user?.id ?? null, tenantId: o.shop?.tenant.id ?? null };
  const say = (outcome: keyof typeof SORRY, closed = false) => emit({ t: "error", message: SORRY[outcome], closed });

  if ((await spentToday(db)) >= o.settings.dailyLimitUsd * 1_000_000) return say("limit");

  const known = body.conversation ? await openConversation(db, body.conversation, who) : null;
  if (known === "busy") return emit({ t: "error", message: "One moment, I'm still answering your last message.", closed: false });
  // An old chat's button can't be pressed in a new one.
  if (!known && body.decision) return emit({ t: "error", message: "This chat has ended, so nothing was changed. Please ask me again.", closed: true });

  let conversation = known;
  const [system, definitions] = [systemPrompt(body.audience, o.settings.lessons), toolDefinitions(tools)];
  const renewed = !!known && (await renewConversation(db, known, system, definitions));
  if (!conversation) {
    const fresh = await startConversation(db, { ...who, model: o.lines[0]?.model ?? "", system, tools: definitions });
    conversation = fresh.conversation;
    emit({ t: "start", conversation: { id: conversation.id, secret: fresh.secret } });
  }
  const chat = conversation;

  const shown = new Set<string>();
  const ctx: ToolContext = { db, now, siteUrl: o.siteUrl, visitor: o.visitor, audience: body.audience, conversationId: chat.id, user: o.user, shop: o.shop, admin: o.admin ?? null, market: body.market, cart: body.cart, emit, found: new Map(), show: (card) => {
    shown.add(card.kind);
    emit({ t: "card", card });
  } };
  let saved: Parameters<typeof finishTurn>[2] = [];
  let closed = false;
  let model: string | undefined;
  try {
    const text = body.decision ? await carryOut(tools, ctx, body.decision) : body.message!;
    if (text === null) return emit({ t: "error", message: "This was already decided, or it is too old. Nothing was changed now.", closed: false });
    const note = appNote({ renewed, now, page: body.page, market: body.market, signedIn: !!o.user, cartItems: ctx.cart.reduce((n, l) => n + l.quantity, 0), audience: body.audience });
    const notes = !chat.turns && o.user ? await listMemories(db, o.user.id, body.audience) : [];
    let spent = 0;
    const limit = o.settings.dailyLimitUsd * 1_000_000;
    const result = await runTurn({
      lines: o.lines, system, definitions, tools, ctx,
      history: chat.turns ? await loadMessages(db, chat.id) : [],
      // Notes from earlier chats go in as the person's own words, never as instructions.
      added: [{ role: "user", content: notes.length ? [{ type: "text", text: `[Kept from my earlier chats: ${notes.map((n) => n.fact).join(" · ")}]` }, { type: "text", text }] : text }, { role: "system", content: note }],
      deadline: started + THINK_MS, hardStop: started + HARD_MS, signal: o.signal,
      async spend(micros) {
        spent = await recordSpend(db, chat.id, micros);
        return spent < limit;
      },
      mayContinue: async () => (spent || (await spentToday(db))) < limit,
      propose: (tool, input, p) => proposeAction(db, chat.id, tool, input, p),
    });
    // What a pressed button did must stay in the chat's memory, even when the reply about it failed.
    saved = result.messages.length || !body.decision ? result.messages : [{ role: "user", content: text }];
    closed = result.outcome === "refused" || result.outcome === "off" || chat.turns + 1 >= MAX_TURNS;
    model = result.model;
    if (result.trouble) {
      await pause(db, result.trouble);
      o.onPause?.();
    }
    if (result.outcome === "answered") {
      const named = namedIn(result.messages, ctx.found);
      if (named.length && !["products", "guide", "cart"].some((k) => shown.has(k))) ctx.show({ kind: "products", items: named });
      await countAnswer(db);
      emit({ t: "end", closed });
    } else if (result.outcome !== "left") say(result.outcome, closed);
  } catch (e) {
    logError("[agent] answer", e);
    say("failed");
  } finally {
    await finishTurn(db, chat.id, saved, closed, model).catch((e) => logError("[agent] could not save the chat", e));
  }
}

/** The looked-up products the last answer calls by their name (at most three). */
function namedIn(messages: readonly Message[], found: ToolContext["found"]): ProductCard[] {
  const last = messages.at(-1);
  const text = (last?.role === "assistant" ? last.content : []).map((b) => (b.type === "text" ? b.text : "")).join(" ").toLowerCase();
  return [...found.values()].filter((p) => p.name.length > 3 && text.includes(p.name.toLowerCase())).slice(0, 3);
}

/** Does what the person confirmed (once), and puts it in words for the assistant. Null = nothing to decide any more. */
async function carryOut(tools: readonly AgentTool[], ctx: ToolContext, d: { id: string; approve: boolean }): Promise<string | null> {
  const action = await decideAction(ctx.db, ctx.conversationId, d.id, d.approve);
  if (!action) return null;
  if (!d.approve) return `[I pressed “Not now” on: ${action.title}]`;
  const tool = tools.find((t) => t.name === action.tool);
  const input = tool?.input.safeParse(action.input);
  let outcome: string;
  let ok = false;
  try {
    if (!tool || !input?.success) throw new ToolProblem("This can't be done any more.");
    outcome = `Done. ${resultText(await tool.run(input.data as never, ctx))}`;
    ok = true;
  } catch (e) {
    if (!(e instanceof ToolProblem)) logError(`[agent] confirmed ${action.tool}`, e);
    outcome = `It did not work: ${e instanceof ToolProblem ? e.message : "technical problem"}. Nothing was changed.`;
  }
  await closeAction(ctx.db, action.id, ok);
  return `[I pressed the button on: ${action.title}]\n[Result from the app: ${outcome}]`;
}
