/** Companies the site names, and how to recognise them in a text or a web address. Pictures: components/Brand.tsx. */
export const BRAND_NAMES = {
  stripe: "Stripe",
  paypal: "PayPal",
  shopify: "Shopify",
  square: "Square",
  lemonsqueezy: "Lemon Squeezy",
  gumroad: "Gumroad",
  etsy: "Etsy",
  kofi: "Ko-fi",
  aliexpress: "AliExpress",
  alibaba: "Alibaba",
  instagram: "Instagram",
  tiktok: "TikTok",
  supabase: "Supabase",
  vercel: "Vercel",
  slack: "Slack",
  discord: "Discord",
  plausible: "Plausible",
  googlesheets: "Google Sheets",
  dhl: "DHL",
  ups: "UPS",
} as const;
export type BrandId = keyof typeof BRAND_NAMES;

const HOSTS: Partial<Record<BrandId, string[]>> = {
  stripe: ["stripe.com"],
  paypal: ["paypal.com", "paypal.me"],
  shopify: ["myshopify.com", "shopify.com", "shop.app"],
  square: ["square.link", "square.site", "squareup.com"],
  lemonsqueezy: ["lemonsqueezy.com"],
  gumroad: ["gumroad.com"],
  etsy: ["etsy.com"],
  kofi: ["ko-fi.com"],
  aliexpress: ["aliexpress.com", "aliexpress.us"],
  alibaba: ["alibaba.com"],
};

/** Company behind a link or host name ("buy.stripe.com" → stripe), or null. */
export function brandOf(address: string | null | undefined): BrandId | null {
  if (!address) return null;
  let host: string;
  try {
    host = new URL(/^https?:\/\//i.test(address) ? address : `https://${address}`).hostname.toLowerCase();
  } catch {
    return null;
  }
  for (const [id, hosts] of Object.entries(HOSTS)) if (hosts.some((h) => host === h || host.endsWith(`.${h}`))) return id as BrandId;
  return null;
}

const byName = new Map<string, BrandId>(Object.entries(BRAND_NAMES).map(([id, name]) => [name, id as BrandId]));
const NAMES = new RegExp(`(?<![\\p{L}\\p{N}])(${[...byName.keys()].sort((a, b) => b.length - a.length).join("|")})(?![\\p{L}\\p{N}])`, "gu");

/** Splits a text at the first mention of each company: ["Pay with ", {stripe}, "Stripe", "…"]. */
export function splitBrands(text: string): (string | { brand: BrandId; name: string })[] {
  const out: (string | { brand: BrandId; name: string })[] = [];
  const seen = new Set<BrandId>();
  let from = 0;
  for (const m of text.matchAll(NAMES)) {
    const brand = byName.get(m[1]!)!;
    if (seen.has(brand)) continue;
    seen.add(brand);
    if (m.index > from) out.push(text.slice(from, m.index));
    out.push({ brand, name: m[1]! });
    from = m.index + m[0].length;
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}
