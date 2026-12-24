/**
 * Storefront-facing settings and content managed in the admin (store_settings, cms_pages).
 * Without a database every value falls back to the built-in defaults, so the storefront never breaks.
 */
import { cache } from "react";
import { cachedPublic, STOREFRONT_TAG } from "../cache/public-data";
import { getSql, isDbConfigured } from "../db/client";
import { logFallback } from "../log";
import { sellerIdentityProblems } from "../legal/readiness";
import { EMPTY_SUPPORTERS, normalizeSupporters, SUPPORTERS_KEY, type SupportersWall } from "./supporters";

export interface HomeContent {
  heroEyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  announcement: string;
}

/**
 * Public business details for the Contact/About and legal pages: only what the owner entered in Admin → Settings,
 * and the legal identity only once it passes the launch check (lib/legal/readiness.ts). Never invented.
 */
export interface PublicBusiness {
  /** Seller identity complete and valid (same check as the checkout legal gate). */
  verified: boolean;
  legalName: string;
  address: string;
  vatNumber: string;
  rea: string;
  rcs: string;
  siret: string;
  vatExempt: boolean;
  supportEmail: string;
}

export const EMPTY_BUSINESS: PublicBusiness = { verified: false, legalName: "", address: "", vatNumber: "", rea: "", rcs: "", siret: "", vatExempt: false, supportEmail: "" };

export function publicBusiness(seller: unknown, supportEmail: unknown, env: Partial<NodeJS.ProcessEnv> = process.env): PublicBusiness {
  const s = (seller && typeof seller === "object" ? seller : {}) as Record<string, unknown>;
  const verified = sellerIdentityProblems(s).length === 0;
  const email = str(supportEmail, 254).trim() || (env.SUPPORT_EMAIL ?? "").trim() || str(s.email, 254).trim();
  return {
    verified,
    legalName: verified ? str(s.legalName, 200).trim() : "",
    address: verified ? str(s.address, 500).trim() : "",
    vatNumber: verified ? str(s.vatNumber, 40).trim() : "",
    rea: verified ? str(s.rea, 40).trim() : "",
    rcs: verified ? str(s.rcs, 80).trim() : "",
    siret: verified ? str(s.siret, 20).trim() : "",
    vatExempt: verified && s.vatExempt === true,
    supportEmail: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? email : "",
  };
}

export interface StorefrontSettings {
  home: HomeContent;
  business: PublicBusiness;
  /** 3D store supporters wall (edited in /admin/supporters). */
  supporters: SupportersWall;
  /** Saving mode (Admin → Limits & savings): lighter pages while a monthly allowance is nearly used up. */
  saver: boolean;
}

const EMPTY_HOME: HomeContent = { heroEyebrow: "", heroTitle: "", heroSubtitle: "", announcement: "" };

const str = (v: unknown, max = 400) => (typeof v === "string" ? v.slice(0, max) : "");

async function loadStorefrontSettings(): Promise<StorefrontSettings> {
  if (!isDbConfigured()) return { home: EMPTY_HOME, business: publicBusiness(null, null), supporters: EMPTY_SUPPORTERS, saver: false };
  const rows = await getSql()<{ key: string; value: unknown }[]>`
    select key, value from public.store_settings where key in ('storefront.home', 'store.seller', 'store.support_email', 'usage.state', ${SUPPORTERS_KEY})`;
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const home = (map.get("storefront.home") ?? {}) as Record<string, unknown>;
  return {
    home: {
      heroEyebrow: str(home.heroEyebrow, 80),
      heroTitle: str(home.heroTitle, 120),
      heroSubtitle: str(home.heroSubtitle, 400),
      announcement: str(home.announcement, 200),
    },
    business: publicBusiness(map.get("store.seller"), map.get("store.support_email")),
    supporters: normalizeSupporters(map.get(SUPPORTERS_KEY)),
    saver: (map.get("usage.state") as { saver?: unknown } | undefined)?.saver === true,
  };
}

const settingsFallback = (err: unknown): StorefrontSettings => {
  logFallback("storefront settings unavailable", err);
  return { home: EMPTY_HOME, business: EMPTY_BUSINESS, supporters: EMPTY_SUPPORTERS, saver: false };
};

export interface PublishedPage {
  slug: string;
  title: string;
  body: string;
  publishedAt: string | null;
}

/** Deduplicated per request (metadata + page both ask); the page itself is ISR. */
export const getPublishedPage = cache(async (slug: string): Promise<PublishedPage | null> => {
  if (!isDbConfigured() || !/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const [row] = await getSql()<{ slug: string; title: string; published_body: string; published_at: Date | null }[]>`
    select slug, title, published_body, published_at from public.cms_pages
     where slug = ${slug} and status = 'published' and published_body is not null`;
  return row ? { slug: row.slug, title: row.title, body: row.published_body, publishedAt: row.published_at?.toISOString() ?? null } : null;
});

async function loadPublishedPages(): Promise<{ slug: string; title: string; updatedAt: string | null }[]> {
  if (!isDbConfigured()) return [];
  // updatedAt as text: the shared cache stores JSON (a Date would come back as a string anyway).
  return await getSql()<{ slug: string; title: string; updatedAt: string | null }[]>`
    select slug, title, to_char(published_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as "updatedAt" from public.cms_pages where status = 'published' and published_body is not null order by title`;
}

// Public, identical for every visitor and read by the site layout on every page: shared server cache,
// expired immediately by the admin content/settings/page actions (expirePublicData(STOREFRONT_TAG)).
export const getStorefrontSettings = cache(cachedPublic("storefront-settings-v4", STOREFRONT_TAG, loadStorefrontSettings, { fallback: settingsFallback }));
export const listPublishedPages = cache(cachedPublic("published-pages-v1", STOREFRONT_TAG, loadPublishedPages, { fallback: () => [] }));
