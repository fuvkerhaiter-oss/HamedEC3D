/** src/proxy.ts runs only where it has something to do: each run is a server call on the hosting's monthly count. */
import assert from "node:assert/strict";
import test from "node:test";
import * as server from "next/experimental/testing/server";
import { config } from "../../src/proxy";

const match = (server as unknown as Record<string, (o: object) => boolean>).unstable_doesProxyMatch ?? (server as unknown as Record<string, (o: object) => boolean>).unstable_doesMiddlewareMatch!;
// (The helper builds the cookie header from `cookies` and drops one given in `headers`.)
const runs = (url: string, { cookies, ...headers }: { cookies?: Record<string, string>; [header: string]: string | Record<string, string> | undefined } = {}) => match({ config, nextConfig: {}, url, headers, cookies });

test("an anonymous visitor reading pages costs no server call", () => {
  for (const url of ["/", "/shop", "/sell", "/store", "/catalog", "/catalog/dog-bed", "/category/dogs", "/club", "/rent-a-shop", "/pages/terms", "/media/w640/products/a/b.webp", "/_next/static/a.js", "/_next/image?url=x", "/video/mall-walk-wide.mp4", "/fonts/a.woff", "/sitemap.xml", "/api/health", "/api/visit", "/api/webhooks/stripe", "/api/cron/maintenance"])
    assert.equal(runs(url), false, url);
  assert.equal(runs("/", { cookies: { theme: "dark", market: "EU", "not-sb-x": "1" } }), false);
});

test("signed-in areas and the API are always covered", () => {
  for (const url of ["/account", "/account/orders", "/admin", "/admin/orders/1", "/seller", "/seller/products", "/auth/callback", "/checkout", "/order", "/withdraw", "/notify", "/rent-a-shop/lease", "/api/cart/price", "/api/checkout", "/api/club", "/api/rentals/manage", "/api/seller/image", "/api/admin/images/bulk"])
    assert.equal(runs(url), true, url);
});

test("everywhere: a sign-in to refresh, something sent, or a sign-in coming back", () => {
  assert.equal(runs("/", { cookies: { market: "EU", "sb-abc-auth-token.0": "x" } }), true);
  assert.equal(runs("/catalog/dog-bed", { cookies: { "sb-abc-auth-token": "x" } }), true);
  assert.equal(runs("/", { "content-type": "application/x-www-form-urlencoded" }), true);
  assert.equal(runs("/club", { "next-action": "abc" }), true);
  assert.equal(runs("/?code=1f0e"), true);
  assert.equal(runs("/?error=x&error_description=y"), true);
});
