/**
 * Looking things up on the internet. Two search engines let a small shop ask without an account or a key (light use);
 * when one doesn't answer, the other does. Google has no such service: its last one for websites closes on 1 January 2027.
 *
 * Their rules and ours: nothing personal leaves the shop (cleanQuery), results are not stored, sources are always shown.
 */
export interface WebPage {
  title: string;
  url: string;
  /** "zoetispetcare.com" */
  site: string;
  published: string | null;
  text: string;
}

const MAX_TEXT = 900;
const MAX_PAGES = 4;

/** Null = it holds something that could point to a person. */
export function cleanQuery(q: string): string | null {
  const s = q.replace(/\s+/g, " ").trim().slice(0, 200);
  return s.length < 3 || /@|\+?\d[\d ()./-]{7,}\d|\bpassword\b/i.test(s) ? null : s;
}

function page(title: unknown, url: unknown, published: unknown, text: unknown): WebPage | null {
  try {
    const u = new URL(String(url));
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const plain = String(text ?? "").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/https?:\/\/\S+/g, "").replace(/[#*_`|]+/g, " ").replace(/\s+/g, " ").trim();
    return { title: String(title ?? u.hostname).replace(/\s+/g, " ").slice(0, 120), url: u.href, site: u.hostname.replace(/^www\./, ""), published: /^\d{4}-\d{2}-\d{2}/.exec(String(published ?? ""))?.[0] ?? null, text: plain.slice(0, MAX_TEXT) };
  } catch {
    return null;
  }
}

/** The answer of a tool server: plain JSON, or one event of a stream. */
export function toolText(body: string): string {
  const raw = body.startsWith("{") ? body : (/^data: (\{.*)$/m.exec(body)?.[1] ?? "{}");
  const r = JSON.parse(raw) as { result?: { isError?: boolean; content?: { type: string; text?: string }[] } };
  if (!r.result || r.result.isError) throw new Error("no result");
  return r.result.content?.map((c) => c.text ?? "").join("\n") ?? "";
}

interface Engine {
  url: string;
  ask: (query: string, goal: string) => { name: string; arguments: Record<string, unknown> };
  read: (text: string) => (WebPage | null)[];
}

export const ENGINES: readonly Engine[] = [
  {
    url: "https://mcp.parallel.ai/mcp",
    ask: (query, goal) => ({ name: "web_search", arguments: { objective: goal, search_queries: [query] } }),
    read: (text) => (JSON.parse(text) as { results: { title?: string; url: string; publish_date?: string; excerpts?: string[] }[] }).results.map((r) => page(r.title, r.url, r.publish_date, r.excerpts?.join(" "))),
  },
  {
    url: "https://mcp.exa.ai/mcp",
    ask: (query, goal) => ({ name: "web_search_exa", arguments: { query, objective: goal, numResults: MAX_PAGES } }),
    read: (text) => text.split(/\n---\n/).map((part) => page(/^Title: (.*)$/m.exec(part)?.[1], /^URL: (\S+)$/m.exec(part)?.[1], /^Published: (\S+)$/m.exec(part)?.[1], part.split(/^Highlights:$/m)[1])),
  },
];

/** The best pages about something, with what they say. Throws when no engine answers. */
export async function searchWeb(query: string, goal: string, load: typeof fetch = fetch): Promise<WebPage[]> {
  let trouble: unknown;
  for (const e of ENGINES) {
    try {
      const r = await load(e.url, {
        method: "POST", signal: AbortSignal.timeout(9000), cache: "no-store",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: e.ask(query, goal) }),
      });
      if (!r.ok) throw new Error(`status ${r.status}`);
      const pages = e.read(toolText(await r.text())).filter((p): p is WebPage => !!p && p.text.length > 40);
      const seen = new Set<string>();
      const best = pages.filter((p) => !seen.has(p.site) && seen.add(p.site)).slice(0, MAX_PAGES);
      if (best.length) return best;
    } catch (err) {
      trouble = err;
    }
  }
  if (trouble) throw trouble;
  return [];
}

export interface Interest {
  topic: string;
  /** "2026-01" → how many times people opened the article that month. */
  months: { month: string; readers: number }[];
}

const WIKI = { "user-agent": "shop-assistant/1.0", accept: "application/json" };

/** How many people read about a topic on Wikipedia, month by month for two years: an official, free measure of interest. */
export async function publicInterest(topic: string, now: Date, load: typeof fetch = fetch): Promise<Interest | null> {
  const get = async (url: string) => {
    const r = await load(url, { headers: WIKI, signal: AbortSignal.timeout(7000), cache: "no-store" });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`status ${r.status}`);
    return (await r.json()) as unknown;
  };
  const found = (await get(`https://en.wikipedia.org/w/rest.php/v1/search/page?limit=1&q=${encodeURIComponent(topic)}`)) as { pages?: { key: string; title: string }[] } | null;
  const article = found?.pages?.[0];
  if (!article) return null;
  const day = (y: number, m: number) => new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10).replaceAll("-", "");
  const [y, m] = [now.getUTCFullYear(), now.getUTCMonth()];
  const views = (await get(`https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${encodeURIComponent(article.key)}/monthly/${day(y, m - 24)}/${day(y, m)}`)) as { items?: { timestamp: string; views: number }[] } | null;
  const months = (views?.items ?? []).map((i) => ({ month: `${i.timestamp.slice(0, 4)}-${i.timestamp.slice(4, 6)}`, readers: i.views })).filter((i) => i.month < now.toISOString().slice(0, 7)).slice(-24);
  return months.length >= 6 ? { topic: article.title, months } : null;
}

/** What the numbers of an interest say: the last year against the year before, and the best month. */
export function readInterest(i: Interest) {
  const sum = (list: Interest["months"]) => list.reduce((n, x) => n + x.readers, 0);
  const [last, before] = [i.months.slice(-12), i.months.slice(-24, -12)];
  const best = last.reduce((a, b) => (b.readers > a.readers ? b : a));
  return { topic: i.topic, readers_last_12_months: sum(last), change_against_the_year_before: before.length === 12 && sum(before) ? `${Math.round((sum(last) / sum(before) - 1) * 100)}%` : "unknown", strongest_month: best.month };
}
