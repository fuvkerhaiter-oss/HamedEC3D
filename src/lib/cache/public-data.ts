/**
 * Shared server cache for PUBLIC storefront data only (published catalog, storefront texts, the mall's shops). Never
 * use it for carts, orders, customers, payments, admin data or anything that depends on who is asking.
 *
 * - Cross-request: Next's data cache (`unstable_cache`), tagged. Data is kept long, because every action that changes it
 *   expires its tag (`expirePublicData`), which also rebuilds the pages made from it on their next visit. The time limit
 *   is only a safety net: rebuilding pages every minute "just in case" is what used up the hosting's free allowance.
 * - Prices/stock for checkout and cart totals are NEVER read from here (see getCatalogReader).
 */
import { revalidateTag, unstable_cache } from "next/cache";

export const CATALOG_TAG = "public:catalog";
export const STOREFRONT_TAG = "public:storefront";
export const SHOPS_TAG = "public:shops";
/** Longest time a change made outside the app (e.g. directly in the database) can stay unseen. */
export const PUBLIC_DATA_TTL_S = 3600;
/** After a failed read, pages made with stand-in data are rebuilt this soon. */
export const RETRY_S = 60;

/** Outside a Next.js server (unit/integration tests, scripts) there is no data cache: call through. */
function noNextCache(err: unknown): boolean {
  return err instanceof Error && err.message.startsWith("Invariant: incrementalCache missing");
}

const shortLived = unstable_cache(async () => true, ["retry-soon"], { revalidate: RETRY_S });

/**
 * Call when a page is being made with stand-in data (database not reachable). The page's own lifetime becomes that of its
 * shortest-lived data, so visitors don't see the stand-in for an hour.
 */
export async function retrySoon(): Promise<void> {
  await shortLived().catch(() => {});
}

/**
 * `load` must THROW when it can't read the data: a failed read is never stored. With `fallback` the caller gets stand-in
 * data for that moment instead of the error.
 */
export function cachedPublic<T>(key: string, tag: string, load: () => Promise<T>, opts: { ttl?: number; fallback?: (err: unknown) => T } = {}): () => Promise<T> {
  const cached = unstable_cache(load, [key], { revalidate: opts.ttl ?? PUBLIC_DATA_TTL_S, tags: [tag] });
  return async () => {
    try {
      try {
        return await cached();
      } catch (err) {
        if (noNextCache(err)) return await load();
        throw err;
      }
    } catch (err) {
      if (!opts.fallback) throw err;
      await retrySoon();
      return opts.fallback(err);
    }
  };
}

/** Expire public data now (server actions and route handlers). Safe to call outside Next (no-op). */
export function expirePublicData(...tags: string[]): void {
  for (const tag of tags) {
    try {
      revalidateTag(tag, { expire: 0 });
    } catch (err) {
      if (!(err instanceof Error && err.message.includes("static generation store missing"))) throw err;
    }
  }
}
