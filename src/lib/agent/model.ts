/**
 * The line to Goldie's language model: NVIDIA Nemotron, an open model, over the common "chat completions" format.
 *
 * Live, on Vercel: Vercel's AI Gateway. There is no key to keep: Vercel signs every request to our server with a token
 * that proves which website it is. Only companies that don't train on the chats and have a no-storage agreement with
 * Vercel may run the model.
 * On this computer, for tests only: NVIDIA's trial service with NVIDIA_API_KEY. Its terms forbid real visitors and
 * personal data (API Trial Terms of Service, 1.2, 2.6 and 4.3), so a deployed website never uses it.
 */
import { MODEL, type TokenUse } from "./config";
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
  usage: TokenUse;
}

// ───────────────────────────── where it runs ─────────────────────────────

export interface ModelLine {
  url: string;
  token: string;
  model: string;
  extra: Record<string, unknown>;
  /** Tests put their stand-in here. */
  fetch?: typeof fetch;
}

type Env = Partial<NodeJS.ProcessEnv>;

/** Can answers be given here at all? The pages ask this when they are built, long before anyone writes. */
export const modelReady = (env: Env = process.env): boolean => !!(env.VERCEL || env.AGENT_STAND_IN_URL || env.NVIDIA_API_KEY);

/** `vercelToken`: the header "x-vercel-oidc-token" of the request being answered (it changes every hour). */
export function modelLine(vercelToken: string | null, env: Env = process.env): ModelLine | null {
  if (env.VERCEL) {
    if (!vercelToken) return null;
    return {
      url: "https://ai-gateway.vercel.sh/v1", token: vercelToken, model: MODEL.id,
      extra: { reasoning: { effort: "high" }, providerOptions: { gateway: { only: ["togetherai", "baseten"], disallowPromptTraining: true } } },
    };
  }
  if (env.AGENT_STAND_IN_URL) return { url: env.AGENT_STAND_IN_URL, token: "stand-in", model: MODEL.id, extra: {} };
  if (env.NVIDIA_API_KEY) return { url: "https://integrate.api.nvidia.com/v1", token: env.NVIDIA_API_KEY.trim(), model: MODEL.trialId, extra: { reasoning_effort: "high" } };
  return null;
}

// ───────────────────────────── one request ─────────────────────────────

export class ModelError extends Error {
  override name = "ModelError";
  constructor(
    message: string,
    /** HTTP status; 0 = the connection or the reply itself was broken. */
    readonly status: number,
    /** What the reply cost although it broke off. */
    readonly used: TokenUse | null = null,
  ) {
    super(message);
  }
}

/** What the owner should do about it, in plain words. */
export function modelTrouble(e: unknown): string {
  const status = e instanceof ModelError ? e.status : 0;
  if (status === 403 && e instanceof Error && /verif/i.test(e.message)) return "Vercel wants a payment card on file before it gives the free credit. Open vercel.com, AI Gateway, and add one. Nothing is charged unless you buy credit.";
  if (status === 402 || status === 403) return "Vercel says there is no credit left for this model. Open vercel.com, AI Gateway: wait for next month's free credit or buy some.";
  if (status === 401) return "Vercel didn't recognise the website. In the project's settings under Security, OIDC tokens must be on.";
  if (status === 429) return "Too many questions at once for the free credit. Try again in a minute.";
  return "The model didn't answer. Try again in a minute.";
}

export interface AskOptions {
  system: string;
  tools: readonly ToolDefinition[];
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
      const calls = m.content.flatMap((b) => (b.type === "tool_use" ? [{ id: b.id, type: "function", function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } }] : []));
      out.push({ role: "assistant", content: text || (calls.length ? null : "…"), ...(calls.length ? { tool_calls: calls } : {}) });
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
/** How the reviewer's message begins. Only the app writes it: see `spoken`. */
export const CHECK = "[Check by the app:";

interface Chunk {
  choices?: { delta?: { content?: string | null; tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[] }; finish_reason?: string | null }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } | null } | null;
  error?: { message?: string } | string;
}

/** Sends the chat and reads the reply as it is written. Throws ModelError; what was thought is never shown or kept. */
export async function askModel(line: ModelLine, o: AskOptions): Promise<Reply> {
  const body = JSON.stringify({
    model: line.model, stream: true, stream_options: { include_usage: true }, max_tokens: 8000, ...line.extra,
    messages: toWire(o.system, o.messages),
    ...(o.tools.length ? { tools: o.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } })) } : {}),
  });
  const res = await (line.fetch ?? fetch)(`${line.url}/chat/completions`, { method: "POST", headers: { authorization: `Bearer ${line.token}`, "content-type": "application/json" }, body, signal: o.signal }).catch((e: unknown) => {
    throw new ModelError(`no connection: ${e instanceof Error ? e.name : "unknown"}`, 0);
  });
  if (!res.ok || !res.body) throw new ModelError((await res.text().catch(() => "")).slice(0, 400) || "no answer", res.status || 502);

  let text = "", thought = 0, finish: string | null = null, usage: Chunk["usage"] = null;
  const calls: { id: string; name: string; args: string }[] = [];
  // Hosts count at the very end. If it breaks off before that, about four letters make one token.
  const used = (): TokenUse => {
    if (usage) {
      const cached = usage.prompt_tokens_details?.cached_tokens ?? 0;
      return { input: Math.max(0, (usage.prompt_tokens ?? 0) - cached), cached, output: usage.completion_tokens ?? 0 };
    }
    return { input: Math.ceil(body.length / 4), cached: 0, output: Math.ceil((text.length + thought + calls.reduce((n, c) => n + c.args.length, 0)) / 4) };
  };
  const read = (l: string) => {
    if (!l.startsWith("data:")) return;
    const data = l.slice(5).trim();
    if (!data || data === "[DONE]") return;
    const c = JSON.parse(data) as Chunk;
    if (c.error) throw new Error(typeof c.error === "string" ? c.error : (c.error.message ?? "error in the reply"));
    if (c.usage) usage = c.usage;
    const choice = c.choices?.[0];
    if (!choice) return;
    if (choice.finish_reason) finish = choice.finish_reason;
    for (const [k, v] of Object.entries(choice.delta ?? {})) if (k.startsWith("reasoning") && typeof v === "string") thought += v.length;
    for (const t of choice.delta?.tool_calls ?? []) {
      const call = (calls[t.index ?? 0] ??= { id: "", name: "", args: "" });
      if (t.id) call.id = t.id;
      if (t.function?.name) call.name = t.function.name;
      call.args += t.function?.arguments ?? "";
    }
    const said = choice.delta?.content;
    if (said) {
      text += said;
      o.onText(said);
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
    throw new ModelError(`reply broke off: ${e instanceof Error ? e.message : "unknown"}`, 0, used());
  }
  if (!finish) throw new ModelError("reply broke off without an end", 0, used());
  // Now and then a model writes its tool call as text ("<<<show_products(...)>>>"), or nothing at all: that is no answer.
  const wanted = calls.filter(Boolean);
  if (finish !== "length" && finish !== "content_filter" && !wanted.length && (!text.trim() || writesTools(text, o.tools))) throw new ModelError("unusable reply", 0, used());

  return {
    content: [...(text ? [{ type: "text" as const, text }] : []), ...wanted.map((c, i) => ({ type: "tool_use" as const, id: c.id || `call_${i}`, name: c.name, input: parsed(c.args) }))],
    stop: finish === "length" ? "length" : finish === "content_filter" ? "refused" : wanted.length ? "tools" : "answer",
    usage: used(),
  };
}

/** Names like show_products are never words for a person. */
const writesTools = (text: string, tools: readonly ToolDefinition[]) => /<\/?(?:tool_call|function|think)\b|<<</.test(text) || tools.some((t) => t.name.includes("_") && text.includes(t.name));

/** Broken input becomes something every tool refuses, so the model is told and tries again. */
function parsed(args: string): unknown {
  try {
    return args.trim() ? JSON.parse(args) : {};
  } catch {
    return "not valid JSON";
  }
}
