/** Product files (CSV) → products. Reads Shopify's product export and any simple file with a header row. Runs in the browser. */
import { clip, describe, finishItem, OPTIONS_MAX, parsePrice, photoUrl, type ImportItem, type ImportOption } from "./item";

export const CSV_MAX_BYTES = 8 * 1024 * 1024;
export const CSV_MAX_ITEMS = 1000;

export class CsvError extends Error {
  override name = "CsvError";
}

/** RFC 4180 with quotes, line breaks inside quotes, BOM, and "," ";" or tab (the one the header row uses most). */
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^\uFEFF/, "");
  const head = s.slice(0, s.search(/[\r\n]|$/));
  const sep = [",", ";", "\t"].map((c) => [c, head.split(c).length] as const).sort((a, b) => b[1] - a[1])[0]![0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endRow = () => {
    row.push(cell);
    if (row.some((c) => c.trim())) rows.push(row);
    row = [];
    cell = "";
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && !cell.trim()) {
      quoted = true;
      cell = "";
    } else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      endRow();
    } else cell += c;
  }
  endRow();
  return rows;
}

/** Accepted header names, best first (compared in lower case without spaces or signs). */
const COLUMNS = {
  handle: ["handle", "urlhandle"],
  title: ["title", "name", "productname", "producttitle", "product"],
  description: ["bodyhtml", "description", "body", "shortdescription"],
  price: ["variantprice", "saleprice", "price", "regularprice"],
  image: ["imagesrc", "productimageurl", "imageurl", "imagelink", "images", "image", "photo", "photourl"],
  link: ["buylink", "paymentlink", "productlink", "producturl", "link", "url", "permalink", "externalurl"],
  cost: ["suppliercost", "costperitem", "cost"],
  supplier: ["supplierlink", "supplierurl", "supplier"],
  sku: ["sku", "variantsku", "id"],
  status: ["status"],
  published: ["published", "publishedononlinestore"],
} as const;
type Column = keyof typeof COLUMNS;

export interface CsvResult {
  items: ImportItem[];
  /** It is a Shopify export: the file has no product addresses, so Buy links need the store's address. */
  shopify: boolean;
  /** More products than CSV_MAX_ITEMS. */
  cut: boolean;
}

const httpUrl = (v: string): string | null => {
  try {
    const u = new URL(v);
    return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password && u.href.length <= 600 ? u.href : null;
  } catch {
    return null;
  }
};

/** `storeHost` ("mybrand.com") makes the Buy links of a Shopify export. */
export function readProductCsv(text: string, storeHost: string | null = null): CsvResult {
  const [header, ...rows] = parseCsv(text);
  if (!header) throw new CsvError("The file is empty.");
  const names = header.map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const cols = Object.fromEntries((Object.keys(COLUMNS) as Column[]).map((c) => [c, COLUMNS[c].map((n) => names.indexOf(n)).filter((i) => i >= 0)])) as Record<Column, number[]>;
  /** First filled cell among the accepted columns. */
  const get = (r: string[], c: Column): string => {
    for (const i of cols[c]) if (r[i]?.trim()) return r[i].trim();
    return "";
  };
  if (!cols.title.length || !cols.price.length) throw new CsvError("The first line must name the columns, with at least “title” and “price”. Download our example file to see how.");
  const shopify = cols.handle.length > 0;
  const optionCols = [1, 2, 3].map((n) => ({ name: names.indexOf(`option${n}name`), value: names.indexOf(`option${n}value`) })).filter((o) => o.value >= 0);

  // Shopify writes one line per variant and per extra photo, all with the same handle: put them back together.
  const groups = new Map<string, string[][]>();
  rows.forEach((r, n) => {
    const id = shopify ? get(r, "handle") : `${n}`;
    if (id) groups.set(id, [...(groups.get(id) ?? []), r]);
  });

  const items: ImportItem[] = [];
  const seen = new Set<string>();
  for (const [handle, lines] of groups) {
    if (items.length >= CSV_MAX_ITEMS) return { items, shopify, cut: true };
    const first = lines[0]!;
    const all = (c: Column) => lines.map((r) => get(r, c)).filter(Boolean);
    const title = all("title")[0] ?? "";
    const prices = all("price").map(parsePrice).filter((p) => p !== null);
    const price = prices.length ? Math.min(...prices) : null;
    const choices = optionCols.map((o) => {
      const name = first[o.name]?.trim();
      const values = [...new Set(lines.map((r) => r[o.value]?.trim()).filter((v): v is string => !!v && v !== "Default Title"))];
      return name && values.length ? `${name}: ${values.join(", ")}` : "";
    });
    if (prices.some((p) => p !== price)) choices.push("The price depends on the option you choose.");
    const options = new Map<string, ImportOption>();
    for (const r of lines) {
      const label = clip(optionCols.map((o) => r[o.value]?.trim()).filter((v) => v && v !== "Default Title").join(" / "), 80);
      const p = parsePrice(get(r, "price"));
      if (label && p && !options.has(label) && options.size < OPTIONS_MAX) options.set(label, { label, price: p, cost: parsePrice(get(r, "cost")), available: true });
    }
    const status = get(first, "status").toLowerCase();
    const off = (status && status !== "active" && status !== "published" && status !== "publish") || /^(false|0|no)$/i.test(get(first, "published"));
    const id = shopify ? handle : get(first, "sku") || title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-");
    let key = `${shopify ? "handle" : "row"}:${id}`.slice(0, 190);
    for (let n = 2; seen.has(key); n++) key = `${key.replace(/~\d+$/, "")}~${n}`;
    seen.add(key);
    items.push(
      finishItem({
        key,
        title,
        description: describe(all("description")[0] ?? "", choices),
        price,
        link: get(first, "link") || (shopify && storeHost ? `https://${storeHost}/products/${encodeURIComponent(handle)}` : null),
        // Several photos in one cell: the first one.
        image: photoUrl(/https?:\/\/\S+?(?=[,;|]?\s|[,;|]https?:|$)/i.exec(all("image")[0] ?? "")?.[0]),
        supplierUrl: httpUrl(get(first, "supplier")),
        cost: parsePrice(all("cost")[0] ?? ""),
        ...(options.size ? { options: [...options.values()] } : {}),
        ...(off ? { note: "Not published in your store" } : {}),
      }),
    );
  }
  if (!items.length) throw new CsvError("We found the column names but no products under them.");
  return { items, shopify, cut: false };
}

export const CSV_EXAMPLE = [
  "title,price,description,image,buy link,supplier link,supplier cost",
  '"Rope tug toy",12.90,"Cotton rope, 40 cm",https://example.com/photos/rope.jpg,https://buy.stripe.com/your-link,https://www.aliexpress.com/item/your-item.html,3.80',
  '"Cosy cat bed",34.90,"Soft round bed with washable cover",https://example.com/photos/bed.jpg,https://buy.stripe.com/your-other-link,https://www.aliexpress.com/item/your-other-item.html,11.50',
].join("\r\n");
