/** Which products people look at most (last 30 days, no robots). Shoppers' Goldie only says "popular", never a number. */
import { cachedPublic, STOREFRONT_TAG } from "../cache/public-data";
import { type Db, getSql, isDbConfigured } from "../db/client";

export const productViews = (db: Db, days: number) => db<{ slug: string; views: number }[]>`
  select split_part(p.path, '/', 3) as slug, count(distinct v.visitor_key)::int as views
    from public.site_visit_pages p join public.site_visits v on v.id = p.visit_id
   where p.path like '/catalog/%' and not v.is_bot and p.viewed_at > now() - make_interval(days => ${days})
   group by 1 order by 2 desc limit 50`;

const load = async (): Promise<string[]> => (isDbConfigured() ? (await productViews(getSql(), 30)).filter((p) => p.views >= 5).slice(0, 5).map((p) => p.slug) : []);
export const popularSlugs = cachedPublic("agent-popular-v1", STOREFRONT_TAG, load, { ttl: 3600, fallback: () => [] });
