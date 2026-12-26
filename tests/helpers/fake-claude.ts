/** Stand-in for Anthropic's server: the real SDK talks to it over the real streaming format. It says what the test scripted. */
import Anthropic from "@anthropic-ai/sdk";

export type Block = { text: string } | { tool: string; input: unknown } | { rawTool: string; json: string };
export interface Scripted {
  blocks?: Block[];
  stop?: string;
  /** HTTP error instead of an answer. */
  status?: number;
  /** The connection breaks after the first words. */
  drop?: boolean;
}
export interface Sent {
  model: string;
  system: { text: string }[];
  tools: { name: string; description: string; input_schema: Record<string, unknown> }[];
  messages: { role: string; content: unknown }[];
  [k: string]: unknown;
}

let toolCount = 0;
/** What Anthropic's server would send back for this script. */
export function reply(body: Sent, s: Scripted, n: number): Response {
  if (s.status) return Response.json({ type: "error", error: { type: s.status === 429 ? "rate_limit_error" : "invalid_request_error", message: "scripted" } }, { status: s.status, headers: { "x-should-retry": "false" } });
  const events: [string, object][] = [["message_start", { message: { id: `msg_${n}`, type: "message", role: "assistant", model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 1, cache_read_input_tokens: 2000, cache_creation_input_tokens: 0 } } }]];
  const blocks = s.blocks ?? [];
  blocks.forEach((b, index) => {
    if ("text" in b) {
      events.push(["content_block_start", { index, content_block: { type: "text", text: "" } }]);
      for (const piece of b.text.match(/[\s\S]{1,12}/g) ?? []) events.push(["content_block_delta", { index, delta: { type: "text_delta", text: piece } }]);
    } else {
      const [name, json] = "tool" in b ? [b.tool, JSON.stringify(b.input)] : [b.rawTool, b.json];
      events.push(["content_block_start", { index, content_block: { type: "tool_use", id: `toolu_${++toolCount}`, name, input: {} } }], ["content_block_delta", { index, delta: { type: "input_json_delta", partial_json: json } }]);
    }
    events.push(["content_block_stop", { index }]);
  });
  const stop = s.stop ?? (blocks.some((b) => !("text" in b)) ? "tool_use" : "end_turn");
  events.push(["message_delta", { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 50 } }], ["message_stop", {}]);
  const lines = events.map(([type, data]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(ctl) {
      for (const [i, l] of lines.entries()) {
        if (s.drop && i === 3) return ctl.error(new Error("connection lost"));
        ctl.enqueue(enc.encode(l));
        await new Promise((r) => setImmediate(r));
      }
      ctl.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream" } });
}

export function fakeClaude(script: (Scripted | ((sent: Sent) => Scripted))[]) {
  const sent: Sent[] = [];
  /** A check that fails inside the script would look like a lost connection to the SDK: kept here for the test. */
  const failures: unknown[] = [];
  const fetchFake = async (_url: unknown, init?: RequestInit): Promise<Response> => {
    const body = JSON.parse(String(init?.body)) as Sent;
    sent.push(body);
    const next = script.shift();
    let s: Scripted;
    try {
      if (!next) throw new Error("fake Claude: nothing scripted for this request");
      s = typeof next === "function" ? next(body) : next;
    } catch (e) {
      failures.push(e);
      throw e;
    }
    return reply(body, s, sent.length);
  };
  return { client: new Anthropic({ apiKey: "test-key-not-real", fetch: fetchFake as typeof fetch, maxRetries: 0 }), sent, left: () => script.length, failures };
}
