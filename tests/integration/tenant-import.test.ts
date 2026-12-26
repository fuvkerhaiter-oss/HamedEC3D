/** Product import and supplier details on a real Postgres: refresh, limits, privacy, other tenants, photo copies. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import sharp from "sharp";
import { DownloadError, type Download } from "../../src/lib/tenants/import/remote";
import { copyPhoto, importProducts } from "../../src/lib/tenants/import/service";
import { listOptions, saveOptions } from "../../src/lib/tenants/checkout/setup";
import type { ImportInput } from "../../src/lib/tenants/schema";
import { createProduct, getOwnProduct, listProducts, loadStorefronts, MAX_PRODUCTS, setProductStatus, setSupplier, TenantError } from "../../src/lib/tenants/service";
import type { MediaStorage } from "../../src/lib/media/storage";
import { startTestDb, type TestDb } from "./helpers";

let t: TestDb;
let a: string;
let b: string;
before(async () => {
  t = await startTestDb("tenant-import");
  const tenant = async (name: string, shop: string) => {
    const user = randomUUID();
    const [row] = await t.sql<{ id: string }[]>`insert into public.tenant_accounts (user_id, brand_name, storefront_open) values (${user}, ${name}, true) returning id`;
    await t.sql`insert into public.shop_leases (reference, shop_id, plan, months, currency, amount, regular_amount, status, user_id, brand_name, contact_name, email, category, description, country, starts_at, ends_at, hold_expires_at, terms_accepted_at)
      values (${shop === "shop-2" ? "RS-TEST02" : "RS-TEST03"}, ${shop}, 'monthly', 1, 'EUR', 2000, 2000, 'active', ${user}, ${name}, 'Test person', ${`${name}@test.local`}, 'Pets', 'A test booking for imports.', 'FR', now() - interval '1 day', now() + interval '20 days', now(), now())`;
    return row!.id;
  };
  a = await tenant("ALPHA", "shop-2");
  b = await tenant("BETA", "shop-3");
});
after(() => t.close());

type Item = ImportInput["items"][number];
const item = (n: number | string, o: Partial<Item> = {}): Item => ({ key: `handle:p${n}`, title: `Product ${n}`, description: "Nice", price: 2000, link: `https://alpha.com/products/p${n}`, image: `https://cdn.shopify.com/p${n}.jpg`, supplierUrl: null, cost: null, ...o });
const input = (items: Item[], o: Partial<ImportInput> = {}): ImportInput => ({ currency: "EUR", publish: true, rights: true, items, ...o });

test("import adds products once; a second import refreshes them and keeps what the renter did here", async () => {
  assert.deepEqual(await importProducts(t.sql, a, input([item(1, { cost: 500 }), item(2)])), { created: 2, updated: 0, noRoom: 0 });
  const [p1, p2] = await listProducts(t.sql, a);
  assert.equal(p1!.supplier_cost, 500);
  assert.equal(p1!.status, "published");
  await setSupplier(t.sql, a, p1!.id, { supplierUrl: "https://supplier.example/1", supplierCost: 650, supplierNote: "blue one" });
  await setProductStatus(t.sql, a, p2!.id, false);

  assert.deepEqual(await importProducts(t.sql, a, input([item(1, { price: 2500, title: "Better name", link: null }), item(2, { price: 100 }), item(1, { price: 2600, title: "Better name", link: null })])), { created: 0, updated: 3, noRoom: 0 });
  const again = (await getOwnProduct(t.sql, a, p1!.id))!;
  assert.equal(again.price, 2600);
  assert.equal(again.title, "Better name");
  assert.equal(again.payment_url, "https://alpha.com/products/p1", "a missing link doesn't remove the old one");
  assert.deepEqual([again.supplier_url, again.supplier_cost, again.supplier_note], ["https://supplier.example/1", 650, "blue one"]);
  assert.equal((await getOwnProduct(t.sql, a, p2!.id))!.status, "draft", "a hidden product stays hidden");
  // A cost in euros means nothing next to a price in dollars.
  await importProducts(t.sql, a, input([item(1)], { currency: "USD" }));
  assert.equal((await getOwnProduct(t.sql, a, p1!.id))!.supplier_cost, null);
});

test("supplier details never reach the public shop, and other renters can't touch them", async () => {
  const [p] = await listProducts(t.sql, a);
  await setSupplier(t.sql, a, p!.id, { supplierUrl: "https://supplier.example/secret", supplierCost: 123, supplierNote: "secret note" });
  const shops = await loadStorefronts(t.sql);
  assert.ok(shops["shop-2"]!.products.some((x) => x.id === p!.id));
  assert.doesNotMatch(JSON.stringify(shops), /supplier|secret|import_key|photo_source/);
  await assert.rejects(setSupplier(t.sql, b, p!.id, { supplierUrl: null, supplierCost: null, supplierNote: null }), TenantError);
  // The same store product in two shops: two separate products.
  assert.deepEqual(await importProducts(t.sql, b, input([item(1)])), { created: 1, updated: 0, noRoom: 0 });
  assert.equal((await listProducts(t.sql, b)).length, 1);
});

test("shelves never hold more than the limit, products added by hand count too", async () => {
  const hand = await createProduct(t.sql, b, { title: "By hand", description: null, price: 100, currency: "EUR", paymentUrl: null, publish: true });
  const r = await importProducts(t.sql, b, input(Array.from({ length: MAX_PRODUCTS }, (_, n) => item(n + 1)), { publish: false }));
  assert.deepEqual(r, { created: MAX_PRODUCTS - 2, updated: 1, noRoom: 1 });
  const all = await listProducts(t.sql, b);
  assert.equal(all.length, MAX_PRODUCTS);
  assert.equal(new Set(all.map((p) => p.sort)).size, MAX_PRODUCTS);
  assert.equal(all.find((p) => p.id === hand.id)!.import_key, null);
});

test("sizes come along only where checkout is offered; typed-in costs survive a refresh", async () => {
  const options = [{ label: "S", price: 2500, cost: null, available: true }, { label: "L", price: 1900, cost: 700, available: true }];
  await importProducts(t.sql, a, input([item(20, { options })]));
  const id = (await listProducts(t.sql, a)).find((p) => p.import_key === "handle:p20")!.id;
  assert.equal((await listOptions(t.sql, [id])).length, 0);
  await importProducts(t.sql, a, input([item(20, { options })]), true);
  assert.deepEqual((await listOptions(t.sql, [id])).map((o) => [o.label, o.price, o.supplier_cost]), [["S", 2500, null], ["L", 1900, 700]]);
  assert.equal((await getOwnProduct(t.sql, a, id))!.price, 1900);
  await saveOptions(t.sql, a, id, [{ label: "S", price: 2500, cost: 800, available: true }]);
  await importProducts(t.sql, a, input([item(20, { options: [{ label: "S", price: 2600, cost: null, available: false }] })]), true);
  assert.deepEqual((await listOptions(t.sql, [id])).map((o) => [o.price, o.supplier_cost, o.available]), [[2600, 800, false]]);
});

test("photos: copied once, broken ones forgotten, connection problems kept for later", async () => {
  const files = new Map<string, Buffer>();
  const storage: MediaStorage = { driver: "local", bucket: "local", put: async (k, d) => void files.set(k, d), remove: async (ks) => ks.forEach((k) => files.delete(k)), list: async () => [] };
  const jpg = await sharp({ create: { width: 300, height: 200, channels: 3, background: "#e85d3f" } }).jpeg().toBuffer();
  const asked: string[] = [];
  const answer = (status: number, body: Buffer): Download => async (url) => {
    asked.push(url);
    return { status, url, type: "image/jpeg", body };
  };
  await importProducts(t.sql, a, input([item(10), item(11), item(12), item(13)]));
  const id = async (n: number) => (await listProducts(t.sql, a)).find((p) => p.import_key === `handle:p${n}`)!.id;
  const [p10, p11, p12, p13] = await Promise.all([10, 11, 12, 13].map(id)) as [string, string, string, string];

  assert.equal((await copyPhoto(t.sql, storage, a, p10, answer(200, jpg))).ok, true);
  assert.equal(asked[0], "https://cdn.shopify.com/p10.jpg?width=1600");
  const done = (await getOwnProduct(t.sql, a, p10))!;
  assert.ok(done.image_path && files.has(done.image_path));
  assert.equal(done.photo_source_url, null);
  await copyPhoto(t.sql, storage, a, p10, answer(200, jpg));
  assert.equal(asked.length, 1, "not downloaded again");
  await importProducts(t.sql, a, input([item(10)]));
  assert.equal((await getOwnProduct(t.sql, a, p10))!.photo_source_url, null, "a refresh keeps the photo");

  assert.deepEqual(await copyPhoto(t.sql, storage, a, p11, answer(503, Buffer.alloc(0))), { ok: false, error: "The photo isn't available in your store.", retry: true });
  const lost: Download = async () => { throw new DownloadError("no connection"); };
  assert.equal((await copyPhoto(t.sql, storage, a, p11, lost)).ok, false);
  assert.ok((await getOwnProduct(t.sql, a, p11))!.photo_source_url, "still waiting");
  const notAPicture = await copyPhoto(t.sql, storage, a, p12, answer(200, Buffer.from("<html>")));
  assert.ok(!notAPicture.ok && !notAPicture.retry);
  assert.equal((await getOwnProduct(t.sql, a, p12))!.photo_source_url, null);
  const gone = await copyPhoto(t.sql, storage, a, p13, answer(404, Buffer.alloc(0)));
  assert.ok(!gone.ok && !gone.retry);
  await assert.rejects(copyPhoto(t.sql, storage, b, p10, answer(200, jpg)), TenantError);
  assert.equal(files.size, 1);
});
