import assert from "node:assert/strict";
import { test } from "node:test";
import { sideOf } from "../../src/features/home/side";

test("pages for brands get the seller menu, everything else the shopper menu", () => {
  for (const p of ["/sell", "/sell/", "/rent-a-shop", "/rent-a-shop/lease"]) assert.equal(sideOf(p), "sell", p);
  for (const p of ["/", "/shop", "/catalog", "/catalog/sell", "/club", "/seller-news", "/contact"]) assert.equal(sideOf(p), "shop", p);
});
