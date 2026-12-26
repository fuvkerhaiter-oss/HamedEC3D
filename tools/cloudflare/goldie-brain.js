/**
 * Goldie's free brain: a small Worker in the shop's own Cloudflare account that passes chats to Workers AI. It answers
 * ONLY our live website: Vercel signs every request of the site with an identity token (OIDC), and this checks the
 * signature, the project and the environment. So there is no key anywhere that could leak.
 *
 * Free plan: 10,000 "neurons" a day, then it stops until midnight UTC. It can't cost money without an upgrade.
 * Nothing is stored or logged here, and Workers AI neither keeps chats nor trains on them.
 *
 * Settings (bindings): AI, MODEL, VERCEL_TEAM, VERCEL_PROJECT. Deploy: see "AI assistant" in ARCHITECTURE.md.
 */
const MAX_BODY = 600_000;
const json = (status, type, message) => Response.json({ error: { type, message } }, { status });
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const read = (part) => JSON.parse(new TextDecoder().decode(bytes(part)));

let keys = { at: 0, issuer: "", list: [] };
async function publicKey(issuer, kid) {
  if (keys.issuer !== issuer || Date.now() - keys.at > 3_600_000 || !keys.list.some((k) => k.kid === kid)) {
    const r = await fetch(`${issuer}/.well-known/jwks`);
    if (!r.ok) throw new Error("no keys");
    keys = { at: Date.now(), issuer, list: (await r.json()).keys };
  }
  return keys.list.find((k) => k.kid === kid);
}

async function isOurWebsite(token, env) {
  try {
    const [head, body, signature] = token.split(".");
    const [h, c] = [read(head), read(body)];
    const issuer = [`https://oidc.vercel.com/${env.VERCEL_TEAM}`, "https://oidc.vercel.com"].find((i) => i === c.iss);
    const now = Date.now() / 1000;
    if (h.alg !== "RS256" || !issuer || c.project_id !== env.VERCEL_PROJECT || c.environment !== "production" || !(c.exp > now) || c.nbf > now + 60) return false;
    const jwk = await publicKey(issuer, h.kid);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, bytes(signature), new TextEncoder().encode(`${head}.${body}`));
  } catch {
    return false;
  }
}

const worker = {
  async fetch(req, env) {
    if (req.method !== "POST" || new URL(req.url).pathname !== "/v1/chat/completions") return json(404, "not_found", "Nothing here.");
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
    // TEST_TOKEN exists only while someone runs the exam against this Worker.
    const testing = !!env.TEST_TOKEN && token === env.TEST_TOKEN;
    if (!testing && !(await isOurWebsite(token, env))) return json(401, "not_our_website", "Only the shop's own website may ask.");
    const raw = await req.text();
    if (raw.length > MAX_BODY) return json(413, "too_long", "The chat is too long.");
    let b;
    try {
      b = JSON.parse(raw);
    } catch {
      return json(400, "invalid", "Not JSON.");
    }
    const input = { messages: b.messages, ...(b.tools?.length ? { tools: b.tools, ...(b.tool_choice ? { tool_choice: b.tool_choice } : {}) } : {}), max_tokens: Math.min(Number(b.max_tokens) || 4000, 8000), stream: true, stream_options: { include_usage: true }, ...(b.chat_template_kwargs ? { chat_template_kwargs: b.chat_template_kwargs } : {}), ...(b.reasoning_effort ? { reasoning_effort: b.reasoning_effort } : {}) };
    const session = req.headers.get("x-session-affinity");
    try {
      const out = await env.AI.run(testing && b.model?.startsWith("@cf/") ? b.model : env.MODEL, input, session ? { headers: { "x-session-affinity": session.slice(0, 80) } } : {});
      return new Response(out, { headers: { "content-type": "text/event-stream", "cache-control": "no-store" } });
    } catch (e) {
      const m = String(e?.message ?? e).slice(0, 300);
      if (/\b(?:3036|4006)\b|daily free allocation/.test(m)) return json(402, "daily_free_part_used", m);
      if (/\b3040\b|capacity/i.test(m)) return json(429, "busy", m);
      if (/\b5028\b|deprecated/.test(m)) return json(410, "model_gone", m);
      return json(502, "model_error", m);
    }
  },
};
export default worker;
