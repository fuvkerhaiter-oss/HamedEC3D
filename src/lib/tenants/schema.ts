/** Validation of what tenants submit from their dashboard (FormData → typed input). Prices: integer minor units. */
import { z } from "zod";
import { bool, optStr, str } from "../admin/form";
import { marketCountries } from "../markets";
import { fromDecimalString } from "../money";
import { checkPaymentLink } from "./payment-links";
import { isSignFont, DEFAULT_SIGN_FONT } from "../rentals/sign-fonts";

const blankToUndef = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

/** Optional payment link: blank → null; otherwise must pass checkPaymentLink (normalised). */
export const optPaymentLink = (ownHosts: readonly string[]) =>
  z.preprocess(blankToUndef, z.string().optional()).transform((v, ctx) => {
    if (v === undefined) return null;
    const c = checkPaymentLink(v, ownHosts);
    if (!c.ok) {
      ctx.addIssue({ code: "custom", message: c.error });
      return z.NEVER;
    }
    return c.url;
  });

const handle = z.preprocess(
  blankToUndef,
  z
    .string()
    .trim()
    .transform((s) => s.replace(/^https?:\/\/(www\.)?(instagram\.com|tiktok\.com)\//i, "").replace(/^@/, "").replace(/\/.*$/, ""))
    .pipe(z.string().regex(/^[A-Za-z0-9._]{1,40}$/, "Just the handle, e.g. mybrand"))
    .optional(),
).transform((v) => v ?? null);

const optUrl = z.preprocess(blankToUndef, z.string().trim().max(300).optional()).transform((v, ctx) => {
  if (v === undefined) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
    return u.toString();
  } catch {
    ctx.addIssue({ code: "custom", message: "Enter a web address like mybrand.com" });
    return z.NEVER;
  }
});

export const ProfileInput = (ownHosts: readonly string[]) =>
  z.object({
    brandName: z.string().trim().min(2, "At least 2 characters").max(60),
    tagline: optStr(90),
    about: optStr(1500),
    accentColor: z.string().trim().toLowerCase().regex(/^#[0-9a-f]{6}$/, "Pick a colour"),
    website: optUrl,
    instagram: handle,
    tiktok: handle,
    contactEmail: z.preprocess(blankToUndef, z.string().trim().toLowerCase().email("Enter a valid email").max(254).optional()).transform((v) => v ?? null),
    contactPhone: optStr(40),
    defaultPaymentUrl: optPaymentLink(ownHosts),
    signName: z.string().trim().min(2, "At least 2 characters").max(40),
    signFont: z.string().trim().refine(isSignFont, "Unknown font").default(DEFAULT_SIGN_FONT),
  });
export type ProfileInput = z.infer<ReturnType<typeof ProfileInput>>;

/** "12.50" / "12,50" → 1250 (EUR and USD both have 2 decimals). */
const price = z
  .string()
  .trim()
  .min(1, "Enter a price")
  .transform((v, ctx) => {
    try {
      const m = fromDecimalString(v.replace(",", "."), "EUR");
      if (m.amount < 0 || m.amount > 100_000_000) throw new Error();
      return m.amount;
    } catch {
      ctx.addIssue({ code: "custom", message: "Enter a price like 24.90" });
      return z.NEVER;
    }
  });

export const ProductInput = (ownHosts: readonly string[]) =>
  z.object({
    title: z.string().trim().min(2, "At least 2 characters").max(80),
    description: optStr(1000),
    price,
    currency: z.enum(["EUR", "USD"]),
    paymentUrl: optPaymentLink(ownHosts),
    publish: bool,
  });
export type ProductInput = z.infer<ReturnType<typeof ProductInput>>;

/** Private supplier details of a product (link, cost with shipping, a note). */
export const SupplierInput = z.object({
  supplierUrl: optUrl.refine((v) => v === null || (v.length <= 600 && !/^https?:\/\/[^/]*@/.test(v)), "Paste the product's normal web address"),
  supplierCost: z.preprocess(blankToUndef, price.optional()).transform((v) => v ?? null),
  supplierNote: optStr(300),
});
export type SupplierInput = z.infer<typeof SupplierInput>;

/** What the import page sends: the products the renter ticked. Checked like the product form. */
export const ImportInput = (ownHosts: readonly string[], max: number) =>
  z.object({
    currency: z.enum(["EUR", "USD"]),
    publish: z.boolean(),
    /** "These are my products and I may show their photos." */
    rights: z.literal(true, "Please confirm that these are your products."),
    items: z
      .array(
        z.object({
          key: z.string().min(1).max(200),
          title: z.string().trim().min(2).max(80),
          description: z.string().trim().max(1000).nullable().transform((v) => v || null),
          price: z.number().int().min(1).max(100_000_000),
          link: z.preprocess((v) => v ?? "", optPaymentLink(ownHosts)),
          image: z.string().max(1000).startsWith("https://").nullable(),
          supplierUrl: z.string().max(600).regex(/^https?:\/\//).nullable(),
          cost: z.number().int().min(0).max(100_000_000).nullable(),
          options: z.array(z.object({ label: z.string().trim().min(1).max(80), price: z.number().int().min(1).max(100_000_000), cost: z.number().int().min(0).max(100_000_000).nullable(), available: z.boolean() })).max(60).optional(),
        }),
      )
      .min(1, "Tick at least one product.")
      .max(max, `You can import up to ${max} products at once.`),
  });
export type ImportInput = z.infer<ReturnType<typeof ImportInput>>;

const countries = new Set(marketCountries().map((c) => c.country));
const days = z.coerce.number("Enter a number of days").int("Whole days").min(1, "At least 1 day").max(90, "90 days at most");

/** Seller details, delivery and returns for selling with checkout (tenant_checkout). */
export const CheckoutInput = z
  .object({
    currency: z.enum(["EUR", "USD"]),
    legalName: z.string().trim().min(2, "The name on your business registration").max(120),
    address: z.string().trim().min(10, "Street, postcode and city").max(300),
    country: z.string().regex(/^[A-Z]{2}$/, "Choose a country"),
    registration: z.string().trim().min(3, "For example your SIRET, company or tax number").max(60),
    vatId: optStr(30),
    supportEmail: z.string().trim().toLowerCase().email("Enter a valid email").max(254),
    shipCountries: z.preprocess((v) => (v === undefined ? [] : [v].flat()), z.array(z.string().refine((c) => countries.has(c), "Unknown country")).min(1, "Choose at least one country")).transform((v) => [...new Set(v)]),
    shipPrice: price,
    shipFreeFrom: z.preprocess(blankToUndef, price.optional()).transform((v) => v || null),
    shipDaysMin: days,
    shipDaysMax: days,
    returnsPolicy: z.string().trim().min(20, "Explain it in a sentence or two").max(2000),
    terms: bool.refine((v) => v, "Please confirm this to sell here."),
  })
  .refine((v) => v.shipDaysMax >= v.shipDaysMin, { path: ["shipDaysMax"], message: "Must be the same or longer" })
  .refine((v) => v.shipPrice <= 1_000_000, { path: ["shipPrice"], message: "That is too high" });
export type CheckoutInput = z.infer<typeof CheckoutInput>;

/** Sizes/colours of a product, sent as one JSON field by the options editor. */
export const OptionsInput = z.string().max(20_000).transform((v, ctx) => {
  try {
    return JSON.parse(v) as unknown;
  } catch {
    ctx.addIssue({ code: "custom", message: "Invalid options" });
    return z.NEVER;
  }
}).pipe(z.array(z.object({
  label: z.string().trim().min(1, "Every option needs a name").max(80),
  price: price.refine((n) => n > 0, "The price must be more than 0"),
  cost: z.preprocess(blankToUndef, price.optional()).transform((v) => v ?? null),
  available: z.boolean(),
})).max(60, "60 options at most"));

export const TrackingInput = z.object({
  carrier: z.string().trim().min(2, "e.g. Colissimo, DHL").max(60),
  number: z.string().trim().min(4, "The number your supplier gave you").max(80),
  url: optUrl.refine((v) => v === null || v.length <= 600, "That link is too long"),
});

export const idStr = str(64);
