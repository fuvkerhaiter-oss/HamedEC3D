/** Stand-in for the model's host: our real client talks to it over the real streaming format. It says what the test scripted. */
import { MODEL } from "../../src/lib/agent/config";
import type { ModelLine } from "../../src/lib/agent/model";

export type Block = { text: string } | { tool: string; input: unknown } | { rawTool: string; json: string };
export interface Scripted {
  blocks?: Block[];
  stop?: string;
  /** HTTP error instead of an answer. As the last thing in a script it stays that way. */
  status?: number;
  /** All tool calls in the same place, told apart only by their id (some hosts do this). */
  samePlace?: boolean;
  /** The connection breaks after the first words. */
  drop?: boolean;
}
export interface Sent {
  model: string;
  tools: { function: { name: string; description: string; parameters: Record<string, unknown> } }[];
  messages: { role: string; content: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[]; tool_call_id?: string }[];
  [k: string]: unknown;
}

let callCount = 0;
/** What the host would send back for this script. */
export function reply(body: Sent, s: Scripted, n: number): Response {
  if (s.status) return Response.json({ error: { message: "scripted" } }, { status: s.status });
  const chunk = (delta: object, finish_reason: string | null = null) => ({ id: `chat-${n}`, object: "chat.completion.chunk", model: body.model, choices: [{ index: 0, delta, finish_reason }] });
  const chunks: object[] = [chunk({ role: "assistant", reasoning_content: "Secret thoughts." })];
  let index = 0;
  for (const b of s.blocks ?? []) {
    if ("text" in b) for (const piece of b.text.match(/[\s\S]{1,12}/g) ?? []) chunks.push(chunk({ content: piece }));
    else {
      const [name, json] = "tool" in b ? [b.tool, JSON.stringify(b.input)] : [b.rawTool, b.json];
      // The input comes in pieces, like from the real one.
      const place = s.samePlace ? 0 : index;
      chunks.push(chunk({ tool_calls: [{ index: place, id: `call-${++callCount}`, type: "function", function: { name, arguments: json.slice(0, 5) } }] }), chunk({ tool_calls: [{ index: place, id: null, function: { name: null, arguments: json.slice(5) } }] }));
      index++;
    }
  }
  chunks.push(chunk({}, s.stop ?? (index ? "tool_calls" : "stop")), { id: `chat-${n}`, choices: [], usage: { prompt_tokens: 2100, completion_tokens: 50, prompt_tokens_details: { cached_tokens: 2000 } } });
  const lines = [...chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`), "data: [DONE]\n\n"];
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(ctl) {
      for (const [i, l] of lines.entries()) {
        if (s.drop && i === 3) return ctl.error(new Error("connection lost"));
        // Cut in odd places: a line may arrive in two pieces.
        const bytes = enc.encode(l);
        ctl.enqueue(bytes.slice(0, 20));
        ctl.enqueue(bytes.slice(20));
        await new Promise((r) => setImmediate(r));
      }
      ctl.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream" } });
}

export function fakeModel(script: (Scripted | ((sent: Sent) => Scripted))[]) {
  const sent: Sent[] = [];
  /** A check that fails inside the script would look like a lost connection to our client: kept here for the test. */
  const failures: unknown[] = [];
  const fetchFake = async (_url: unknown, init?: RequestInit): Promise<Response> => {
    const body = JSON.parse(String(init?.body)) as Sent;
    sent.push(body);
    const stays = script.length === 1 && typeof script[0] === "object" && !!script[0].status;
    const next = stays ? script[0] : script.shift();
    let s: Scripted;
    try {
      if (!next) throw new Error("fake model: nothing scripted for this request");
      s = typeof next === "function" ? next(body) : next;
    } catch (e) {
      failures.push(e);
      throw e;
    }
    return reply(body, s, sent.length);
  };
  const line: ModelLine = { url: "http://model.test/v1", token: "test-token-not-real", model: "test-model", price: MODEL.price, extra: {}, fetch: fetchFake as typeof fetch };
  return { line, sent, left: () => script.length, failures };
}

/** Results of the tools used last. */
export const toolResults = (s: Sent): { content: string; is_error: boolean }[] => {
  const roles = s.messages.map((m) => m.role);
  const end = roles.lastIndexOf("tool") + 1;
  let start = end;
  while (roles[start - 1] === "tool") start--;
  return s.messages.slice(start, end).map((m) => ({ content: m.content!.replace(/^Problem: /, ""), is_error: m.content!.startsWith("Problem: ") }));
};
