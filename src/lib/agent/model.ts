/**
 * The line to Goldie's language model, over the common "chat completions" format. Open models, no keys on the live site.
 *
 * Live, on Vercel, in this order (the next one answers when one turns us away):
 * 1. NVIDIA Nemotron through Vercel's AI Gateway. Works as soon as a payment card is on file at Vercel. Only companies
 *    that don't train on the chats and have a no-storage agreement with Vercel may run it.
 * 2. Google Gemma on the free daily part of the shop's own Cloudflare account, through a small Worker of ours.
 * Both recognise the website by the token Vercel signs for every request to our server.
 *
 * On this computer, for tests only: NVIDIA's trial service with NVIDIA_API_KEY. Its terms forbid real visitors and
 * personal data (API Trial Terms of Service, 1.2, 2.6 and 4.3), so a deployed website never uses it.
 */
import { readCommands, Speech } from "./speech";
import { costMicros, FREE_MODEL, MODEL, type Price, type TokenUse } from "./config";
import type { ToolDefinition } from "./tool";

// ───────────────────────────── what a chat looks like (also how it is stored) ─────────────────────────────

export interface TextBlock {
  type: "text";
  text: string;
}
export interface ToolUse {
  type: "tool_use";
  id: string;
  name: string;
  input: unknown;
}
export interface ToolResult {
  type: "tool_result";
  tool_use_id: string;
  content: string;
  is_error?: boolean;
}
export type Message =
  | { role: "user"; content: string | (TextBlock | ToolResult)[] }
  /** The app's own note about the message before it. */
  | { role: "system"; content: string }
  | { role: "assistant"; content: (TextBlock | ToolUse)[] };

export interface Reply {
  content: (TextBlock | ToolUse)[];
  stop: "answer" | "tools" | "length" | "refused";
  /** Millionths of a dollar. */
  cost: number;
  /** Who answered. */
  model: string;
}

// ───────────────────────────── where it runs ─────────────────────────────

export interface ModelLine {
  url: string;
  token: string;
  model: string;
  price: Price;
  extra: Record<string, unknown>;
  /** Tests put their stand-in here. */
  fetch?: typeof fetch;
}

type Env = Partial<NodeJS.ProcessEnv>;

/** Can answers be given here at all? The pages ask this when they are built, long before anyone writes. */
export const modelReady = (env: Env = process.env): boolean => !!(env.VERCEL || env.AGENT_STAND_IN_URL || env.NVIDIA_API_KEY);

/** `vercelToken`: the header "x-vercel-oidc-token" of the request being answered (it changes every hour). */
export function modelLines(vercelToken: string | null, env: Env = process.env): ModelLine[] {
  if (env.VERCEL) {
    if (!vercelToken) return [];
    return [
      { url: "https://ai-gateway.vercel.sh/v1", token: vercelToken, model: MODEL.id, price: MODEL.price, extra: { reasoning: { effort: "high" }, providerOptions: { gateway: { only: ["togetherai", "baseten"], disallowPromptTraining: true } } } },
      { url: FREE_MODEL.url, token: vercelToken, model: FREE_MODEL.id, price: FREE_MODEL.price, extra: FREE_MODEL.extra },
    ];
  }
  if (env.AGENT_STAND_IN_URL) return [{ url: env.AGENT_STAND_IN_URL, token: "stand-in", model: MODEL.id, price: MODEL.price, extra: {} }];
  if (env.NVIDIA_API_KEY) return [{ url: "https://integrate.api.nvidia.com/v1", token: env.NVIDIA_API_KEY.trim(), model: MODEL.trialId, price: MODEL.price, extra: { reasoning_effort: "high" } }];
  return [];
}

// ───────────────────────────── who answers ─────────────────────────────

/** Refused for everyone (no card, no credit, not recognised, model gone), not just busy or a broken line. */
export const turnedAway = (e: unknown): e is ModelError => e instanceof ModelError && [401, 402, 403, 404, 410].includes(e.status);
/** The free part of the day is used up; it starts again at midnight UTC. */
export const usedUpToday = (e: ModelError): boolean => e.status === 402 && e.message.includes("daily_free_part_used");
export const nextMidnight = (now = Date.now()): number => new Date(now).setUTCHours(24, 0, 0, 0);

/** Who turned us away is not asked again for a while. Per server; forgetting it only costs one short extra request. */
const resting = new Map<string, number>();
export const wakeAll = (): void => resting.clear();

/** Asks the first one that is willing. */
export async function askModel(lines: readonly ModelLine[], o: AskOptions): Promise<Reply> {
  const awake = lines.filter((l) => (resting.get(l.url) ?? 0) <= Date.now());
  let refused: unknown = new ModelError("no model", 0);
  for (const line of awake.length ? awake : lines) {
    try {
      return await askOne(line, o);
    } catch (e) {
      if (!turnedAway(e)) throw e;
      resting.set(line.url, usedUpToday(e) ? nextMidnight() : Date.now() + 60 * 60_000);
      refused = e;
    }
  }
  throw refused;
}

// ───────────────────────────── one request ─────────────────────────────

export class ModelError extends Error {
  override name = "ModelError";
  constructor(
    message: string,
    /** HTTP status; 0 = the connection or the reply itself was broken. */
    readonly status: number,
    /** What the reply cost although it broke off, in millionths of a dollar. */
    readonly cost = 0,
  ) {
    super(message);
  }
}

/** What the owner should do about it, in plain words. */
export function modelTrouble(e: unknown): string {
  const status = e instanceof ModelError ? e.status : 0;
  if (e instanceof ModelError && usedUpToday(e)) return "Today's free part is used up. Goldie comes back by itself after midnight (UTC). For more answers a day, add a payment card at vercel.com, AI Gateway: then NVIDIA Nemotron answers first.";
  if (status === 404 || status === 410) return "This model isn't offered any more. Goldie needs a new one.";
  if (status === 403 && e instanceof Error && /verif/i.test(e.message)) return "Vercel wants a payment card on file before it gives the free credit. Open vercel.com, AI Gateway, and add one. Nothing is charged unless you buy credit.";
  if (status === 402 || status === 403) return "Vercel says there is no credit left for this model. Open vercel.com, AI Gateway: wait for next month's free credit or buy some.";
  if (status === 401) return "Vercel didn't recognise the website. In the project's settings under Security, OIDC tokens must be on.";
  if (status === 429) return "Too many questions at once for the free credit. Try again in a minute.";
  return "The model didn't answer. Try again in a minute.";
}

/** The reply came, but was empty or a tool call written as text. */
export const UNUSABLE = "unusable reply";

export interface AskOptions {
  system: string;
  tools: readonly ToolDefinition[];
  /** Names of all tools, also of those it may not use now: people must not see them (speech.ts). */
  names?: readonly string[];
  /** No more tools: it has to answer now. */
  answerNow?: boolean;
  /** The same for a whole chat: the host then finds what it has already read, which is faster. */
  session?: string;
  messages: readonly Message[];
  signal: AbortSignal;
  onText(text: string): void;
}

/** The app's notes stand in square brackets before what the person wrote, so nobody may open such a bracket themselves. */
const spoken = (s: string) => s.replace(/\[(?=\s*(?:note from the app|check by the app))/gi, "(");

/** Our chat → the common format. Neighbouring messages of one side become one: not every host accepts two in a row. */
export function toWire(system: string, messages: readonly Message[]): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [{ role: "system", content: system }];
  const person = (text: string) => {
    const last = out.at(-1)!;
    if (last.role !== "user") out.push({ role: "user", content: text });
    else last.content = `${String(last.content)}\n\n${text}`;
  };
  for (const [i, m] of messages.entries()) {
    if (m.role === "system") continue; // written together with the message before it, below
    if (m.role === "assistant") {
      const text = m.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
      const calls = m.content.flatMap((b) => (b.type === "tool_use" ? [{ id: b.id, type: "function", function: { name: b.name, arguments: JSON.stringify(isObject(b.input) ? b.input : {}) } }] : []));
      out.push({ role: "assistant", content: text || (calls.length ? "" : "…"), ...(calls.length ? { tool_calls: calls } : {}) });
      continue;
    }
    const blocks = typeof m.content === "string" ? [{ type: "text" as const, text: m.content }] : m.content;
    for (const b of blocks) if (b.type === "tool_result") out.push({ role: "tool", tool_call_id: b.tool_use_id, content: b.is_error ? `Problem: ${b.content}` : b.content });
    const checked = typeof m.content === "string" && m.content.startsWith(CHECK);
    const text = blocks.flatMap((b) => (b.type === "text" ? [checked ? b.text : spoken(b.text)] : [])).join("\n\n");
    const note = messages[i + 1]?.role === "system" ? `[${String(messages[i + 1]!.content)}]\n\n` : "";
    if (text) person(note + text);
  }
  return out;
}
const isObject = (v: unknown): v is object => typeof v === "object" && v !== null && !Array.isArray(v);
/** How the reviewer's message begins. Only the app writes it: see `spoken`. */
export const CHECK = "[Check by the app:";

interface Chunk {
  choices?: { delta?: { content?: string | null; tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[] }; finish_reason?: string | null }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } | null } | null;
  error?: { message?: string } | string;
}

/** Sends the chat and reads the reply as it is written. Throws ModelError; what was thought is never shown or kept. */
async function askOne(line: ModelLine, o: AskOptions): Promise<Reply> {
  const body = JSON.stringify({
    model: line.model, stream: true, stream_options: { include_usage: true }, max_tokens: 8000, ...line.extra,
    messages: toWire(o.system, o.messages),
    ...(o.tools.length ? { tools: o.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } })), ...(o.answerNow ? { tool_choice: "none" } : {}) } : {}),
  });
  const res = await (line.fetch ?? fetch)(`${line.url}/chat/completions`, { method: "POST", headers: { authorization: `Bearer ${line.token}`, "content-type": "application/json", ...(o.session ? { "x-session-affinity": o.session } : {}) }, body, signal: o.signal }).catch((e: unknown) => {
    throw new ModelError(`no connection: ${e instanceof Error ? e.name : "unknown"}`, 0);
  });
  if (!res.ok || !res.body) throw new ModelError((await res.text().catch(() => "")).slice(0, 400) || "no answer", res.status || 502);

  const speech = new Speech((o.names ?? o.tools.map((t) => t.name)).filter((n) => n.includes("_")), o.onText);
  let text = "", thought = 0, finish: string | null = null, usage: Chunk["usage"] = null;
  const calls: { id: string; name: string; args: string }[] = [];
  /** Place in the reply → the call being written there. Some hosts give two calls the same place. */
  const open = new Map<number, (typeof calls)[number]>();
  // Hosts count at the very end. If it breaks off before that, about four letters make one token.
  const tokens = (): TokenUse => {
    if (usage) {
      const cached = usage.prompt_tokens_details?.cached_tokens ?? 0;
      return { input: Math.max(0, (usage.prompt_tokens ?? 0) - cached), cached, output: usage.completion_tokens ?? 0 };
    }
    return { input: Math.ceil(body.length / 4), cached: 0, output: Math.ceil((text.length + thought + calls.reduce((n, c) => n + c.args.length, 0)) / 4) };
  };
  const cost = () => costMicros(tokens(), line.price);
  const read = (l: string) => {
    if (!l.startsWith("data:")) return;
    const data = l.slice(5).trim();
    if (!data || data === "[DONE]") return;
    const c = JSON.parse(data) as Chunk;
    if (c.error) throw new Error(typeof c.error === "string" ? c.error : (c.error.message ?? "error in the reply"));
    if (c.usage?.prompt_tokens) usage = c.usage; // some hosts send a count with every word; the whole count names the question too
    const choice = c.choices?.[0];
    if (!choice) return;
    if (choice.finish_reason) finish = choice.finish_reason;
    for (const [k, v] of Object.entries(choice.delta ?? {})) if (k.startsWith("reasoning") && typeof v === "string") thought += v.length;
    for (const t of choice.delta?.tool_calls ?? []) {
      const place = t.index ?? 0;
      let call = open.get(place);
      if (!call || (t.id && call.id && t.id !== call.id)) {
        call = { id: "", name: "", args: "" };
        open.set(place, call);
        calls.push(call);
      }
      if (t.id) call.id = t.id;
      if (t.function?.name) call.name = t.function.name;
      call.args += t.function?.arguments ?? "";
    }
    const said = choice.delta?.content;
    if (said) {
      text += said;
      speech.add(said);
    }
  };

  try {
    const decoder = new TextDecoder();
    let rest = "";
    for await (const piece of res.body as unknown as AsyncIterable<Uint8Array>) {
      const lines = (rest + decoder.decode(piece, { stream: true })).split("\n");
      rest = lines.pop()!;
      lines.forEach(read);
    }
    read(rest);
  } catch (e) {
    throw new ModelError(`reply broke off: ${e instanceof Error ? e.message : "unknown"}`, 0, cost());
  }
  if (!finish) throw new ModelError("reply broke off without an end", 0, cost());
  speech.end();
  // A tool command written as text (speech.ts): do what it says if it can be read. If not, or if nothing came, that is no answer.
  const whole = finish !== "length" && finish !== "content_filter";
  if (whole && speech.stuck && !calls.length && !o.answerNow) calls.push(...readCommands(text, o.tools.map((t) => t.name)).map((c) => ({ id: `call_${crypto.randomUUID().slice(0, 8)}`, ...c })));
  if (whole && !calls.length && (speech.stuck || !text.trim())) throw new ModelError(UNUSABLE, 0, cost());

  return {
    content: [...(speech.said ? [{ type: "text" as const, text: speech.said }] : []), ...calls.map((c, i) => ({ type: "tool_use" as const, id: c.id || `call_${i}`, name: c.name, input: parsed(c.args) }))],
    stop: finish === "length" ? "length" : finish === "content_filter" ? "refused" : calls.length ? "tools" : "answer",
    cost: cost(),
    model: line.model,
  };
}

/** Broken input becomes something every tool refuses, so the model is told and tries again. */
function parsed(args: string): unknown {
  try {
    const v: unknown = args.trim() ? JSON.parse(args) : {};
    return isObject(v) ? v : "not a JSON object";
  } catch {
    return "not valid JSON";
  }
}
