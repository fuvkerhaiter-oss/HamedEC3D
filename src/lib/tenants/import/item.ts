/** One product read from a renter's store or file, before it is saved. Pure helpers (browser and server, unit tested). */
import { fromDecimalString } from "../../money";

export const TITLE_MAX = 80;
export const DESCRIPTION_MAX = 1000;

export interface ImportOption {
  label: string;
  price: number;
  cost: number | null;
  available: boolean;
}
/** As many as one product can have here. */
export const OPTIONS_MAX = 60;

export interface ImportItem {
  /** Which product of the renter's store this is: a second import updates it (tenant_products.import_key). */
  key: string;
  title: string;
  description: string | null;
  /** Integer minor units; null = unreadable or missing. */
  price: number | null;
  link: string | null;
  image: string | null;
  supplierUrl: string | null;
  cost: number | null;
  /** Sizes, colours… for shops that sell with checkout. Missing = sold as it is. */
  options?: ImportOption[];
  /** Can't be imported, and why. */
  problem?: string;
  /** Can be imported but isn't ticked for the renter, and why ("Sold out"). */
  note?: string;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", euro: "€", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", hellip: "…", bull: "•", eacute: "é", egrave: "è", agrave: "à", ccedil: "ç", times: "×", deg: "°" };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi, (all, e: string) => {
    if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? all;
    const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n > 31 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : " ";
  });
}

/** A product description written in HTML → plain text with line breaks (we never store or show a store's HTML). */
export function htmlToText(source: string): string {
  const html = source.slice(0, 60_000);
  const plain = !/<\/?[a-z][^<>]*>/i.test(html); // a simple file: keep its own line breaks
  return decodeEntities(
    plain ? html : html
      .replace(/<!--[\s\S]*?(-->|$)/g, " ")
      .replace(/<(script|style|iframe|noscript)\b[\s\S]*?(<\/\1\s*>|$)/gi, " ")
      .replace(/\s+/g, " ")
      .replace(/<li\b[^<>]*>/gi, "\n• ")
      .replace(/<br\b[^<>]*>|<\/(p|div|h[1-6]|ul|ol|tr|table)\s*>/gi, "\n")
      .replace(/<[^<>]*>/g, ""),
  )
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l && l !== "•")
    .join("\n");
}

/** Cut at a word, with "…". */
export function clip(s: string, max: number): string {
  const t = s.trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\uD800-\uDBFF]$/, "").trimEnd()}…`;
}

/** Description, then the choices (sizes, colours): the choices are kept when the text is too long. */
export function describe(html: string, choices: readonly string[]): string | null {
  const tail = clip(choices.filter(Boolean).join("\n"), 400);
  const body = clip(htmlToText(html), DESCRIPTION_MAX - (tail ? tail.length + 2 : 0));
  return [body, tail].filter(Boolean).join("\n\n") || null;
}

/** "19.99", "€ 19,99", "1,299.00", "1.299,00" → minor units. Null when empty or when the meaning isn't clear ("1.299"). */
export function parsePrice(raw: string): number | null {
  let s = raw.replace(/[\s\u00a0']/g, "").replace(/^(eur|usd|us\$|[€$])|(eur|usd|[€$])$/gi, "");
  if (!/^\d[\d.,]*$/.test(s)) return null;
  const last = Math.max(s.lastIndexOf("."), s.lastIndexOf(","));
  if (last >= 0) {
    const sep = s[last]!;
    const other = sep === "." ? "," : ".";
    const decimals = s.length - last - 1;
    if (s.includes(other)) {
      // Both used: the last one starts the cents, the other one groups thousands.
      if (s.indexOf(sep) !== last) return null;
      s = `${s.slice(0, last).replaceAll(other, "")}.${s.slice(last + 1)}`;
    } else if (s.indexOf(sep) !== last || (sep === "," && decimals === 3)) {
      if (!/^\d{1,3}([.,]\d{3})+$/.test(s)) return null;
      s = s.replaceAll(sep, "");
    } else {
      s = `${s.slice(0, last)}.${s.slice(last + 1)}`;
    }
  }
  s = s.replace(/(\.\d\d)0+$/, "$1").replace(/\.$/, "");
  try {
    const { amount } = fromDecimalString(s, "EUR");
    return amount <= 100_000_000 ? amount : null;
  } catch {
    return null;
  }
}

/** A photo address we can copy: https, no password inside, at most 1000 characters (http is upgraded). */
export function photoUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim().replace(/^\/\//, "https://").replace(/^http:\/\//i, "https://"));
    return u.protocol === "https:" && !u.username && !u.password && u.href.length <= 1000 ? u.href : null;
  } catch {
    return null;
  }
}

/** Shared last step of both readers: lengths, and whether it can be sold at all. */
export function finishItem(i: ImportItem): ImportItem {
  const title = clip(i.title.replace(/\s+/g, " "), TITLE_MAX);
  const problem = title.length < 2 ? "No name" : i.price === null ? "No readable price" : i.price === 0 ? "The price is 0" : undefined;
  return { ...i, key: i.key.slice(0, 200), title, ...(problem ? { problem } : {}) };
}
