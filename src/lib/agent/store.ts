/** Where chats, prepared changes, open questions and spending are kept. The browser holds each chat's secret; we keep its hash. */
import { createHash, randomBytes } from "node:crypto";
import { inTx, type Db } from "../db/client";
import { getSetting } from "../admin/services/settings";
import { AGENT_SETTINGS_KEY, agentSettings, type AgentSettings, RETENTION_DAYS } from "./config";
import type { Audience } from "./events";
import type { Message } from "./model";
import type { Proposal, ToolDefinition } from "./tool";

const hash = (secret: string) => createHash("sha256").update(secret).digest("hex");
const json = (db: Db, v: unknown) => db.json(JSON.parse(JSON.stringify(v)));

export const loadAgentSettings = async (db: Db): Promise<AgentSettings> => agentSettings(await getSetting(db, AGENT_SETTINGS_KEY));

export interface Conversation {
  id: string;
  audience: Audience;
  user_id: string | null;
  tenant_id: string | null;
  model: string;
  system_text: string;
  tools: ToolDefinition[];
  turns: number;
}

export async function startConversation(db: Db, c: { audience: Audience; userId: string | null; tenantId: string | null; model: string; system: string; tools: ToolDefinition[] }): Promise<{ conversation: Conversation; secret: string }> {
  const secret = randomBytes(24).toString("base64url");
  const [row] = await db<Conversation[]>`
    insert into public.agent_conversations (secret_hash, audience, user_id, tenant_id, model, system_text, tools, busy_until)
    values (${hash(secret)}, ${c.audience}, ${c.userId}, ${c.tenantId}, ${c.model}, ${c.system}, ${json(db, c.tools)}, now() + interval '3 minutes')
    returning id, audience, user_id, tenant_id, model, system_text, tools, turns`;
  return { conversation: row!, secret };
}

/** The same whatever order the database keeps the keys in. */
const canonical = (v: unknown): string =>
  JSON.stringify(v, (_k, x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

/** A chat that began before a change of the instructions, tools or lessons goes on with today's. True = something changed. */
export async function renewConversation(db: Db, c: Conversation, system: string, tools: ToolDefinition[]): Promise<boolean> {
  if (c.system_text === system && canonical(c.tools) === canonical(tools)) return false;
  await db`update public.agent_conversations set system_text = ${system}, tools = ${json(db, tools)} where id = ${c.id}`;
  return true;
}

/** Opens a chat for one answer. "busy" = it is still answering; null = unknown, closed or not theirs. */
export async function openConversation(db: Db, key: { id: string; secret: string }, who: { audience: Audience; userId: string | null; tenantId: string | null }): Promise<Conversation | "busy" | null> {
  const [found] = await db<{ busy: boolean }[]>`
    select coalesce(busy_until > now(), false) as busy from public.agent_conversations
     where id = ${key.id} and secret_hash = ${hash(key.secret)} and not closed and audience = ${who.audience}
       and (user_id is null or user_id = ${who.userId}) and (tenant_id is null or tenant_id = ${who.tenantId})`;
  if (!found) return null;
  // Someone who signs in during a chat keeps it; from then on it is theirs alone.
  const [row] = await db<Conversation[]>`
    update public.agent_conversations set busy_until = now() + interval '3 minutes', user_id = coalesce(user_id, ${who.userId})
     where id = ${key.id} and (busy_until is null or busy_until <= now())
    returning id, audience, user_id, tenant_id, model, system_text, tools, turns`;
  return row ?? "busy";
}

export async function loadMessages(db: Db, id: string): Promise<Message[]> {
  const rows = await db<{ role: string; content: unknown }[]>`select role, content from public.agent_messages where conversation_id = ${id} order by id`;
  return rows.map((r) => ({ role: r.role, content: r.content }) as Message);
}

/** Adds the turn and frees the chat for the next one. */
export async function finishTurn(db: Db, id: string, messages: Message[], closed: boolean, model?: string): Promise<void> {
  await inTx(db, async (tx) => {
    for (const m of messages) await tx`insert into public.agent_messages (conversation_id, role, content) values (${id}, ${m.role}, ${json(tx, m.content)})`;
    await tx`update public.agent_conversations set busy_until = null, turns = turns + ${messages.length ? 1 : 0}, closed = closed or ${closed}, model = coalesce(${model ?? null}, model), updated_at = now() where id = ${id}`;
  });
}

// ───────────────────────────── spending ─────────────────────────────

export async function spentToday(db: Db): Promise<number> {
  const [r] = await db<{ n: number }[]>`select cost_micros as n from public.agent_usage where day = (now() at time zone 'utc')::date`;
  return Number(r?.n ?? 0);
}

/** Adds the cost to today and to the chat; returns today's total. */
export async function recordSpend(db: Db, conversationId: string, micros: number): Promise<number> {
  const [r] = await db<{ n: number }[]>`
    insert into public.agent_usage (day, answers, cost_micros) values ((now() at time zone 'utc')::date, 0, ${micros})
    on conflict (day) do update set cost_micros = public.agent_usage.cost_micros + excluded.cost_micros returning cost_micros as n`;
  await db`update public.agent_conversations set cost_micros = cost_micros + ${micros} where id = ${conversationId}`;
  return Number(r!.n);
}

export const countAnswer = async (db: Db): Promise<void> => {
  await db`insert into public.agent_usage (day, answers) values ((now() at time zone 'utc')::date, 1) on conflict (day) do update set answers = public.agent_usage.answers + 1`;
};

// ───────────────────────────── changes that wait for a button ─────────────────────────────

export interface AgentAction {
  id: string;
  tool: string;
  input: unknown;
  title: string;
}

export async function proposeAction(db: Db, conversationId: string, tool: string, input: unknown, p: Proposal): Promise<string> {
  const [r] = await db<{ id: string }[]>`insert into public.agent_actions (conversation_id, tool, input, title) values (${conversationId}, ${tool}, ${json(db, input)}, ${p.title.slice(0, 300)}) returning id`;
  return r!.id;
}

/** Takes the change exactly once: pressing twice does nothing the second time. */
export async function decideAction(db: Db, conversationId: string, id: string, approve: boolean): Promise<AgentAction | null> {
  const [r] = await db<AgentAction[]>`
    update public.agent_actions set status = ${approve ? "running" : "declined"}, decided_at = now()
     where id = ${id} and conversation_id = ${conversationId} and status = 'proposed' and created_at > now() - interval '1 day'
    returning id, tool, input, title`;
  return r ?? null;
}

export const closeAction = async (db: Db, id: string, ok: boolean): Promise<void> => {
  await db`update public.agent_actions set status = ${ok ? "done" : "failed"} where id = ${id} and status = 'running'`;
};

// ───────────────────────────── learning and care ─────────────────────────────

/** A question it could not answer (no personal data: the assistant writes it in general words). */
export async function noteGap(db: Db, audience: Audience, question: string): Promise<void> {
  await db`insert into public.agent_gaps (audience, question) values (${audience}, ${question})
           on conflict (audience, question) do update set asked = public.agent_gaps.asked + 1, last_asked_at = now(), resolved = false`;
}

export const MAX_MEMORIES = 20;
export const listMemories = (db: Db, userId: string, audience: Audience): Promise<{ id: string; fact: string }[]> =>
  db<{ id: string; fact: string }[]>`select id, fact from public.agent_memories where user_id = ${userId} and audience = ${audience} order by created_at desc limit ${MAX_MEMORIES}`;

export async function saveMemory(db: Db, userId: string, audience: Audience, fact: string): Promise<void> {
  await db`insert into public.agent_memories (user_id, audience, fact) values (${userId}, ${audience}, ${fact}) on conflict (user_id, audience, fact) do update set created_at = now()`;
  await db`delete from public.agent_memories where user_id = ${userId} and audience = ${audience} and id not in
             (select id from public.agent_memories where user_id = ${userId} and audience = ${audience} order by created_at desc limit ${MAX_MEMORIES})`;
}

export async function forgetMemories(db: Db, userId: string, audience: Audience | null, ids: string[] | null): Promise<number> {
  const rows = await db`delete from public.agent_memories where user_id = ${userId} and (${audience}::text is null or audience = ${audience}) and (${ids === null} or id = any(${ids ?? []}::uuid[])) returning 1`;
  return rows.length;
}

export async function markHandedOver(db: Db, conversationId: string): Promise<void> {
  await db`update public.agent_conversations set handed_over = true where id = ${conversationId}`;
}

export async function rateConversation(db: Db, key: { id: string; secret: string }, rating: 1 | -1): Promise<void> {
  await db`update public.agent_conversations set rating = ${rating} where id = ${key.id} and secret_hash = ${hash(key.secret)}`;
}

export async function purgeOldChats(db: Db): Promise<number> {
  const [r] = await db<{ ready: boolean }[]>`select to_regclass('public.agent_memories') is not null as ready`;
  if (!r?.ready) return 0; // the website can go online before its database update
  const rows = await db`delete from public.agent_conversations where updated_at < now() - make_interval(days => ${RETENTION_DAYS}) returning 1`;
  await db`delete from public.agent_memories where created_at < now() - interval '1 year'`;
  await db`delete from public.agent_usage where day < current_date - 400`;
  return rows.length;
}
