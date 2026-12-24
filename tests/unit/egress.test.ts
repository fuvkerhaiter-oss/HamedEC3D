/** Product media never comes straight from Supabase to a visitor: own address, few sizes, kept long. */
import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { canOptimize, resizedImageUrl } from "../../src/lib/catalog/image";
import { deliverMedia } from "../../src/lib/media/deliver";
import { mediaPath, parseMediaPath } from "../../src/lib/media/url";

test("only public product files have an address on our site", () => {
  assert.equal(mediaPath("products", "a/b.webp"), "/media/products/a/b.webp");
  assert.equal(mediaPath("product-models", "a/b.glb"), "/media/product-models/a/b.glb");
  for (const [bucket, key] of [["private-docs", "invoice.pdf"], ["products", "a/b.svg"], ["products", "../secret.webp"], ["products", "a//b.webp"], ["product-models", "a.webp"], ["constructor", "a.webp"], ["products", "a.constructor"], ["products", "a/ü.webp"]] as const)
    assert.equal(mediaPath(bucket, key), null, `${bucket}/${key}`);
});

test("addresses are read back, with the few sizes we make", () => {
  assert.deepEqual(parseMediaPath(["w640", "products", "a", "b.webp"]), { bucket: "products", key: "a/b.webp", width: 640, type: "image/webp" });
  assert.deepEqual(parseMediaPath(["products", "a", "b.JPG"]), { bucket: "products", key: "a/b.JPG", width: null, type: "image/jpeg" });
  for (const p of [["w641", "products", "a.webp"], ["w640", "product-models", "a.glb"], ["w640"], [], ["products"], ["products", "..", "a.webp"], ["products", "a", "%2e%2e", "b.webp"]]) assert.equal(parseMediaPath(p), null, p.join("/"));
});

test("a smaller copy is asked for at the next size up", () => {
  assert.equal(resizedImageUrl("/media/products/a/b.webp", 64), "/media/w96/products/a/b.webp");
  assert.equal(resizedImageUrl("/media/products/a/b.webp", 640), "/media/w640/products/a/b.webp");
  assert.equal(resizedImageUrl("/media/products/a/b.webp", 3000), "/media/w1600/products/a/b.webp");
  for (const url of ["/api/media/a/b.webp", "https://example.com/a.webp", "/media/product-models/a.glb"]) {
    assert.ok(!canOptimize(url));
    assert.equal(resizedImageUrl(url, 256), url);
  }
});

test("delivery: smaller, never larger, and kept long", async () => {
  const stored = await sharp({ create: { width: 1200, height: 900, channels: 3, background: "#c84" } }).webp({ quality: 100 }).toBuffer();
  const read = async () => ({ status: 200, body: new Uint8Array(stored).buffer });
  const small = await deliverMedia(["w256", "products", "a", "b.webp"], read);
  assert.equal(small.status, 200);
  assert.match(small.headers.get("cache-control")!, /max-age=31536000, immutable/);
  assert.match(small.headers.get("vercel-cdn-cache-control")!, /max-age=2592000/);
  const meta = await sharp(Buffer.from(await small.arrayBuffer())).metadata();
  assert.deepEqual([meta.width, meta.format], [256, "webp"]);
  const whole = Buffer.from(await (await deliverMedia(["products", "a", "b.webp"], read)).arrayBuffer());
  assert.ok(whole.equals(stored), "without a size the stored file is sent as it is");
});

test("delivery: errors are never kept for long, and bad addresses never reach Supabase", async () => {
  let reads = 0;
  const answer = (status: number) => async () => (reads++, { status, body: null });
  const bad = await deliverMedia(["private-docs", "a.webp"], answer(200));
  assert.deepEqual([bad.status, reads], [404, 0]);
  const gone = await deliverMedia(["products", "a.webp"], answer(400));
  assert.equal(gone.status, 404);
  assert.match(gone.headers.get("vercel-cdn-cache-control")!, /max-age=300$/);
  const down = await deliverMedia(["products", "a.webp"], answer(503));
  assert.deepEqual([down.status, down.headers.get("cache-control")], [502, "no-store"]);
  const broken = await deliverMedia(["products", "a.webp"], async () => Promise.reject(new Error("offline")));
  assert.equal(broken.status, 502);
});
