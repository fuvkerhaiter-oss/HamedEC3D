/** What the owner sees of the assistant: costs, chats and the questions it had no answer to. */
import type { Db } from "../db/client";
import type { Audience } from "./events";

export interface AgentNumbers {
  todayMicros: number;
  monthMicros: number;
  monthAnswers: number;
  chats: number;
  good: number;
  bad: number;
  handedOver: number;
}

export async function agentNumbers(db: Db): Promise<AgentNumbers> {
  const [[u], [c]] = await Promise.all([
    db<{ today: number; month: number; answers: number }[]>`
      select coalesce(sum(cost_micros) filter (where day = (now() at time zone 'utc')::date), 0)::bigint as today, coalesce(sum(cost_micros), 0)::bigint as month, coalesce(sum(answers), 0)::int as answers
        from public.agent_usage where day > (now() at time zone 'utc')::date - 30`,
    db<{ chats: number; good: number; bad: number; handed: number }[]>`
      select count(*) filter (where turns > 0)::int as chats, count(*) filter (where rating = 1)::int as good, count(*) filter (where rating = -1)::int as bad, count(*) filter (where handed_over)::int as handed
        from public.agent_conversations where updated_at > now() - interval '30 days'`,
  ]);
  return { todayMicros: Number(u!.today), monthMicros: Number(u!.month), monthAnswers: u!.answers, chats: c!.chats, good: c!.good, bad: c!.bad, handedOver: c!.handed };
}

export interface AgentGap {
  id: string;
  audience: Audience;
  question: string;
  asked: number;
}
export const openGaps = (db: Db): Promise<AgentGap[]> => db<AgentGap[]>`select id, audience, question, asked from public.agent_gaps where not resolved order by asked desc, last_asked_at desc limit 50`;
export const resolveGap = async (db: Db, id: string): Promise<void> => {
  await db`update public.agent_gaps set resolved = true where id = ${id}`;
};

export interface ChatRow {
  id: string;
  audience: Audience;
  turns: number;
  rating: number | null;
  handed_over: boolean;
  cost_micros: number;
  updated_at: Date;
  first: string | null;
}
export async function recentChats(db: Db): Promise<ChatRow[]> {
  const rows = await db<(Omit<ChatRow, "first"> & { first: unknown })[]>`
    select c.id, c.audience, c.turns, c.rating, c.handed_over, c.cost_micros, c.updated_at,
           (select m.content from public.agent_messages m where m.conversation_id = c.id and m.role = 'user' order by m.id limit 1) as first
      from public.agent_conversations c where c.turns > 0 order by c.updated_at desc limit 50`;
  return rows.map((r) => ({ ...r, cost_micros: Number(r.cost_micros), first: linesOf("user", r.first).find((l) => l.who === "person")?.text.slice(0, 140) ?? null }));
}

export interface ChatLine {
  who: "person" | "assistant" | "tool" | "app";
  text: string;
}

/** Stored message → what a human wants to read. */
export function linesOf(role: string, content: unknown): ChatLine[] {
  const who = role === "assistant" ? "assistant" : "person";
  if (role === "system") return [];
  if (typeof content === "string") return [{ who: content.startsWith("[Check by the app") ? "app" : who, text: content }];
  if (!Array.isArray(content)) return [];
  return (content as { type: string; text?: string; name?: string; input?: unknown; content?: unknown; is_error?: boolean }[]).flatMap((b): ChatLine[] => {
    if (b.type === "text" && b.text) return [{ who: b.text.startsWith("[Kept from my earlier chats") ? "app" : who, text: b.text }];
    if (b.type === "tool_use") return [{ who: "tool", text: `${b.name} ${JSON.stringify(b.input)}` }];
    if (b.type === "tool_result") return [{ who: "tool", text: `${b.is_error ? "Problem: " : "→ "}${(typeof b.content === "string" ? b.content : JSON.stringify(b.content)).slice(0, 700)}` }];
    return [];
  });
}

export async function readChat(db: Db, id: string): Promise<{ chat: { audience: Audience; model: string; updated_at: Date; cost_micros: number }; lines: ChatLine[] } | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [chat] = await db<{ audience: Audience; model: string; updated_at: Date; cost_micros: number }[]>`select audience, model, updated_at, cost_micros from public.agent_conversations where id = ${id}`;
  if (!chat) return null;
  const rows = await db<{ role: string; content: unknown }[]>`select role, content from public.agent_messages where conversation_id = ${id} order by id`;
  return { chat, lines: rows.flatMap((r) => linesOf(r.role, r.content)) };
}
