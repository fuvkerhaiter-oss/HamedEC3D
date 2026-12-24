import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const EVENT = /^(checkout\.session|payment_intent|charge|refund|invoice|customer\.subscription)\.[a-z_.]+$/;

test("the setup guide lists exactly the Stripe events the webhook handles", () => {
  // An event missing from the guide is never switched on in Stripe, and that payment, dispute or rental is silently not recorded.
  const code = readFileSync("src/lib/payments/stripe.ts", "utf8");
  const handled = [...code.matchAll(/case "([a-z_.]+)":/g)].map((m) => m[1]!).filter((e) => EVENT.test(e));
  const step = readFileSync("INTEGRATION_GUIDE.md", "utf8").split("3. Production webhook endpoint")[1]!.split(/\r?\n4\. /)[0]!;
  const listed = [...step.matchAll(/`([a-z_.]+)`/g)].map((m) => m[1]!).filter((e) => EVENT.test(e));
  assert.ok(handled.length > 10);
  assert.deepEqual([...new Set(listed)].sort(), [...new Set(handled)].sort());
});
