import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { BRAND_NAMES, brandOf, splitBrands } from "../../src/lib/brands";
import { PAYMENT_LINK_PROVIDERS } from "../../src/lib/tenants/payment-links";

test("a company is recognised by its address, look-alikes are not", () => {
  assert.equal(brandOf("https://buy.stripe.com/x"), "stripe");
  assert.equal(brandOf("mybrand.myshopify.com"), "shopify");
  assert.equal(brandOf("https://fr.aliexpress.com/item/1.html"), "aliexpress");
  for (const no of ["https://stripe.com.evil.com", "https://notstripe.com", "mybrand.com", "", null, "http://["]) assert.equal(brandOf(no), null, String(no));
  for (const p of PAYMENT_LINK_PROVIDERS) assert.ok(p.hosts.every((h) => brandOf(h) === p.id), p.id);
});

test("texts: a logo at the first mention only, whole names only", () => {
  assert.deepEqual(splitBrands("Pay with Stripe or PayPal. Stripe is safe."), ["Pay with ", { brand: "stripe", name: "Stripe" }, " or ", { brand: "paypal", name: "PayPal" }, ". Stripe is safe."]);
  assert.deepEqual(splitBrands("Striped socks, UPSIDE down, a square photo"), ["Striped socks, UPSIDE down, a square photo"]);
  assert.deepEqual(splitBrands("Ko-fi"), [{ brand: "kofi", name: "Ko-fi" }]);
  assert.deepEqual(splitBrands(""), []);
});

test("every company has a small, harmless logo file", () => {
  for (const id of Object.keys(BRAND_NAMES)) {
    const f = `src/assets/brands/${id}.svg`;
    assert.ok(existsSync(f), f);
    const svg = readFileSync(f, "utf8");
    assert.ok(svg.length < 5000 && svg.startsWith("<svg "), f);
    assert.doesNotMatch(svg, /<script|on\w+=|<foreignObject|href="(?!#)/i, f);
  }
});
