/** Stand-in for the model's host as a small web server on this computer, for browser tests: a few fixed conversations. */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { reply, type Scripted, type Sent, toolResults } from "./fake-model";

function think(sent: Sent): Scripted {
  const human = (sent.messages.filter((m) => m.role === "user").at(-1)?.content ?? "").replace(/^\[Note from the app[^\]]*\]\s*/, "");
  const results = sent.messages.at(-1)!.role === "tool" ? toolResults(sent) : [];
  const used = results.length ? sent.messages.filter((m) => m.role === "assistant").at(-1)!.tool_calls![0]!.function.name : undefined;
  if (/^\[Check by the app/.test(human)) return { blocks: [{ text: "Let me look that up for you first." }] };
  if (/^\[I pressed the button/.test(human)) return { blocks: [{ text: "Done!" }] };
  if (used === "search_products") {
    const found = JSON.parse(results[0]!.content) as { products: { slug: string }[] };
    return { blocks: [{ tool: "show_products", input: { slugs: found.products.slice(0, 2).map((p) => p.slug) } }] };
  }
  if (used === "show_products") return { blocks: [{ text: "These two fit well. **Tip:** measure first.\n\n- Soft\n- Washable\n\nSee [all products](/catalog) too." }] };
  if (used === "order_form") return { blocks: [{ text: "Please fill in this form." }] };
  if (used === "my_shop") return { blocks: [{ tool: "plan", input: { steps: [{ text: "Write your first product", state: "doing" }, { text: "Add a photo", state: "waiting" }, { text: "Open the shop", state: "todo" }] } }, { tool: "create_draft_product", input: { title: "Rope tug toy", description: "Strong cotton rope for dogs who love to pull.", price: "12.90", currency: "EUR" } }] };
  if (used === "plan") {
    const id = /"id":"([0-9a-f-]{36})"/.exec(results.map((r) => r.content).join(" "))?.[1];
    return { blocks: [{ tool: "publish_products", input: { ids: [id], publish: true } }] };
  }
  if (used === "publish_products") return { blocks: [{ text: "Your first product is written. Check it and press the button to put it on your shelves." }] };
  if (used === "shop_numbers") return { blocks: [{ text: "Your visits are growing. See [all reports](/admin/analytics)." }] };
  if (/how is my shop doing\? show/i.test(human)) return { blocks: [{ tool: "shop_numbers", input: { about: "visits" } }, { tool: "shop_numbers", input: { about: "countries" } }] };
  if (/dog/i.test(human)) return { blocks: [{ tool: "search_products", input: {} }] };
  if (/order/i.test(human)) return { blocks: [{ tool: "order_form", input: { purpose: "track" } }] };
  if (/price/i.test(human)) return { blocks: [{ text: "It costs only €3.33 today, a real bargain." }] };
  if (/next/i.test(human)) return { blocks: [{ tool: "my_shop", input: {} }] };
  return { blocks: [{ text: "Hello! What can I do for you?" }] };
}

export async function startModelStandIn(port = 0): Promise<string> {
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
