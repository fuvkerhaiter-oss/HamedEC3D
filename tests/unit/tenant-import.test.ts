import { test } from "node:test";
import assert from "node:assert/strict";
import { clip, describe, htmlToText, parsePrice, photoUrl } from "../../src/lib/tenants/import/item";
import { CSV_EXAMPLE, CsvError, parseCsv, readProductCsv } from "../../src/lib/tenants/import/csv";
import { readShopifyOptions, readShopifyStore, storeHost } from "../../src/lib/tenants/import/shopify";
import { download, DownloadError, isPublicAddress, isSafeUrl } from "../../src/lib/tenants/import/remote";
import { ImportInput, SupplierInput } from "../../src/lib/tenants/schema";
import { profitOf } from "../../src/lib/tenants/profit";

test("prices from any store: cents are exact, unclear ones are refused", () => {
  for (const [raw, want] of [["19.99", 1999], ["19,99", 1999], ["€ 24,9", 2490], ["$1,299.00", 129900], ["1.299,50 €", 129950], ["1,299", 129900], ["1.000.000", 100000000], ["12", 1200], ["12.3400", 1234], ["0.1", 10], ["USD 5", 500]] as const) {
    assert.equal(parsePrice(raw), want, raw);
  }
  for (const raw of ["", "free", "1.299", "-5", "12.345", "1,2,3", "9999999999", "1e5", "10 - 20"]) assert.equal(parsePrice(raw), null, raw);
});

test("descriptions: HTML becomes plain text, sizes stay when the text is long", () => {
  assert.equal(htmlToText("<style>p{color:red}</style><p>Soft &amp; warm</p><ul><li>One</li><li>Two&nbsp;x</li></ul><script>alert(1)</script>"), "Soft & warm\n• One\n• Two x");
  assert.equal(htmlToText("Line one\nSize < 5 cm"), "Line one\nSize < 5 cm");
  assert.equal(htmlToText("&#8364;5 &#x1F436; &unknown; <img src=x onerror=alert(1)>"), "€5 🐶 &unknown;");
  const long = describe(`<p>${"word ".repeat(600)}</p>`, ["Size: S, M"])!;
  assert.ok(long.length <= 1000 && long.endsWith("…\n\nSize: S, M"));
  assert.equal(describe("", []), null);
  assert.equal(clip("Handmade rope toy", 12), "Handmade…");
  const t = Date.now();
  htmlToText("<".repeat(200_000));
  htmlToText("<li ".repeat(50_000));
  assert.ok(Date.now() - t < 1000, "strange input stays fast");
});

test("CSV: quotes, line breaks, separators, and our own example file", () => {
  assert.deepEqual(parseCsv('\uFEFFa;b\r\n"x;1";"say ""hi""\nthere"\r\n\r\n'), [["a", "b"], ["x;1", 'say "hi"\nthere']]);
  const { items, shopify } = readProductCsv(CSV_EXAMPLE);
  assert.equal(shopify, false);
  assert.equal(items.length, 2);
  assert.deepEqual(items[0], {
    key: "row:rope-tug-toy", title: "Rope tug toy", description: "Cotton rope, 40 cm", price: 1290, link: "https://buy.stripe.com/your-link",
    image: "https://example.com/photos/rope.jpg", supplierUrl: "https://www.aliexpress.com/item/your-item.html", cost: 380,
  });
  assert.throws(() => readProductCsv(""), CsvError);
  assert.throws(() => readProductCsv("foo,bar\n1,2"), CsvError);
  assert.throws(() => readProductCsv("title,price\n"), CsvError);
  const odd = readProductCsv('name,regular price,sale price,images\nHat,20,15,"https://x.com/a,b.jpg, https://x.com/c.jpg"\nHat,,,\n,9,,').items;
  assert.equal(odd[0]!.price, 1500);
  assert.equal(odd[0]!.image, "https://x.com/a,b.jpg");
  assert.equal(odd[1]!.key, "row:hat~2");
  assert.equal(odd[1]!.problem, "No readable price");
  assert.equal(odd[2]!.problem, "No name");
});

test("Shopify export: the lines of one product are put together", () => {
  const csv = [
    "Handle,Title,Body (HTML),Published,Option1 Name,Option1 Value,Variant Price,Image Src,Cost per item,Status",
    "dog-bed,Dog bed,<p>Very soft</p>,true,Size,M,39.00,https://cdn.shopify.com/a.jpg,12.50,active",
    "dog-bed,,,,,L,29.00,https://cdn.shopify.com/b.jpg,,",
    "secret,Secret toy,,false,Title,Default Title,5.00,,,draft",
  ].join("\n");
  const { items, shopify } = readProductCsv(csv, "mybrand.myshopify.com");
  assert.equal(shopify, true);
  assert.equal(items.length, 2);
  assert.deepEqual(items[0], {
    key: "handle:dog-bed", title: "Dog bed", description: "Very soft\n\nSize: M, L\nThe price depends on the option you choose.", price: 2900,
    link: "https://mybrand.myshopify.com/products/dog-bed", image: "https://cdn.shopify.com/a.jpg", supplierUrl: null, cost: 1250,
    options: [{ label: "M", price: 3900, cost: 1250, available: true }, { label: "L", price: 2900, cost: null, available: true }],
  });
  assert.equal(items[1]!.note, "Not published in your store");
  assert.equal(items[1]!.description, null);
  assert.equal(readProductCsv(csv).items[0]!.link, null, "no link without the store's address");
});

test("store addresses as people paste them", () => {
  for (const ok of ["my-brand", " My-Brand.myshopify.com ", "https://my-brand.myshopify.com/collections/all?x=1", "https://admin.shopify.com/store/my-brand/products?a=1", "admin.shopify.com/store/my-brand"]) assert.equal(storeHost(ok), "my-brand.myshopify.com", ok);
  for (const bad of ["", "my brand", "mybrand.com", "127.0.0.1", "https://[::1]/", "admin.shopify.com", "x.com/a.myshopify.com", "a.b.myshopify.com", "x@y.myshopify.com", "x.myshopify.com.evil.com", "x.myshopify.com:8080", "-x"]) assert.equal(storeHost(bad), null, bad);
});

const node = (o: object = {}) => ({
  handle: "tug", title: "Rope tug", descriptionHtml: "<p>Strong</p>", availableForSale: true, onlineStoreUrl: "https://www.mybrand.com/products/tug", featuredImage: { url: "https://cdn.shopify.com/t.jpg?v=1" },
  options: [{ name: "Size", optionValues: [{ name: "S" }, { name: "L" }] }], priceRange: { minVariantPrice: { amount: "12.0", currencyCode: "EUR" }, maxVariantPrice: { amount: "14.0" } }, ...o,
});
const answer = (nodes: object[], next: string | null = null) => Response.json({ data: { products: { pageInfo: { hasNextPage: !!next, endCursor: next }, nodes } } });
type Vars = { after: string | null; country: string | null };
const shop = (reply: (v: Vars, url: string) => Response) => (async (url: string, init: RequestInit) => reply((JSON.parse(String(init.body)) as { variables: Vars }).variables, url)) as unknown as typeof fetch;

test("Shopify store: all pages, sizes, Buy links and what isn't for sale", async () => {
  const asked: string[] = [];
  const r = await readShopifyStore("mybrand", shop((v, url) => {
    asked.push(url);
    return v.after === null ? answer([node()], "p2") : answer([
      node({ handle: "gone", availableForSale: false, options: [{ name: "Title", optionValues: [{ name: "Default Title" }] }], featuredImage: null, priceRange: { minVariantPrice: { amount: "5.0", currencyCode: "EUR" }, maxVariantPrice: { amount: "5.0" } } }),
      node({ handle: "new", onlineStoreUrl: null }),
    ]);
  }));
  assert.deepEqual(asked, Array(2).fill("https://mybrand.myshopify.com/api/2026-10/graphql.json"));
  assert.equal(r.currency, "EUR");
  assert.equal(r.cut, false);
  assert.deepEqual(r.items[0], {
    key: "handle:tug", title: "Rope tug", description: "Strong\n\nSize: S, L\nThe price depends on the option you choose.", price: 1200,
    link: "https://www.mybrand.com/products/tug", image: "https://cdn.shopify.com/t.jpg?v=1", supplierUrl: null, cost: null,
  });
  assert.equal(r.items[1]!.note, "Sold out in your store");
  assert.equal(r.items[1]!.description, "Strong");
  assert.equal(r.items[2]!.link, "https://mybrand.myshopify.com/products/new");
  assert.equal(r.items[2]!.note, "Has no page in your online store yet");
  const many = await readShopifyStore("mybrand", shop(() => answer([node()], "more")));
  assert.equal(many.items.length, 5);
  assert.equal(many.cut, true);
});

test("Shopify store in another currency: euros or dollars when it sells in them, else an explanation", async () => {
  const pounds = node({ priceRange: { minVariantPrice: { amount: "10.0", currencyCode: "GBP" }, maxVariantPrice: { amount: "10.0" } } });
  const dollars = node({ priceRange: { minVariantPrice: { amount: "13.5", currencyCode: "USD" }, maxVariantPrice: { amount: "13.5" } } });
  const r = await readShopifyStore("x", shop((v) => answer([v.country === "US" ? dollars : pounds])));
  assert.equal(r.currency, "USD");
  assert.equal(r.items[0]!.price, 1350);
  await assert.rejects(readShopifyStore("x", shop(() => answer([pounds]))), /another currency/);
});

test("Shopify sizes: read four products at a time, products without a choice left out", async () => {
  const sizes: number[] = [];
  const fake = (async (_url: string, init: RequestInit) => {
    const { variables } = JSON.parse(String(init.body)) as { variables: Record<string, string | null> };
    const handles = Object.entries(variables).filter(([k]) => k.startsWith("h"));
    sizes.push(handles.length);
    return Response.json({ data: Object.fromEntries(handles.map(([k, h]) => [k.replace("h", "p"), h === "gone" ? null : { variants: { nodes: h === "plain" ? [{ title: "Default Title", availableForSale: true, price: { amount: "5.0" } }] : [{ title: "S / Red", availableForSale: true, price: { amount: "19.9" } }, { title: "L / Red", availableForSale: false, price: { amount: "24.0" } }] } }])) });
  }) as unknown as typeof fetch;
  const r = await readShopifyOptions("x.myshopify.com", null, ["a", "plain", "gone", "b", "c"], fake);
  assert.deepEqual(sizes, [4, 1]);
  assert.deepEqual([...r.keys()], ["a", "b", "c"]);
  assert.deepEqual(r.get("a"), [{ label: "S / Red", price: 1990, cost: null, available: true }, { label: "L / Red", price: 2400, cost: null, available: false }]);
  await assert.rejects(readShopifyOptions("x.myshopify.com", null, ["a"], (async () => new Response("no", { status: 403 })) as unknown as typeof fetch), /couldn't be read/);
});

test("Shopify store: every dead end has its own explanation", async () => {
  const at = (f: () => Response) => readShopifyStore("x", shop(f));
  await assert.rejects(at(() => new Response("", { status: 404 })), /no Shopify store at x\.myshopify\.com/);
  await assert.rejects(at(() => new Response("", { status: 430 })), /busy/);
  await assert.rejects(at(() => Response.json({ errors: [{ extensions: { code: "THROTTLED" } }] })), /busy/);
  await assert.rejects(at(() => new Response("", { status: 403 })), /doesn't let us read/);
  await assert.rejects(at(() => new Response("<html>")), /doesn't let us read/);
  await assert.rejects(at(() => Response.json({ errors: "Not Found" })), /doesn't let us read/);
  await assert.rejects(at(() => answer([])), /no published products/);
  await assert.rejects(at(() => { throw new TypeError("Failed to fetch"); }), /couldn't reach/);
  await assert.rejects(readShopifyStore("mybrand.com", shop(() => answer([]))), /ends in \.myshopify\.com/);
});

test("the downloader never reaches private networks", async () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "::", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "64:ff9b::7f00:1", "2002:7f00:1::", "2001::1", "nope"]) assert.equal(isPublicAddress(ip), false, ip);
  for (const ip of ["23.227.38.65", "8.8.8.8", "2606:4700::1111", "2001:4860:4860::8888"]) assert.equal(isPublicAddress(ip), true, ip);
  for (const u of ["http://x.com", "https://x.com:8443", "https://127.0.0.1/", "https://2130706433/", "https://0x7f.1/", "https://[::1]/", "https://localhost/", "https://u:p@x.com/", "file:///etc/passwd"]) assert.equal(isSafeUrl(u), false, u);
  assert.equal(isSafeUrl("https://cdn.shopify.com/a.jpg"), true);
  await assert.rejects(download("https://127.0.0.1/products.json", { maxBytes: 10, timeoutMs: 500 }), DownloadError);
  // A normal name whose address is this computer: refused when connecting.
  await assert.rejects(download("https://localhost./a.jpg", { maxBytes: 10, timeoutMs: 3000 }), /couldn't reach/);
});

test("import request and supplier details are checked on the server", () => {
  const item = { key: "handle:a", title: "Toy", description: null, price: 990, link: "https://mybrand.com/products/a", image: null, supplierUrl: null, cost: null };
  const ok = { currency: "EUR", publish: true, rights: true, items: [item] };
  const S = ImportInput(["wego.test"], 48);
  assert.equal(S.safeParse(ok).success, true);
  assert.equal(S.parse({ ...ok, items: [{ ...item, link: null }] }).items[0]!.link, null);
  const bad = (o: object, i: object = {}) => S.safeParse({ ...ok, items: [{ ...item, ...i }], ...o }).success;
  assert.equal(bad({ rights: false }), false);
  assert.equal(bad({ currency: "GBP" }), false);
  assert.equal(bad({ items: [] }), false);
  assert.equal(bad({ items: Array(49).fill(item) }), false);
  for (const i of [{ price: 0 }, { price: 9.5 }, { price: null }, { link: "javascript:alert(1)" }, { link: "https://wego.test/x" }, { image: "http://x.com/a.jpg" }, { supplierUrl: "javascript:alert(1)" }, { cost: -1 }, { title: "x" }]) assert.equal(bad({}, i), false, JSON.stringify(i));

  assert.deepEqual(SupplierInput.parse({ supplierUrl: "aliexpress.com/item/1.html", supplierCost: "3,80", supplierNote: " " }), { supplierUrl: "https://aliexpress.com/item/1.html", supplierCost: 380, supplierNote: null });
  assert.deepEqual(SupplierInput.parse({ supplierUrl: "", supplierCost: "" }), { supplierUrl: null, supplierCost: null, supplierNote: null });
  assert.equal(SupplierInput.safeParse({ supplierUrl: "javascript:alert(1)" }).success, false);
  assert.equal(SupplierInput.safeParse({ supplierCost: "abc" }).success, false);
});

test("profit: price minus cost, whole percent, losses are negative", () => {
  assert.deepEqual(profitOf(2990, 1000), { amount: 1990, percent: 67 });
  assert.deepEqual(profitOf(1000, 1500), { amount: -500, percent: -50 });
  assert.deepEqual(profitOf(0, 100), { amount: -100, percent: null });
  assert.equal(profitOf(1000, null), null);
  assert.deepEqual(profitOf(1000, 0), { amount: 1000, percent: 100 });
  assert.equal(photoUrl("//cdn.shopify.com/a.jpg"), "https://cdn.shopify.com/a.jpg");
  assert.equal(photoUrl("data:image/png;base64,xx"), null);
});
