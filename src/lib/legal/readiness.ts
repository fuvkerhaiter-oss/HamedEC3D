/**
 * Legal launch gate (pure, unit tested). Production checkout refuses orders while the published legal pages still
 * contain template text or the seller identity (Settings → Seller details) is missing or looks like a placeholder.
 * Deliberately broad: a false "not ready" costs a minute of editing; a false "ready" means selling under a
 * placeholder identity. Nothing here decides legal content; it only refuses obviously unfinished text.
 */

export interface LegalPageText {
  slug: string;
  body: string;
}

export interface SellerIdentity {
  legalName?: unknown;
  address?: unknown;
  vatNumber?: unknown;
  /** Italian company register number (REA), e.g. "MI-2101234". Required when the seller is Italian. */
  rea?: unknown;
  email?: unknown;
}

/** Signals that text is still a template. Each one is a reason to block, never a reason to auto-fill. */
const PLACEHOLDER_PATTERNS: [RegExp, string][] = [
  [/\[[^\]\n]*[A-Za-z][^\]\n]*\]/, "a [bracketed] placeholder"],
  [/\{\{[^}]*\}\}/, "a {{template}} variable"],
  [/<\s*(?:insert|your|company|name|address|vat|todo)[^>]*>/i, "an <insert …> placeholder"],
  [/^\s*TEMPLATE\b/m, "the TEMPLATE banner"],
  [/\bCHOOSE (?:ONE|AND EXPLAIN)\b/, "an unmade \"choose one\" decision"],
  [/\b(?:TODO|TBD|FIXME)\b/, "a TODO/TBD note"],
  [/\blorem ipsum\b/i, "lorem ipsum filler"],
  [/\bX{3,}\b/, "an XXX placeholder"],
  [/\b(?:PLACEHOLDER|INSERT (?:HERE|NAME|ADDRESS))\b/i, "the word PLACEHOLDER"],
  [/\b(?:your company(?: name)?|company name here|acme (?:inc|ltd|corp))\b/i, "a sample company name"],
  [/@example\.(?:com|org|net)\b/i, "an example.com email"],
];

/** First placeholder signal found in `text`, or null when none. */
export function placeholderSignal(text: string): string | null {
  for (const [re, label] of PLACEHOLDER_PATTERNS) {
    const m = text.match(re);
    if (m) return `${label} ("${m[0].slice(0, 40)}")`;
  }
  const dummy = text.match(DUMMY_DIGITS);
  if (dummy) return `a dummy number ("${dummy[0]}")`;
  return null;
}

/** Six or more consecutive ascending/descending digits ("1234567", "9876543"): never a real VAT/REA/register number. */
const DUMMY_DIGITS = /(?<!\d)\d*(?:012345|123456|234567|345678|456789|987654|876543|765432|654321|543210)\d*(?!\d)/;

export function hasDummyDigits(value: string): boolean {
  return DUMMY_DIGITS.test(value);
}

/**
 * Italian Partita IVA: 11 digits (optional "IT" prefix) whose last digit is the official check digit
 * (odd positions summed; even positions doubled, minus 9 when over 9; check = (10 − total mod 10) mod 10).
 */
export function isValidItalianVat(value: string): boolean {
  const d = value.replace(/[\s.-]/g, "").replace(/^IT/i, "");
  if (!/^\d{11}$/.test(d)) return false;
  let total = 0;
  for (let i = 0; i < 10; i++) {
    const n = Number(d[i]);
    if (i % 2 === 0) total += n;
    else total += n * 2 > 9 ? n * 2 - 9 : n * 2;
  }
  return (10 - (total % 10)) % 10 === Number(d[10]);
}

/**
 * Italian REA (Repertorio Economico Amministrativo) number: 2-letter province code + 4–7 digits ("MI-2101234",
 * "RM 1234560"). Sequential or repeated digits are refused as dummies.
 */
export function isValidRea(value: string): boolean {
  const v = value.trim().toUpperCase().replace(/^REA[\s:.-]*/, "");
  const m = v.match(/^([A-Z]{2})[\s.-]*(\d{4,7})$/);
  if (!m) return false;
  const digits = m[2]!;
  return !hasDummyDigits(digits) && !/^(\d)\1+$/.test(digits);
}

/** "20100 Milano", "Milano 20100", "Austin, TX 78701": a 4–6 digit postcode next to a place name. */
export function hasPostcodeAndCity(address: string): boolean {
  const a = address.replace(/\s+/g, " ");
  return /(?<![\d-])\d{4,6}(?![\d-])[ ,]+(?:[A-Z]{2}[ ,]+)?\p{L}{2,}/u.test(a) || /\p{L}{2,}[ ,]+(?:[A-Z]{2}[ ,]+)?\d{4,6}(?![\d-])/u.test(a);
}

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

/** Problems with the seller identity shown on invoices and legal pages. Empty = looks complete. */
export function sellerIdentityProblems(seller: SellerIdentity | null | undefined): string[] {
  const s = seller ?? {};
  const out: string[] = [];
  const name = str(s.legalName);
  const address = str(s.address);
  const vat = str(s.vatNumber).replace(/[\s.-]/g, "");
  const email = str(s.email);
  if (name.length < 2) out.push("seller legal name is missing");
  else if (placeholderSignal(name)) out.push("seller legal name looks like a placeholder");
  if (address.length < 10) out.push("seller registered address is missing or too short");
  else if (placeholderSignal(address)) out.push("seller address looks like a placeholder");
  if (!vat) out.push("seller VAT / tax number is missing");
  else if (placeholderSignal(str(s.vatNumber)) || !/^[A-Z0-9]{6,20}$/i.test(vat) || !/\d{4,}/.test(vat) || /^(\d)\1+$/.test(vat.replace(/^[A-Z]{2}/i, ""))) {
    out.push("seller VAT / tax number does not look like a real number");
  } else if (hasDummyDigits(vat)) {
    out.push("seller VAT / tax number looks like a dummy (sequential digits)");
  } else if (/^IT/i.test(vat) || (/^\d{11}$/.test(vat) && /\bital(y|ia)\b/i.test(address))) {
    if (!isValidItalianVat(vat)) out.push("seller VAT number is not a valid Italian Partita IVA (check digit does not match)");
  }
  if (address.length >= 10 && !hasPostcodeAndCity(address)) out.push("seller address needs a postcode and city");
  const rea = str(s.rea);
  const italian = /^IT/i.test(vat) || /\bital(y|ia)\b/i.test(address);
  if (rea && (placeholderSignal(rea) || !isValidRea(rea))) out.push("seller REA number does not look real (expected e.g. MI-2101234)");
  else if (!rea && italian) out.push("seller REA number is missing (required for an Italian company)");
  if (email && (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || placeholderSignal(email))) out.push("seller email looks invalid");
  return out;
}

/** Problems in the published legal pages. `required` lists slugs that must exist. Empty = no obvious gaps. */
export function legalPageProblems(pages: readonly LegalPageText[], required: readonly string[]): string[] {
  const out: string[] = [];
  const bySlug = new Map(pages.map((p) => [p.slug, p.body ?? ""]));
  for (const slug of required) {
    const body = bySlug.get(slug);
    if (body === undefined) {
      out.push(`${slug} page is not published`);
      continue;
    }
    if (body.trim().length < 400) {
      out.push(`${slug} page is too short to be a real policy`);
      continue;
    }
    const sig = placeholderSignal(body);
    if (sig) out.push(`${slug} page still contains ${sig}`);
  }
  return out;
}

/** Shown instead of identity numbers while the seller details are not complete and valid. */
export const IDENTITY_PENDING_TEXT = "company details are being finalised";
export const IDENTITY_PENDING_SENTENCE = "Company details are being finalised";

const IDENTITY_NUMBER =
  /\b(VAT(?: number| no\.?| ID)?|P\.?\s?IVA|Partita IVA|tax (?:number|ID)|company register(?: \(REA\))?|REA(?: number| no\.?)?|codice fiscale)(\s*[:#]?\s*(?:no\.?|n\.)?\s*)([A-Z]{0,2}[\s-]?\d[\d\s.-]{3,}\d)/gi;

/**
 * Public legal pages while the seller identity is invalid: VAT / REA / tax numbers and any dummy digit run are
 * replaced with an honest "being finalised" note, so the site never shows invented numbers (the live Terms had
 * IT12345678901 / REA 1234567). Pure; the stored page text is not changed.
 */
export function redactUnverifiedIdentity(body: string): string {
  return body
    .replace(IDENTITY_NUMBER, (_m, label: string) => `${label}: ${IDENTITY_PENDING_TEXT}`)
    .replace(new RegExp(DUMMY_DIGITS.source, "g"), `(${IDENTITY_PENDING_TEXT})`);
}

/** Combined launch check; the seller identity is also checked to appear in the terms page when both exist. */
export function legalReadiness(
  pages: readonly LegalPageText[],
  seller: SellerIdentity | null | undefined,
  required: readonly string[],
): string[] {
  const problems = [...legalPageProblems(pages, required), ...sellerIdentityProblems(seller)];
  const terms = pages.find((p) => p.slug === "terms")?.body ?? "";
  const name = str(seller?.legalName);
  if (terms && name.length >= 2 && !problems.length && !terms.toLowerCase().includes(name.toLowerCase())) {
    problems.push("terms page does not name the seller's legal name");
  }
  return problems;
}
