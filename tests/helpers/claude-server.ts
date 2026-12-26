/** Stand-in for Anthropic as a small web server on this computer, for browser tests: a few fixed conversations. */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { reply, type Scripted, type Sent } from "./fake-claude";

type Block = { type: string; text?: string; name?: string; content?: unknown };
const blocks = (c: unknown): Block[] => (typeof c === "string" ? [{ type: "text", text: c }] : (c as Block[]));

function think(sent: Sent): Scripted {
  const human = sent.messages.filter((m) => m.role === "user").flatMap((m) => blocks(m.content)).filter((b) => b.type === "text").at(-1)?.text ?? "";
  const last = sent.messages.filter((m) => m.role !== "system").at(-1)!;
  const result = last.role === "user" ? blocks(last.content).find((b) => b.type === "tool_result") : undefined;
  const used = result ? blocks(sent.messages.filter((m) => m.role === "assistant").at(-1)!.content).find((b) => b.type === "tool_use")?.name : undefined;
  if (/^\[Check by the app/.test(human)) return { blocks: [{ text: "Let me look that up for you first." }] };
  if (/^\[I pressed the button/.test(human)) return { blocks: [{ text: "Done!" }] };
  if (used === "search_products") {
    const found = JSON.parse(String(result!.content)) as { products: { slug: string }[] };
    return { blocks: [{ tool: "show_products", input: { slugs: found.products.slice(0, 2).map((p) => p.slug) } }] };
  }
  if (used === "show_products") return { blocks: [{ text: "These two fit well. **Tip:** measure first.\n\n- Soft\n- Washable\n\nSee [all products](/catalog) too." }] };
  if (used === "order_form") return { blocks: [{ text: "Please fill in this form." }] };
  if (used === "my_shop") return { blocks: [{ tool: "plan", input: { steps: [{ text: "Write your first product", state: "doing" }, { text: "Add a photo", state: "waiting" }, { text: "Open the shop", state: "todo" }] } }, { tool: "create_draft_product", input: { title: "Rope tug toy", description: "Strong cotton rope for dogs who love to pull.", price: "12.90", currency: "EUR" } }] };
  if (used === "plan") {
    const id = /"id":"([0-9a-f-]{36})"/.exec(JSON.stringify(last.content).replaceAll("\\", ""))?.[1];
    return { blocks: [{ tool: "publish_products", input: { ids: [id], publish: true } }] };
  }
  if (used === "publish_products") return { blocks: [{ text: "Your first product is written. Check it and press the button to put it on your shelves." }] };
  if (/dog/i.test(human)) return { blocks: [{ tool: "search_products", input: {} }] };
  if (/order/i.test(human)) return { blocks: [{ tool: "order_form", input: { purpose: "track" } }] };
  if (/price/i.test(human)) return { blocks: [{ text: "It costs only €3.33 today, a real bargain." }] };
  if (/next/i.test(human)) return { blocks: [{ tool: "my_shop", input: {} }] };
  return { blocks: [{ text: "Hello! What can I do for you?" }] };
}

export async function startClaudeStandIn(port = 0): Promise<string> {
  const server = createServer((req, res) => {
    let raw = "";
    req.on("data", (d) => (raw += d));
    req.on("end", async () => {
      const sent = JSON.parse(raw) as Sent;
      const answer = reply(sent, think(sent), sent.messages.length);
      res.writeHead(answer.status, Object.fromEntries(answer.headers));
      for await (const piece of answer.body as unknown as AsyncIterable<Uint8Array>) res.write(piece);
      res.end();
    });
  });
  await new Promise<void>((r) => server.listen(port, "127.0.0.1", r));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
