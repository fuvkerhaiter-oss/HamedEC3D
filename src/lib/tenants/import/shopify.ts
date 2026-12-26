/**
 * Reads a renter's Shopify products through Shopify's own Storefront API: public product data, no key needed
 * ("tokenless access", https://shopify.dev/docs/api/storefront). It runs in the renter's browser, straight from their
 * store: our server never opens an address someone typed. `fetchFn` is replaced in tests.
 */
import { clip, describe, finishItem, OPTIONS_MAX, parsePrice, photoUrl, type ImportItem, type ImportOption } from "./item";

/** Supported until October 2027; after that Shopify answers with its oldest supported version. */
const API_VERSION = "2026-10";
/** 50 products cost about 400 of the 1,000 points one keyless request may use. */
const PAGE = 50;
const PAGES = 5;

export class StoreError extends Error {
  override name = "StoreError";
}

export interface StoreRead {
  host: string;
  currency: "EUR" | "USD";
  /** Country the prices were asked for (null = the store's own); needed again for the sizes. */
  country: string | null;
  items: ImportItem[];
  /** The store has more products than we read. */
  cut: boolean;
}

/** "mybrand", "mybrand.myshopify.com", "admin.shopify.com/store/mybrand" → "mybrand.myshopify.com". */
export function storeHost(input: string): string | null {
  const v = input.trim().toLowerCase().replace(/^https?:\/\//, "");
  const name = /^admin\.shopify\.com\/store\/([^/?#]+)/.exec(v)?.[1] ?? /^([^/?#.]+)(\.myshopify\.com)?\/?([/?#].*)?$/.exec(v)?.[1];
  return name && /^[a-z0-9][a-z0-9-]{0,99}$/.test(name) ? `${name}.myshopify.com` : null;
}

const QUERY = `query ($n: Int!, $after: String, $country: CountryCode) @inContext(country: $country) {
  products(first: $n, after: $after, sortKey: TITLE) {
    pageInfo { hasNextPage endCursor }
    nodes {
      handle title descriptionHtml availableForSale onlineStoreUrl
      featuredImage { url }
      options { name optionValues { name } }
      priceRange { minVariantPrice { amount currencyCode } maxVariantPrice { amount } }
    }
  }
}`;

interface ProductNode {
  handle: string;
  title: string;
  descriptionHtml: string;
  availableForSale: boolean;
  onlineStoreUrl: string | null;
  featuredImage: { url: string } | null;
  options: { name: string; optionValues: { name: string }[] }[];
  priceRange: { minVariantPrice: { amount: string; currencyCode: string }; maxVariantPrice: { amount: string } };
}
interface ProductPage {
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
  nodes: ProductNode[];
}

/** One product; its lowest price is the one on the shelf. */
export function shopifyItem(p: ProductNode, host: string): ImportItem {
  const { minVariantPrice: min, maxVariantPrice: max } = p.priceRange;
  const choices = p.options.map((o) => {
    const values = o.optionValues.map((v) => v.name).filter((v) => v !== "Default Title");
    return values.length ? `${o.name}: ${values.join(", ")}` : "";
  });
  if (parsePrice(min.amount) !== parsePrice(max.amount)) choices.push("The price depends on the option you choose.");
  const note = !p.availableForSale ? "Sold out in your store" : !p.onlineStoreUrl ? "Has no page in your online store yet" : undefined;
  return finishItem({
    key: `handle:${p.handle}`,
    title: p.title,
    description: describe(p.descriptionHtml, choices),
    price: parsePrice(min.amount),
    link: p.onlineStoreUrl ?? `https://${host}/products/${encodeURIComponent(p.handle)}`,
    image: photoUrl(p.featuredImage?.url),
    supplierUrl: null,
    cost: null,
    ...(note ? { note } : {}),
  });
}

async function ask<T>(host: string, query: string, variables: object, fetchFn: typeof fetch): Promise<T | null> {
  let res: Response;
  try {
    res = await fetchFn(`https://${host}/api/${API_VERSION}/graphql.json`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables }),
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    if ((e as Error).name === "TimeoutError") throw new StoreError("Your store took too long to answer. Please try again.");
    throw new StoreError(`We couldn't reach ${host}. Check the name and your internet connection.`);
  }
  if (res.status === 404) throw new StoreError(`There is no Shopify store at ${host}. Check the name.`);
  if (res.status === 429 || res.status === 430 || res.status >= 500) throw new StoreError("Shopify is busy and didn't answer. Please try again in a minute.");
  const data = (await res.json().catch(() => null)) as { data?: T | null; errors?: { extensions?: { code?: string } }[] } | null;
  if (Array.isArray(data?.errors) && data.errors[0]?.extensions?.code === "THROTTLED") throw new StoreError("Shopify is busy and didn't answer. Please try again in a minute.");
  return res.ok ? (data?.data ?? null) : null;
}

async function readPage(host: string, after: string | null, country: string | null, fetchFn: typeof fetch): Promise<ProductPage> {
  const page = (await ask<{ products?: ProductPage }>(host, QUERY, { n: PAGE, after, country }, fetchFn))?.products;
  if (!page) throw new StoreError(`${host} doesn't let us read its products. If the store is closed or not open yet, import a product file instead.`);
  return page;
}

export async function readShopifyStore(address: string, fetchFn: typeof fetch = fetch): Promise<StoreRead> {
  const host = storeHost(address);
  if (!host) throw new StoreError("Enter the address that ends in .myshopify.com. You find it in Shopify under Settings → Domains.");
  // Prices as the store shows them; a store in another currency may sell to France in euros or to the US in dollars.
  for (const country of [null, "FR", "US"]) {
    let page = await readPage(host, null, country, fetchFn);
    if (!page.nodes.length) throw new StoreError("This store has no published products yet. If it is still closed with a password, import a product file instead.");
    const currency = page.nodes[0]!.priceRange.minVariantPrice.currencyCode;
    if (currency !== "EUR" && currency !== "USD") {
      if (country === "US") throw new StoreError("Your store's prices are in another currency. Shops here show euros or US dollars: import a product file with your prices in one of them.");
      continue;
    }
    const nodes = [...page.nodes];
    for (let n = 1; n < PAGES && page.pageInfo.hasNextPage; n++) {
      page = await readPage(host, page.pageInfo.endCursor, country, fetchFn);
      nodes.push(...page.nodes);
    }
    return { host, currency, country, items: nodes.map((p) => shopifyItem(p, host)), cut: page.pageInfo.hasNextPage };
  }
  throw new StoreError("Your store's prices couldn't be read.");
}

interface VariantNode {
  title: string;
  availableForSale: boolean;
  price: { amount: string };
}
/** Four products with 100 sizes each cost about 800 of the 1,000 points one request may use. */
const AT_ONCE = 4;

/** Sizes and colours of the chosen products, with their own prices: handle → options. Products without a choice are left out. */
export async function readShopifyOptions(host: string, country: string | null, handles: readonly string[], fetchFn: typeof fetch = fetch): Promise<Map<string, ImportOption[]>> {
  const out = new Map<string, ImportOption[]>();
  for (let from = 0; from < handles.length; from += AT_ONCE) {
    const some = handles.slice(from, from + AT_ONCE);
    const query = `query (${some.map((_, i) => `$h${i}: String!`).join(", ")}, $country: CountryCode) @inContext(country: $country) { ${some.map((_, i) => `p${i}: product(handle: $h${i}) { variants(first: 100) { nodes { title availableForSale price { amount } } } }`).join(" ")} }`;
    const data = await ask<Record<string, { variants: { nodes: VariantNode[] } } | null>>(host, query, { country, ...Object.fromEntries(some.map((h, i) => [`h${i}`, h])) }, fetchFn);
    if (!data) throw new StoreError("The sizes of your products couldn't be read. Please try again.");
    some.forEach((handle, i) => {
      const options = new Map<string, ImportOption>();
      for (const v of data[`p${i}`]?.variants.nodes ?? []) {
        const [label, price] = [clip(v.title, 80), parsePrice(v.price.amount)];
        if (label && label !== "Default Title" && price && !options.has(label) && options.size < OPTIONS_MAX) options.set(label, { label, price, cost: null, available: v.availableForSale });
      }
      if (options.size) out.set(handle, [...options.values()]);
    });
  }
  return out;
}
