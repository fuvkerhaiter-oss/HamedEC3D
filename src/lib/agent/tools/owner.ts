/** What Goldie can do for the owner, inside the admin area: read the shop's real numbers, draw them, and research. */
import { z } from "zod";
import { resolveRange, type DateRange } from "../../admin/date-range";
import { dailySeries, orderStatusCounts, salesByCountry, topProducts } from "../../admin/services/finance";
import { REVENUE_STATUSES } from "../../finance/profit";
import { formatMoney, type CurrencyCode } from "../../money";
import { fmtDuration } from "../../visitors/parse";
import { visitReport, type VisitFilter } from "../../visitors/service";
import type { AgentCard } from "../events";
import { type Chart, chartOf } from "../chart";
import { productViews } from "../popular";
import { type AgentTool, defineTool, ToolProblem, type ToolContext } from "../tool";
import { MIND_TOOLS } from "./mind";
import { RESEARCH_TOOLS } from "./research";
import { searchHelpTool } from "./shared";

const PAID: string[] = [...REVENUE_STATUSES];
const ABOUT = ["visits", "pages", "countries", "devices", "came_from", "busy_hours", "sales", "best_sellers", "products", "shops", "questions"] as const;
type About = (typeof ABOUT)[number];

const countryName = (code: string | null): string => {
  try {
    return code ? (new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code) : "Unknown";
  } catch {
    return code ?? "Unknown";
  }
};
const change = (now: number, before: number) => (before ? `${now >= before ? "+" : ""}${Math.round((now / before - 1) * 100)}%` : "no visits in the period before");

interface Numbers { data: unknown; chart?: Omit<Chart, "source">; empty?: string }

const READ: Record<About, (ctx: ToolContext, range: DateRange, days: number) => Promise<Numbers>> = {
  async visits(ctx, range) {
    const r = await report(ctx, range);
    const s = r.summary;
    return {
      data: { visits: s.visits, different_visitors: s.visitors, pages_opened: s.pageViews, average_visit: fmtDuration(s.avgDuration), left_after_one_page: `${Math.round(s.bounceRate * 100)}%`, came_back: s.returning, countries: s.countries, on_the_site_now: r.liveNow, visits_before: r.previous.visits, change: change(s.visits, r.previous.visits) },
      chart: { title: "Visits per day", type: "line", unit: "count", points: r.series },
    };
  },
  async pages(ctx, range) {
    const rows = await ctx.db<{ label: string; value: number }[]>`
      select p.path as label, count(*)::int as value from public.site_visit_pages p join public.site_visits v on v.id = p.visit_id
       where not v.is_bot and p.viewed_at >= ${range.from} and p.viewed_at < ${range.to} group by 1 order by 2 desc limit 12`;
    return { data: rows, chart: { title: "Most opened pages", type: "bar", unit: "count", points: rows.slice(0, 8) } };
  },
  async countries(ctx, range) {
    const rows = (await report(ctx, range)).countries.map((c) => ({ label: countryName(c.code), value: c.value }));
    return { data: rows, chart: { title: "Visits by country", type: "bar", unit: "count", points: rows.slice(0, 8) } };
  },
  async devices(ctx, range) {
    const r = await report(ctx, range);
    return { data: { devices: r.devices, browsers: r.browsers.slice(0, 5) }, chart: { title: "Visits by device", type: "bar", unit: "count", points: r.devices } };
  },
  async came_from(ctx, range) {
    const rows = (await report(ctx, range)).referrers.map((x) => ({ label: x.label === "—" ? "Typed in or unknown" : x.label, value: x.value }));
    return { data: rows, chart: { title: "Where visitors come from", type: "bar", unit: "count", points: rows.slice(0, 8) } };
  },
  async busy_hours(ctx, range) {
    const { hours } = await report(ctx, range);
    return { data: { hours_in_utc: hours.filter((h) => h.value) }, chart: { title: "Visits by hour (UTC)", type: "columns", unit: "count", points: hours } };
  },
  async sales(ctx, range) {
    const [days, counts, where] = await Promise.all([dailySeries(ctx.db, range), orderStatusCounts(ctx.db, range), salesByCountry(ctx.db, range)]);
    const total: Record<string, number> = {};
    for (const d of days) for (const [c, n] of Object.entries(d.revenue)) total[c] = (total[c] ?? 0) + n;
    const best = (Object.entries(total).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "EUR") as "EUR" | "USD";
    if (!counts.total) return { data: { orders: 0 }, empty: "No orders in this period yet." };
    return {
      data: { orders: counts, revenue: Object.entries(total).map(([c, n]) => formatMoney({ amount: n, currency: c as CurrencyCode })), delivered_to: where.map((w) => ({ country: countryName(w.country), orders: w.orders, revenue: formatMoney({ amount: w.revenue, currency: w.currency as CurrencyCode }) })) },
      chart: { title: `Paid orders per day (${best})`, type: "line", unit: best, points: days.map((d) => ({ label: d.day, value: d.revenue[best] ?? 0 })) },
    };
  },
  async best_sellers(ctx, range) {
    const rows = await topProducts(ctx.db, range, 10);
    if (!rows.length) return { data: [], empty: "Nothing sold in this period yet. Look at 'products' to see what people are interested in." };
    return { data: rows.map((r) => ({ product: r.product_name, sold: r.units, revenue: formatMoney({ amount: r.revenue, currency: r.currency as CurrencyCode }) })), chart: { title: "Best sellers (pieces)", type: "bar", unit: "count", points: rows.map((r) => ({ label: r.product_name, value: r.units })) } };
  },
  /** Interest, sales, stock and (for those who may see it) margin of every product, side by side. */
  async products(ctx, range, days) {
    const [views, rows] = await Promise.all([
      productViews(ctx.db, days),
      ctx.db<{ slug: string; name: string; status: string; sold: number; stock: number; price: number | null; cost: number | null; stars: number | null; reviews: number }[]>`
        select p.slug, p.name, p.status::text,
          coalesce((select sum(i.quantity) from public.order_items i join public.orders o on o.id = i.order_id where i.product_name = p.name and not o.is_test and o.created_at >= ${range.from} and o.created_at < ${range.to} and o.status::text = any(${PAID})), 0)::int as sold,
          coalesce((select sum(greatest(coalesce(n.quantity, 0) - coalesce(n.reserved, 0), 0)) from public.product_variants v left join public.inventory n on n.variant_id = v.id where v.product_id = p.id and v.is_active), 0)::int as stock,
          (select min(vp.amount) from public.variant_prices vp join public.product_variants v on v.id = vp.variant_id where v.product_id = p.id and v.is_active and vp.currency = 'EUR')::int as price,
          (select min(sp.cost_amount) from public.supplier_products sp join public.product_variants v on v.id = sp.variant_id where v.product_id = p.id and sp.cost_currency = 'EUR')::int as cost,
          (select round(avg(r.rating), 1) from public.reviews r where r.product_id = p.id and r.status::text = 'approved')::float as stars,
          (select count(*) from public.reviews r where r.product_id = p.id and r.status::text = 'approved')::int as reviews
        from public.products p where p.deleted_at is null and p.status <> 'archived' order by p.name limit 200`,
    ]);
    const seen = new Map(views.map((v) => [v.slug, v.views]));
    const costs = !!ctx.admin?.permissions.has("products.costs");
    const eur = (amount: number) => formatMoney({ amount, currency: "EUR" });
    const list = rows.map((p) => ({
      product: p.name, state: p.status, looked_at_by: seen.get(p.slug) ?? 0, sold: p.sold, in_stock: p.stock, price: p.price === null ? "no price in euros" : eur(p.price),
      ...(costs && p.cost !== null && p.price !== null ? { supplier_cost: eur(p.cost), left_per_piece: `${eur(p.price - p.cost)} before tax, delivery, payment fees and ads` } : {}), ...(p.reviews ? { stars: p.stars, reviews: p.reviews } : {}),
    })).sort((a, b) => b.sold - a.sold || b.looked_at_by - a.looked_at_by);
    return { data: { products: list.slice(0, 40), all: list.length }, chart: { title: "Visitors who opened each product", type: "bar", unit: "count", points: list.map((p) => ({ label: p.product, value: p.looked_at_by })).sort((a, b) => b.value - a.value).slice(0, 8) } };
  },
  async shops(ctx, range) {
    const rows = await ctx.db<{ status: string; n: number }[]>`select status::text, count(*)::int as n from public.shop_leases group by 1 order by 2 desc`;
    const [now] = await ctx.db<{ rented: number; started: number }[]>`
      select count(distinct shop_id) filter (where status = 'active' and now() between starts_at and ends_at)::int as rented, count(*) filter (where created_at >= ${range.from} and created_at < ${range.to})::int as started from public.shop_leases`;
    return { data: { rented_now: now?.rented ?? 0, all_shops: 40, bookings_begun_in_this_period: now?.started ?? 0, bookings_by_state_ever: rows }, chart: { title: "Shop bookings by state", type: "bar", unit: "count", points: rows.map((r) => ({ label: r.status.replaceAll("_", " "), value: r.n })) } };
  },
  async questions(ctx, range) {
    const [gaps, days, [sum]] = await Promise.all([
      ctx.db<{ question: string; asked: number; by: string }[]>`select question, asked, audience as by from public.agent_gaps where not resolved order by asked desc, last_asked_at desc limit 15`,
      ctx.db<{ label: string; value: number }[]>`select to_char(d, 'YYYY-MM-DD') as label, (select count(*) from public.agent_conversations c where c.audience <> 'owner' and c.created_at >= d and c.created_at < d + interval '1 day')::int as value from generate_series(${range.from}::timestamptz, ${range.to}::timestamptz - interval '1 day', interval '1 day') d order by d`,
      ctx.db<{ chats: number; helped: number; did_not_help: number; to_team: number }[]>`select count(*)::int as chats, count(*) filter (where rating = 1)::int as helped, count(*) filter (where rating = -1)::int as did_not_help, count(*) filter (where handed_over)::int as to_team from public.agent_conversations where audience <> 'owner' and created_at >= ${range.from} and created_at < ${range.to}`,
    ]);
    return { data: { ...sum, without_an_answer: gaps, note: "Chats are kept for 30 days." }, chart: { title: "Chats with you per day", type: "line", unit: "count", points: days } };
  },
};

const report = (ctx: ToolContext, range: DateRange) => visitReport(ctx.db, { from: range.from, to: range.to } satisfies VisitFilter);

const shopNumbers = defineTool({
  name: "shop_numbers",
  description: `Real numbers of WEGO SHIIIP for a period, with a chart on screen. about: visits · pages (most opened) · countries · devices · came_from (websites they come from) · busy_hours · sales · best_sellers · products (for each one: interest, sales, stock, price, margin) · shops (rented shops) · questions (chats with you, and what you couldn't answer).`,
  input: z.strictObject({ about: z.enum(ABOUT), days: z.union([z.literal(7), z.literal(30), z.literal(90)]).optional().describe("30 if not said") }),
  doing: "Reading your numbers",
  atMost: 6,
  async run({ about, days = 30 }, ctx) {
    if (!ctx.admin?.permissions.has("analytics.view")) throw new ToolProblem("This admin may not see the numbers. A super admin can allow it under Admins.");
    const range = resolveRange({ range: `${days}d` }, ctx.now);
    const { data, chart, empty } = await READ[about](ctx, range, days);
    const drawn = chart && chartOf({ ...chart, source: `WEGO SHIIIP, last ${days} days` });
    if (drawn) ctx.show({ kind: "chart", chart: drawn } satisfies AgentCard);
    return { period: `last ${days} days`, numbers: data, note: empty ?? (drawn ? "The chart is on screen: don't list its numbers. Say what stands out and what the owner could do." : "Too little to draw. Say it in words.") };
  },
});

const showPages = defineTool({
  name: "show_links",
  description: "Show one to four buttons to pages of the admin area or the shop, when the next step happens there.",
  input: z.strictObject({ links: z.array(z.strictObject({ label: z.string().min(2).max(40), path: z.string().max(200).regex(/^\/(admin|catalog|store|rent-a-shop|pages|guides|club)?(\/[A-Za-z0-9/_-]*)?(\?[A-Za-z0-9_=&-]*)?$/, "A path of this site, like /admin/products") })).min(1).max(4) }),
  doing: "Finding the right page",
  async run({ links }, ctx) {
    ctx.show({ kind: "links", items: links.map((l) => ({ label: l.label, href: l.path })) });
    return "Shown.";
  },
});

export const OWNER_TOOLS: readonly AgentTool[] = [shopNumbers, ...RESEARCH_TOOLS, ...MIND_TOOLS, searchHelpTool, showPages];
