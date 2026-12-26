import { CURRENCY_EXPONENT, type CurrencyCode } from "@/lib/money";
import type { DoorStyle } from "@/lib/rentals/door-style";
import { AVENUES } from "@/features/store3d/env/mall";
import type { ShopUnit } from "@/features/store3d/env/shops";

/** Tab-only storage key: brand name typed on the home page sign, used to fill in the booking form. */
export const BRAND_DRAFT_KEY = "wego:brand-draft";

/** "$20", "$12.50", "€150": whole amounts without ".00" (prices on the rental page). */
export function fmtPrice(amount: number, currency: CurrencyCode): string {
  const exp = CURRENCY_EXPONENT[currency];
  const value = amount / 10 ** exp;
  const whole = amount % 10 ** exp === 0;
  return new Intl.NumberFormat(currency === "EUR" ? "en-IE" : "en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: whole ? 0 : exp,
    maximumFractionDigits: exp,
  }).format(value);
}

export function fmtDay(iso: string | Date | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/** "Golden Avenue, left side". Left and right as you walk in from the entrance hall. */
export function shopWhere(u: Pick<ShopUnit, "side" | "avenue">): string {
  return `${AVENUES[u.avenue].name}, ${u.side === "S" ? "left" : "right"} side`;
}

/** Shop data the public pages and the 3D store share (dates as ISO strings: safe to pass to client components). */
export interface PublicShop {
  id: string;
  label: string;
  /** Where it is, e.g. "Golden Avenue, left side". */
  where: string;
  widthM: number;
  depthM: number;
  state: "available" | "held" | "rented";
  until: string | null;
  brand: string | null;
  /** The tenant's open storefront (brand + published products), when the shop is rented and opened by them. */
  storefront: PublicStorefront | null;
  /** The tenant's door frame colour + lighting while rented (null = the default look). */
  door: DoorStyle | null;
  /** The tenant's logo for the 3D shop sign while rented (also before they open the shop), else null. */
  logoUrl: string | null;
  /** Typeface id for the 3D shop sign (lib/rentals/sign-fonts.ts); null = default house font. */
  signFont: string | null;
  /** Ad slide image URLs shown on the big TVs inside the 3D shop. */
  adSlides?: string[];
}

export interface PublicTenantProduct {
  id: string;
  title: string;
  description: string | null;
  /** Integer minor units. */
  price: number;
  currency: CurrencyCode;
  imageUrl: string | null;
  /** Host the Buy button goes to ("buy.stripe.com"); null = no payment link yet. */
  buyHost: string | null;
  /** Shoppers can buy it on this site (/buy/[id]). */
  checkout?: boolean;
}

export interface PublicStorefront {
  tenantId: string;
  brand: string;
  tagline: string | null;
  about: string | null;
  /** #rrggbb */
  accent: string;
  logoUrl: string | null;
  website: string | null;
  instagram: string | null;
  products: PublicTenantProduct[];
  /** Typeface id for the 3D shop sign (lib/rentals/sign-fonts.ts). */
  signFont: string;
}
