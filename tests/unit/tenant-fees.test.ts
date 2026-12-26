import { test } from "node:test";
import assert from "node:assert/strict";
import { toCsv } from "../../src/lib/csv";
import { changeFees, commissionBack, feesOf, NOTICE_DAYS, parseFeeSettings, percentText, ratesAt, renterShare, type FeeSettings, type Rates } from "../../src/lib/tenants/checkout/fees";

const R: Rates = { percentBps: 1000, processingBps: 150, processingFixed: { EUR: 25, USD: 30 } };
const S: FeeSettings = { ...R, holdDays: 14, minWithdrawal: { EUR: 1000, USD: 1000 }, instant: false, onlyCheckout: false, next: null };

test("commission and card costs in exact cents, rounded half up", () => {
  assert.deepEqual(feesOf(10_000, "EUR", R), { commission: 1000, processing: 175 });
  assert.deepEqual(feesOf(10_000, "USD", R), { commission: 1000, processing: 180 });
  assert.deepEqual(feesOf(1995, "EUR", R), { commission: 200, processing: 55 }); // 199.5 → 200, 29.925 → 30 + 25
  assert.deepEqual(feesOf(1994, "EUR", R), { commission: 199, processing: 55 });
  assert.deepEqual(feesOf(5000, "EUR", { percentBps: 0, processingBps: 0, processingFixed: { EUR: 0, USD: 0 } }), { commission: 0, processing: 0 });
  assert.deepEqual(feesOf(30, "EUR", R), { commission: 3, processing: 25 });
  assert.deepEqual(feesOf(10, "EUR", R), { commission: 1, processing: 8 }, "a tiny order still leaves the renter a cent");
  assert.deepEqual(feesOf(1, "EUR", R), { commission: 0, processing: 0 });
});

test("refunds: the commission comes back in step, in any number of parts, and never a cent too much", () => {
  assert.equal(commissionBack(1000, 10_000, 10_000), 1000);
  assert.equal(commissionBack(1000, 10_000, 0), 0);
  assert.equal(commissionBack(333, 1000, 500), 167); // 166.5
  assert.equal(commissionBack(2_000_000_00, 2_000_000_000, 1_999_999_999), 200_000_000, "big numbers stay exact");
  let seed = 7;
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let k = 0; k < 20_000; k++) {
    const total = 1 + rnd(500_000);
    const r: Rates = { percentBps: rnd(5001), processingBps: rnd(500), processingFixed: { EUR: rnd(60), USD: 30 } };
    const f = feesOf(total, "EUR", r);
    assert.ok(f.commission >= 0 && f.processing >= 0 && f.commission + f.processing < total, `${total}`);
    let [refunded, returned] = [0, 0];
    while (refunded < total) {
      refunded = Math.min(total, refunded + 1 + rnd(total));
      const back = commissionBack(f.commission, total, refunded);
      assert.ok(back >= returned && back <= f.commission);
      returned = back;
      // Shopper, renter and platform always share exactly what was paid.
      const renter = renterShare({ total, refunded_total: refunded, ...f, commission_returned: returned });
      assert.equal(renter + refunded + (f.commission - returned) + f.processing, total);
    }
    assert.equal(returned, f.commission, "a full refund returns the whole commission");
  }
});

test("a higher commission is announced 15 days before; a lower one counts at once", () => {
  const now = new Date("2027-01-01T10:00:00Z");
  const later = (d: number) => new Date(now.getTime() + d * 86_400_000);
  const wanted = { ...S, percentBps: 1200, holdDays: 7 };
  const up = changeFees(S, wanted, true, now);
  assert.deepEqual([up.percentBps, up.next!.percentBps, up.next!.from, up.holdDays], [1000, 1200, later(NOTICE_DAYS).toISOString(), 7]);
  assert.equal(ratesAt(up, later(14)).percentBps, 1000);
  assert.equal(ratesAt(up, later(15)).percentBps, 1200);
  assert.equal(changeFees(up, wanted, true, later(3)).next!.from, up.next!.from, "saving again doesn't restart the 15 days");
  assert.equal(changeFees(up, { ...S, percentBps: 1300 }, true, later(3)).next!.from, later(18).toISOString());
  assert.equal(changeFees(up, S, true, later(3)).next, null, "taken back before it started");
  assert.deepEqual([changeFees(up, { ...S, percentBps: 1500 }, true, later(20)).percentBps, changeFees(S, { ...S, percentBps: 500 }, true, now).percentBps], [1200, 500]);
  assert.equal(changeFees(S, { ...S, processingFixed: { EUR: 26, USD: 30 } }, true, now).processingFixed.EUR, 25, "any part that gets higher needs notice");
  assert.equal(changeFees(null, wanted, true, now).percentBps, 1200);
  assert.equal(changeFees(S, wanted, false, now).percentBps, 1200, "nobody sells yet: no notice needed");
});

test("damaged or missing settings mean: no sales", () => {
  assert.deepEqual(parseFeeSettings(JSON.parse(JSON.stringify(S))), S);
  for (const bad of [null, {}, "x", { ...S, percentBps: 5001 }, { ...S, percentBps: 10.5 }, { ...S, percentBps: "1000" }, { ...S, processingFixed: { EUR: 25 } }, { ...S, holdDays: 61 }, { ...S, instant: undefined }, { ...S, next: { ...R, from: "soon" } }]) assert.equal(parseFeeSettings(bad), null, JSON.stringify(bad));
  assert.deepEqual([percentText(1000), percentText(1250), percentText(5), percentText(0)], ["10%", "12.5%", "0.05%", "0%"]);
});

test("CSV: negative amounts stay numbers, formulas stay harmless", () => {
  assert.equal(toCsv(["a", "b", "c", "d"], [["-50.00", "-1+1", "=1", "+33 6"]]).split("\r\n")[1], "-50.00,'-1+1,'=1,'+33 6");
});
