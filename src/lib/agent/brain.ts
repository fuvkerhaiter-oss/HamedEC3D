/**
 * The assistant's thinking loop: Claude reads the chat, looks things up or prepares changes with our tools, reads the
 * results, and goes on until it can answer. One call = one answer.
 *
 * Rules the API sets for this model family: what was sent once is only ever added to (never edited), replies go back
 * exactly as they came, and tools run only when the reply ended with stop_reason "tool_use".
 */
import Anthropic from "@anthropic-ai/sdk";
import { MAX_STEPS, type TokenUse } from "./config";
import { logError } from "../log";
import { reviewAnswer } from "./review";
import { type AgentTool, type Proposal, resultText, type ToolContext, type ToolDefinition, ToolProblem } from "./tool";

type Message = Anthropic.Beta.Messages.BetaMessageParam;
type Reply = Anthropic.Beta.Messages.BetaMessage;
type ToolUse = Anthropic.Beta.Messages.BetaToolUseBlock;
type ToolResult = Anthropic.Beta.Messages.BetaToolResultBlockParam;

export interface TurnInput {
  client: Anthropic;
  model: string;
  system: string;
  definitions: ToolDefinition[];
  tools: readonly AgentTool[];
  history: Message[];
  /** This turn's new messages: what the person said, and the app's note about where they are. */
  added: Message[];
  ctx: ToolContext;
  /** Records the cost; false = today's limit is reached. */
  spend(use: TokenUse): Promise<boolean>;
  mayContinue(): Promise<boolean>;
  /** Stores a change that waits for the person's button; returns its id. */
  propose(tool: string, input: unknown, p: Proposal): Promise<string>;
  /** ms since epoch: no new round starts after it. */
  deadline: number;
  /** ms since epoch: a reply still being written then is cut off, so there is time left to save the chat. */
  hardStop: number;
  signal?: AbortSignal;
}

export type Outcome = "answered" | "refused" | "limit" | "timeout" | "too-long" | "busy" | "failed" | "left";
export interface TurnResult {
  outcome: Outcome;
  /** To store, in order. Empty when nothing usable came of this turn. */
  messages: Message[];
}

const BETAS = ["server-side-fallback-2026-07-01", "thinking-binding-controls-2026-08-01"];

export async function runTurn(t: TurnInput): Promise<TurnResult> {
  const kept: Message[] = [...t.added];
  /** Only complete rounds are worth keeping: a question without a reply would break the next one. */
  let rounds = 0;
  let reviewed = false;
  const stop = (outcome: Outcome): TurnResult => ({ outcome, messages: outcome === "answered" || (rounds > 0 && outcome !== "refused") ? kept : [] });

  for (let step = 0; step < MAX_STEPS; step++) {
    if (t.signal?.aborted) return stop("left");
    if (Date.now() > t.deadline) return stop("timeout");
    if (!(await t.mayContinue())) return stop("limit");

    let reply: Reply;
    try {
      reply = await ask(t, [...t.history, ...kept]);
    } catch (e) {
      if (t.signal?.aborted) return stop("left");
      if (Date.now() >= t.hardStop - 100) return stop("timeout");
      if (e instanceof Anthropic.RateLimitError || (e instanceof Anthropic.APIError && (e.status === 529 || e.status === 503))) return stop("busy");
      logError("[agent] no reply", e);
      return stop("failed");
    }
    const withinLimit = await t.spend(reply.usage);
    const calls = reply.content.filter((b): b is ToolUse => b.type === "tool_use");

    if (reply.stop_reason === "refusal") return stop("refused");
    if (reply.stop_reason === "pause_turn") {
      kept.push({ role: "assistant", content: reply.content });
      continue;
    }
    if (reply.stop_reason !== "tool_use") {
      // Cut off or not matching the tool's schema: a half-written call must not run, nor go back into the chat.
      if (calls.length || !reply.content.length) return stop(reply.stop_reason === "max_tokens" ? "too-long" : "failed");
      kept.push({ role: "assistant", content: reply.content });
      const answer = reply.content.map((x) => (x.type === "text" ? x.text : "")).join("");
      const problem = reviewed || !withinLimit ? null : reviewAnswer(answer, sourcesOf(t, kept.slice(0, -1)));
      if (!problem) return stop("answered");
      // Once: the reviewer sends the answer back, and what was already on screen is taken away again.
      reviewed = true;
      t.ctx.emit({ t: "rewind", chars: answer.length });
      t.ctx.emit({ t: "doing", label: "Checking my answer" });
      kept.push({ role: "user", content: `[Check by the app: the person has not received this answer, because ${problem}. Look it up or leave it out, then write the whole answer again without mentioning this check.]` });
      continue;
    }

    for (const label of new Set(calls.map((c) => t.tools.find((x) => x.name === c.name)?.doing))) if (label) t.ctx.emit({ t: "doing", label });
    const results = await Promise.all(calls.map((c) => useTool(t, c)));
    kept.push({ role: "assistant", content: reply.content }, { role: "user", content: results });
    rounds++;
    if (!withinLimit) return stop("limit");
  }
  return stop("too-long");
}

/** Every text the assistant had in front of it: what the person wrote, what its tools found, what the owner taught it. */
function sourcesOf(t: TurnInput, kept: Message[]): string[] {
  const out = [t.system];
  for (const m of [...t.history, ...kept]) {
    if (m.role === "assistant") continue;
    if (typeof m.content === "string") out.push(m.content);
    else for (const c of m.content ?? []) if (c.type === "text") out.push(c.text); else if (c.type === "tool_result") out.push(typeof c.content === "string" ? c.content : JSON.stringify(c.content));
  }
  return out;
}

/** One request, written to the chat as it comes. A connection that drops half-way is tried again. */
async function ask(t: TurnInput, messages: Message[]): Promise<Reply> {
  const tooLate = AbortSignal.timeout(Math.max(1000, t.hardStop - Date.now()));
  const signal = t.signal ? AbortSignal.any([t.signal, tooLate]) : tooLate;
  for (let attempt = 0; ; attempt++) {
    let shown = 0;
    const stream = t.client.beta.messages.stream(
      {
        model: t.model,
        max_tokens: 16_000,
        betas: BETAS,
        // When a safety check stops a harmless question by mistake, another Claude model answers it.
        fallbacks: "default",
        thinking: { type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } },
        output_config: { effort: "medium" },
        system: [{ type: "text", text: t.system, cache_control: { type: "ephemeral" } }],
        tools: t.definitions,
        cache_control: { type: "ephemeral" },
        messages,
      },
      { signal },
    );
    stream.on("text", (text) => {
      shown += text.length;
      t.ctx.emit({ t: "text", text });
    });
    try {
      return await stream.finalMessage();
    } catch (e) {
      // Begun is paid for: count it, or closing the window again and again would get around the daily limit.
      const begun = stream.currentMessage?.usage;
      if (begun) await t.spend(begun);
      // API errors were already retried by the SDK where that helps; the rest is a broken stream or broken JSON.
      if (signal.aborted || (e instanceof Anthropic.APIError && !(e instanceof Anthropic.APIConnectionError)) || attempt >= 2) throw e;
      if (shown) t.ctx.emit({ t: "rewind", chars: shown });
    }
  }
}

async function useTool(t: TurnInput, call: ToolUse): Promise<ToolResult> {
  const answer = (content: string, is_error = false): ToolResult => ({ type: "tool_result", tool_use_id: call.id, content, ...(is_error ? { is_error } : {}) });
  const tool = t.tools.find((x) => x.name === call.name);
  if (!tool) return answer("This tool doesn't exist any more.", true);
  const input = tool.input.safeParse(call.input);
  if (!input.success) return answer(`Invalid input: ${input.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ").slice(0, 600)}`, true);
  try {
    const proposal = (await tool.confirm?.(input.data as never, t.ctx)) ?? null;
    if (proposal) {
      const id = await t.propose(tool.name, input.data, proposal);
      t.ctx.show({ kind: "confirm", id, ...proposal });
      return answer("NOT DONE YET. The person now sees this change with a button. Tell them in one short sentence to check it and press the button. You will be told what they chose.");
    }
    return answer(resultText(await tool.run(input.data as never, t.ctx)));
  } catch (e) {
    if (e instanceof ToolProblem) return answer(e.message, true);
    logError(`[agent] tool ${call.name}`, e);
    return answer("This didn't work because of a technical problem. Don't guess the answer; say it isn't available right now or offer to contact the team.", true);
  }
}
