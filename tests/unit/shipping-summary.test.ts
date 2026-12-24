import assert from "node:assert/strict";
import { test } from "node:test";
import { deliveryRange, formatDeliveryRange } from "../../src/lib/shipping/summary";
import type { ShippingMethodConfig, ShippingZoneConfig } from "../../src/lib/shipping/quote";

const m = (o: Partial<ShippingMethodConfig>): ShippingMethodConfig => ({ id: "m", name: "Std", carrier: null, rateType: "fixed", currency: "EUR", fixedAmount: 490, freeOverAmount: null, minDays: 3, maxDays: 5, isActive: true, rates: [], ...o });
const z = (methods: ShippingMethodConfig[], isActive = true): ShippingZoneConfig => ({ id: "z", name: "EU", countries: ["IT"], isActive, methods });

test("delivery range: only active, priced methods in the market currency with days entered", () => {
  assert.deepEqual(deliveryRange([z([m({}), m({ minDays: 2, maxDays: 9 })])], "EUR"), { minDays: 2, maxDays: 9 });
  assert.equal(deliveryRange([z([m({})])], "USD"), null, "other currency");
  assert.equal(deliveryRange([z([m({ minDays: null, maxDays: null })])], "EUR"), null, "no days entered → no claim");
  assert.equal(deliveryRange([z([m({ isActive: false })])], "EUR"), null);
  assert.equal(deliveryRange([z([m({ fixedAmount: null })])], "EUR"), null, "unpriced");
  assert.equal(deliveryRange([z([m({})], false)], "EUR"), null, "inactive zone");
  assert.equal(deliveryRange([], "EUR"), null);
  assert.equal(formatDeliveryRange({ minDays: 3, maxDays: 5 }), "3–5 days");
  assert.equal(formatDeliveryRange({ minDays: 1, maxDays: 1 }), "1 day");
});
