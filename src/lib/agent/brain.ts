/**
 * The assistant's thinking loop: the model reads the chat, looks things up or prepares changes with our tools, reads the
 * results, and goes on until it can answer. One call = one answer.
 *
 * What was sent once is only ever added to, never edited: then the host can reuse what it has already read, which is
 * faster and five times cheaper.
 */
import { MAX_STEPS } from "./config";
import { logError } from "../log";
import { askModel, CHECK, type Message, ModelError, type ModelLine, type Reply, type ToolResult, type ToolUse, turnedAway, UNUSABLE } from "./model";
import { reviewAnswer } from "./review";
import { type AgentTool, type Proposal, resultText, type ToolContext, type ToolDefinition, ToolProblem } from "./tool";

export interface TurnInput {
  lines: readonly ModelLine[];
  system: string;
  definitions: ToolDefinition[];
  tools: readonly AgentTool[];
  history: Message[];
  /** This turn's new messages: what the person said, and the app's note about where they are. */
  added: Message[];
  ctx: ToolContext;
  /** Records the cost (millionths of a dollar); false = today's limit is reached. */
  spend(micros: number): Promise<boolean>;
  mayContinue(): Promise<boolean>;
  /** Stores a change that waits for the person's button; returns its id. */
  propose(tool: string, input: unknown, p: Proposal): Promise<string>;
  /** ms since epoch: no new round starts after it. */
  deadline: number;
  /** ms since epoch: a reply still being written then is cut off, so there is time left to save the chat. */
  hardStop: number;
  signal?: AbortSignal;
}

export type Outcome = "answered" | "refused" | "off" | "limit" | "timeout" | "too-long" | "busy" | "failed" | "left";
export interface TurnResult {
  outcome: Outcome;
  /** To store, in order. Empty when nothing usable came of this turn. */
  messages: Message[];
  /** Who answered last. */
  model?: string;
  /** "off": the host turns everyone away, and why. */
  trouble?: ModelError;
}

export async function runTurn(t: TurnInput): Promise<TurnResult> {
  const kept: Message[] = [...t.added];
  /** Only complete rounds are worth keeping: a question without a reply would break the next one. */
  let rounds = 0;
  let reviewed = false;
  let model: string | undefined;
  /** What it did in this answer, and how often it wanted to do the same again. */
  const done = new Map<string, number>();
  let circles = 0;
  /** Tools it keeps repeating: taken away for the rest of this answer. If that doesn't help, it has to answer. */
  const worn = new Set<string>();
  let nudged = false;
  t.ctx.sources = () => sourcesOf(t, kept);
  const stop = (outcome: Outcome): TurnResult => ({ outcome, model, messages: outcome === "answered" || (rounds > 0 && outcome !== "refused") ? kept : [] });

  for (let step = 0; step < MAX_STEPS; step++) {
    if (t.signal?.aborted) return stop("left");
    if (Date.now() > t.deadline) return stop("timeout");
    if (!(await t.mayContinue())) return stop("limit");

    let reply: Reply;
    try {
      reply = await ask(worn.size ? { ...t, definitions: t.definitions.filter((d) => !worn.has(d.name)) } : t, [...t.history, ...kept], circles >= 4);
    } catch (e) {
      if (t.signal?.aborted) return stop("left");
      if (Date.now() >= t.hardStop - 100) return stop("timeout");
      if (e instanceof ModelError && e.message === UNUSABLE && !nudged) {
        // The same question again brings the same muddle: say what is missing instead.
        nudged = true;
        kept.push({ role: "user", content: `${CHECK} the person has not received your last reply, because it was empty or not written as words. Answer them now in plain sentences, from what you already looked up, without mentioning this check.]` });
        continue;
      }
      if (e instanceof ModelError && (e.status === 429 || e.status === 503)) return stop("busy");
      logError("[agent] no reply", e);
      return turnedAway(e) ? { ...stop("off"), trouble: e } : stop("failed");
    }
    model = reply.model;
    const withinLimit = await t.spend(reply.cost);
    const calls = reply.content.filter((x): x is ToolUse => x.type === "tool_use");

    if (reply.stop === "refused") return stop("refused");
    // Cut off: a half-written call must not run, and half an answer must not go back into the chat.
    if (reply.stop === "length") return stop("too-long");
    if (reply.stop === "answer") {
      kept.push({ role: "assistant", content: reply.content });
      const answer = reply.content.map((x) => (x.type === "text" ? x.text : "")).join("");
      const problem = reviewed || !withinLimit ? null : reviewAnswer(answer, sourcesOf(t, kept.slice(0, -1)), t.ctx.audience === "owner");
      if (!problem) return stop("answered");
      // Once: the reviewer sends the answer back, and what was already on screen is taken away again.
      reviewed = true;
      t.ctx.emit({ t: "rewind", chars: answer.length });
      t.ctx.emit({ t: "doing", label: "Checking my answer" });
      kept.push({ role: "user", content: `${CHECK} the person has not received this answer, because ${problem}. Look it up or leave it out, then write the whole answer again without mentioning this check.]` });
      continue;
    }

    // "Let me look..." disappears again: the steps are on screen, and it would say the same twice.
    const early = reply.content.reduce((n, x) => n + (x.type === "text" ? x.text.length : 0), 0);
    if (early) t.ctx.emit({ t: "rewind", chars: early });
    for (const label of new Set(calls.map((c) => t.tools.find((x) => x.name === c.name)?.doing))) if (label) t.ctx.emit({ t: "doing", label });
    const results = await Promise.all(calls.map((c) => {
      const [same, often] = [`${c.name} ${JSON.stringify(c.input)}`, c.name].map((k) => {
        done.set(k, (done.get(k) ?? 0) + 1);
        return done.get(k)!;
      }) as [number, number];
      if (same === 1 && often <= (t.tools.find((x) => x.name === c.name)?.atMost ?? Infinity)) return useTool(t, c);
      if (++circles >= 2) worn.add(c.name); // a second time would show it twice, or put it in the cart twice
      return { type: "tool_result" as const, tool_use_id: c.id, content: "You already did this for this answer; it worked and nothing has changed since. Don't do it again: write your answer to the person now." };
    }));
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

/** One request, written to the chat as it comes. Trouble on the way is tried again, twice. */
async function ask(t: TurnInput, messages: Message[], answerNow: boolean): Promise<Reply> {
  const tooLate = AbortSignal.timeout(Math.max(1000, t.hardStop - Date.now()));
  const signal = t.signal ? AbortSignal.any([t.signal, tooLate]) : tooLate;
  for (let attempt = 0; ; attempt++) {
    let shown = 0;
    try {
      return await askModel(t.lines, {
        system: t.system, tools: t.definitions, names: t.tools.map((x) => x.name), messages, signal, session: t.ctx.conversationId, answerNow,
        onText(text) {
          shown += text.length;
          t.ctx.emit({ t: "text", text });
        },
      });
    } catch (e) {
      if (!(e instanceof ModelError)) throw e;
      // Begun is paid for: count it, or closing the window again and again would get around the daily limit.
      if (e.cost) await t.spend(e.cost);
      const worthIt = (e.status === 0 && (e.message !== UNUSABLE || attempt < 1)) || e.status === 408 || e.status === 429 || e.status >= 500;
      const again = !signal.aborted && worthIt && attempt < 2;
      // What was already on screen of a muddled reply goes, also when there is no further try.
      if (shown && (again || e.message === UNUSABLE)) t.ctx.emit({ t: "rewind", chars: shown });
      if (!again) throw e;
      if (e.status) await new Promise((r) => setTimeout(r, (t.lines[0]?.fetch ? 1 : 1500) * (attempt + 1)));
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
      return answer("NOT DONE YET, only prepared. The person now sees this change with a button. Tell them in one short sentence to check it and press the button; don't write that you changed, set, closed or sent anything. You will be told what they chose.");
    }
    return answer(resultText(await tool.run(input.data as never, t.ctx)));
  } catch (e) {
    if (e instanceof ToolProblem) return answer(e.message, true);
    logError(`[agent] tool ${call.name}`, e);
    return answer("This didn't work because of a technical problem. Don't guess the answer; say it isn't available right now or offer to contact the team.", true);
  }
}
