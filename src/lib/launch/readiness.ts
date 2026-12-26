/**
 * Launch readiness (Admin → Launch readiness, /admin/launch). One row per thing the owner must finish before
 * selling, each with the exact fix. Built from the SAME functions as /api/health and /api/checkout/status
 * (checkoutGate → checkoutOpen), so this page can never disagree with them. Booleans, counts and country codes
 * only: never keys, secrets or personal data.
 *
 * `gatesCheckout` rows are the ones checkoutOpen() requires; checkout opens on its own once they are all green.
 * The other rows are launch hygiene the brief requires (analytics, alerts, MFA, catalogue size, licences).
 */
import type { Db } from "../db/client";
import { checkoutGate, REQUIRED_LEGAL_PAGES, type CheckoutGate } from "../checkout/service";
import { getSetting } from "../admin/services/settings";
import { legalPageProblems, sellerIdentityProblems, type SellerIdentity } from "../legal/readiness";
import { paymentProviderStatuses } from "../payments/registry";
import { mfaRequiredFor } from "../admin/totp";
import { multiplayerEnabled } from "@/features/store3d/multiplayer/rooms";
import { isChristmasSeason } from "@/features/store3d/env/christmas";
import { xmasMusicSrc } from "@/features/store3d/xmas/hall-audio";
import { ASSET_LICENCES, type AssetLicence } from "./asset-licences";

export const TARGET_PUBLISHED_PRODUCTS = 20;
/** Legal pages the launch page checks: the checkout gate's three plus the Legal notice (company details page). */
export const LAUNCH_LEGAL_PAGES = [...REQUIRED_LEGAL_PAGES, "legal-notice"] as const;

export type CheckStatus = "pass" | "fail" | "warn";

export interface LaunchCheck {
  id: string;
  label: string;
  status: CheckStatus;
  /** Required by checkoutOpen(): checkout stays closed while this is not "pass". */
  gatesCheckout: boolean;
  /** What is true right now (counts, booleans, country codes). */
  detail: string;
  /** Exact owner action that turns it green; empty when green. */
  fix: string;
  href?: string;
}

export interface LaunchFacts {
  gate: CheckoutGate;
  /** Files in supabase/migrations this version needs and the database does not have yet. */
  missingMigrations: string[];
  sellerProblems: string[];
  pageProblems: string[];
  marketCountries: number;
  stripe: { configured: boolean; mode: "test" | "live" | "simulator" | "not_configured" };
  publishedProducts: number;
  analyticsDomain: boolean;
  alertWebhook: boolean;
  /** ADMIN_REQUIRE_MFA covers every admin role ("all"). */
  mfaEnforcedForAll: boolean;
  mfaEnforcedForSuperAdmin: boolean;
  admins: { active: number; enrolled: number };
  multiplayerInProduction: boolean;
  christmas: { season: boolean; music: boolean };
  licences: readonly AssetLicence[];
}

const ok = (b: boolean): CheckStatus => (b ? "pass" : "fail");

export function buildLaunchChecks(f: LaunchFacts): LaunchCheck[] {
  const unlicensed = f.licences.filter((l) => l.inUse && !l.confirmed);
  const servedTotal = f.licences.filter((l) => l.inUse).length;
  return [
    {
      id: "database",
      label: "Database has every update this version needs",
      status: ok(f.missingMigrations.length === 0),
      gatesCheckout: false,
      detail: f.missingMigrations.length ? `Missing: ${f.missingMigrations.join(", ")}. Until then parts of the shop fail (sign-ups, free trials, the club, product import or discount codes).` : "Up to date.",
      fix: f.missingMigrations.length ? "Paste docs/live-database-update.sql into the Supabase SQL editor and press Run. It keeps copies and skips what is already there." : "",
    },
    {
      id: "seller",
      label: "Seller identity complete and valid",
      status: ok(f.sellerProblems.length === 0),
      gatesCheckout: true,
      detail: f.sellerProblems.length ? f.sellerProblems.join("; ") : "Legal name, address with postcode and city, VAT and register number pass the check.",
      fix: f.sellerProblems.length ? "Enter your real legal name, full registered address, VAT number (or the exemption) and register number (have your accountant check them)." : "",
      href: "/admin/settings",
    },
    {
      id: "legal-pages",
      label: "Terms, Privacy, Returns and Legal notice published and passing the gate",
      status: ok(f.pageProblems.length === 0),
      gatesCheckout: true,
      detail: f.pageProblems.length ? f.pageProblems.join("; ") : "All four pages are published with no template text.",
      fix: f.pageProblems.length ? "Fill every [bracket] and remove the TEMPLATE line, have them reviewed, then publish each page." : "",
      href: "/admin/content",
    },
    {
      id: "shipping",
      label: "Shipping coverage",
      status: f.gate.shippable.length === 0 ? "fail" : f.gate.shippable.length < f.marketCountries ? "warn" : "pass",
      gatesCheckout: true,
      detail: `${f.gate.shippable.length} of ${f.marketCountries} market countries can be quoted${f.gate.shippable.length ? `: ${f.gate.shippable.slice(0, 12).join(", ")}${f.gate.shippable.length > 12 ? "…" : ""}` : ""}.`,
      fix: f.gate.shippable.length === 0 ? "Create zones (e.g. FR, EU, US) with methods priced in EUR for EU countries and USD for the US, using your carrier/supplier prices." : f.gate.shippable.length < f.marketCountries ? "Optional: add zones for the remaining countries you want to sell to." : "",
      href: "/admin/shipping",
    },
    {
      id: "payments",
      label: "Stripe configured",
      status: f.gate.paymentsReason ? "fail" : f.stripe.mode === "test" || f.stripe.mode === "simulator" ? "warn" : "pass",
      gatesCheckout: true,
      detail: f.gate.paymentsReason ? "Payments are not configured." : `Configured, ${f.stripe.mode === "live" ? "LIVE mode (real money)" : f.stripe.mode === "test" ? "TEST mode (no real money)" : "development simulator"}.`,
      fix: f.gate.paymentsReason
        ? "Set STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET in Vercel (and STRIPE_ALLOW_LIVE=true for live keys), then redeploy."
        : f.stripe.mode === "live" ? "" : "Make one test order on a preview deploy, then switch to live keys (STRIPE_ALLOW_LIVE=true) and make + refund one live order.",
    },
    {
      id: "checkout",
      label: "Online ordering open (same check as /api/health)",
      status: ok(f.gate.open),
      gatesCheckout: true,
      detail: f.gate.open ? "checkout: true — customers can order." : "checkout: false — opens by itself once the rows above marked “gates checkout” are green.",
      fix: "",
    },
    {
      id: "products",
      label: `Published products (target ≥ ${TARGET_PUBLISHED_PRODUCTS})`,
      status: f.publishedProducts >= TARGET_PUBLISHED_PRODUCTS ? "pass" : f.publishedProducts > 0 ? "warn" : "fail",
      gatesCheckout: false,
      detail: `${f.publishedProducts} real product(s) published (samples not counted).`,
      fix: f.publishedProducts >= TARGET_PUBLISHED_PRODUCTS ? "" : "Add real pet products with photos and 40+ character descriptions (Products, or CSV import — see docs/ADDING_PRODUCTS.md).",
      href: "/admin/products",
    },
    {
      id: "analytics",
      label: "Analytics domain set",
      status: ok(f.analyticsDomain),
      gatesCheckout: false,
      detail: f.analyticsDomain ? "NEXT_PUBLIC_PLAUSIBLE_DOMAIN is set." : "NEXT_PUBLIC_PLAUSIBLE_DOMAIN is not set: funnel events are dropped.",
      fix: f.analyticsDomain ? "" : "Create a Plausible site and set NEXT_PUBLIC_PLAUSIBLE_DOMAIN=wegoshiiip.com in Vercel, then redeploy.",
    },
    {
      id: "alerts",
      label: "Alert webhook set",
      status: ok(f.alertWebhook),
      gatesCheckout: false,
      detail: f.alertWebhook ? "OPS_ALERT_WEBHOOK_URL is set (https)." : "OPS_ALERT_WEBHOOK_URL is not set: server errors only reach the Vercel logs.",
      fix: f.alertWebhook ? "" : "Create a Slack/Discord incoming webhook and set OPS_ALERT_WEBHOOK_URL in Vercel (see OPS.md).",
    },
    {
      id: "mfa",
      label: "Admin two-factor enrolled and enforced",
      status: f.mfaEnforcedForAll && f.admins.enrolled === f.admins.active ? "pass" : f.admins.enrolled > 0 && f.mfaEnforcedForSuperAdmin ? "warn" : "fail",
      gatesCheckout: false,
      detail: `${f.admins.enrolled} of ${f.admins.active} active admin(s) enrolled; enforced for ${f.mfaEnforcedForAll ? "all admins" : f.mfaEnforcedForSuperAdmin ? "super admins only" : "nobody"}.`,
      fix: f.mfaEnforcedForAll && f.admins.enrolled === f.admins.active ? "" : "Each admin enrols in Security → Two-factor; then set ADMIN_REQUIRE_MFA=all in Vercel.",
      href: "/admin/security",
    },
    {
      id: "multiplayer",
      label: "Multiplayer / voice off in production",
      status: f.multiplayerInProduction ? "warn" : "pass",
      gatesCheckout: false,
      detail: f.multiplayerInProduction ? "NEXT_PUBLIC_MULTIPLAYER=on: peer-to-peer rooms and voice are live." : "Off (NEXT_PUBLIC_MULTIPLAYER is not \"on\").",
      fix: f.multiplayerInProduction ? "Keep only with a TURN relay, moderation and an updated privacy policy; otherwise remove NEXT_PUBLIC_MULTIPLAYER." : "",
    },
    {
      id: "christmas-music",
      label: "Christmas music",
      status: "pass",
      gatesCheckout: false,
      detail: f.christmas.music ? "On: its licence is confirmed in ASSET_INVENTORY.md." : `Off (no confirmed licence in ASSET_INVENTORY.md)${f.christmas.season ? "; the regular store track plays at Christmas" : ""}.`,
      fix: "",
    },
    {
      id: "licences",
      label: "Asset licence register (ASSET_INVENTORY.md)",
      status: unlicensed.length ? "warn" : "pass",
      gatesCheckout: false,
      detail: `${servedTotal - unlicensed.length} of ${servedTotal} served asset groups have a confirmed licence${unlicensed.length ? `. Unknown: ${unlicensed.map((l) => l.file.replace(/^public\//, "")).join(", ")}` : ""}.`,
      fix: unlicensed.length ? "Record author, licence and proof for each row in ASSET_INVENTORY.md (or replace the asset), then mark it confirmed in src/lib/launch/asset-licences.ts." : "",
    },
  ];
}

/** Gathers the facts from the database and environment (server only). Throws if the database fails. */
export async function gatherLaunchFacts(db: Db, env: NodeJS.ProcessEnv = process.env, now = new Date()): Promise<LaunchFacts> {
  const [updates, gate, seller, pages, products, admins] = await Promise.all([
    // One thing each of the newest migrations creates.
    db<{ pets: boolean; signups: boolean; trials: boolean; club: boolean; wardrobe: boolean; imports: boolean; shopOrders: boolean; withdrawals: boolean; assistant: boolean }[]>`
      select exists (select 1 from public.categories where slug in ('dogs', 'cats', 'toys', 'feeding', 'beds-comfort', 'grooming', 'walking-travel', 'health-care')) as pets,
             to_regclass('public.launch_signups') is not null as signups,
             to_regclass('public.shop_lease_payments') is not null as trials,
             to_regclass('public.club_entries') is not null as club,
             exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'club_members' and column_name = 'stage_name') as wardrobe,
             exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tenant_products' and column_name = 'import_key') as imports,
             to_regclass('public.tenant_orders') is not null as "shopOrders",
             to_regclass('public.tenant_withdrawals') is not null as withdrawals,
             to_regclass('public.agent_conversations') is not null as assistant`,
    checkoutGate(db, env),
    getSetting(db, "store.seller") as Promise<SellerIdentity | null>,
    db<{ slug: string; published_body: string }[]>`
      select slug, published_body from public.cms_pages
       where status = 'published' and published_body is not null and slug = any(${[...LAUNCH_LEGAL_PAGES]})`,
    db<{ n: number }[]>`
      select count(*)::int as n from public.products
       where status = 'published' and deleted_at is null and is_mock = false`,
    db<{ active: number; enrolled: number }[]>`
      select count(*)::int as active, count(*) filter (where totp_enabled_at is not null and totp_secret_enc is not null)::int as enrolled
        from public.admin_users where is_active`,
  ]);
  const stripe = paymentProviderStatuses(env).find((s) => s.id === "stripe")!;
  const sim = env.PAYMENT_PROVIDER === "dev-simulator" && paymentProviderStatuses(env).find((s) => s.id === "dev-simulator")?.configured;
  const hook = (env.OPS_ALERT_WEBHOOK_URL ?? "").trim();
  return {
    gate,
    missingMigrations: ([["pets", "20261208000001_pet_categories.sql"], ["signups", "20261209000001_launch_signups.sql"], ["trials", "20261218000001_rental_trials.sql"], ["club", "20261223000001_rewards_club.sql"], ["wardrobe", "20261225000001_club_wardrobe.sql"], ["imports", "20261226000001_tenant_dropshipping.sql"], ["shopOrders", "20261227000001_tenant_checkout.sql"], ["withdrawals", "20261227000002_tenant_commission.sql"], ["assistant", "20261228000001_ai_agent.sql"]] as const)
      .filter(([key]) => !updates[0]?.[key]).map(([, file]) => file),
    sellerProblems: sellerIdentityProblems(seller),
    pageProblems: legalPageProblems(pages.map((p) => ({ slug: p.slug, body: p.published_body })), LAUNCH_LEGAL_PAGES),
    marketCountries: gate.shippable.length + gate.notShippable.length,
    stripe: sim ? { configured: true, mode: "simulator" } : { configured: stripe.configured, mode: stripe.mode },
    publishedProducts: products[0]?.n ?? 0,
    analyticsDomain: Boolean((env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN ?? "").trim()),
    alertWebhook: hook.startsWith("https://"),
    mfaEnforcedForAll: mfaRequiredFor("SUPPORT", env),
    mfaEnforcedForSuperAdmin: mfaRequiredFor("SUPER_ADMIN", env),
    admins: { active: admins[0]?.active ?? 0, enrolled: admins[0]?.enrolled ?? 0 },
    multiplayerInProduction: multiplayerEnabled(env.NEXT_PUBLIC_MULTIPLAYER, "production"),
    christmas: { season: isChristmasSeason(now, env.NEXT_PUBLIC_CHRISTMAS), music: xmasMusicSrc(env.NEXT_PUBLIC_XMAS_MUSIC_SRC) !== null },
    licences: ASSET_LICENCES,
  };
}
