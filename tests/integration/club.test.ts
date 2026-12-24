/** Rewards club on a real database: points only from paid orders, vouchers, members-only codes, giveaways. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { loadCouponForCode, saveCoupon, type CouponInput } from "../../src/lib/admin/services/coupons";
import { createOrder, finalizeRefund, transitionOrderInDb } from "../../src/lib/admin/services/orders";
import { drawGiveaway, enterGiveaway, forfeitWinner, listPublicEvents, listWinners, purgeOldEntries, saveEvent, type EventInput } from "../../src/lib/club/events";
import { deleteCustomerData } from "../../src/lib/account/delete";
import { adjustPoints, clubNumbers, clubStatus, completeQuest, dailySpin, findMember, joinClub, leaveClub, listDeals, redeemReward } from "../../src/lib/club/service";
import { hideFromStage, listChampions, saveLook, setStageName, stageMembers } from "../../src/lib/club/looks";
import { DEFAULT_LOOK } from "../../src/lib/club/wardrobe";
import type { Actor } from "../../src/lib/admin/audit";
import { IT_ADDRESS, makeAdmin, setupCommerce, startTestDb, variantBySku, type TestDb } from "./helpers";

let t: TestDb;
let methods: { euMethod: string; usMethod: string };
let admin: Actor;
let variant: string;
before(async () => {
  t = await startTestDb("club");
  methods = await setupCommerce(t.sql);
  admin = await makeAdmin(t.sql);
  variant = await variantBySku(t.sql, "MOCK-PASTA-PENNE-1"); // €2.49
  await t.sql`update public.inventory set quantity = 5000 where variant_id = ${variant}`;
});
after(() => t.close());

const user = async (name: string, join = true) => {
  const id = randomUUID();
  await t.sql`insert into auth.users (id, email) values (${id}, ${`${name}@test.local`})`;
  if (join) await joinClub(t.sql, id);
  return id;
};
let n = 0;
const order = (userId: string | null, quantity: number, couponCode?: string) =>
  createOrder(t.sql, { email: "buyer@test.local", userId, lines: [{ variantId: variant, quantity }], shipTo: IT_ADDRESS, shippingMethodId: methods.euMethod, idempotencyKey: `club-${++n}`, couponCode, isTest: true });
const pay = (id: string) => transitionOrderInDb(t.sql, id, "paid", { type: "payment_webhook", id: "test" }, { evidence: { verifiedPaymentId: `pi_${id}` } });
const CTX = { currency: "EUR" as const, now: new Date(), lines: [{ productId: "p", categoryId: "c", lineTotal: 10_000 }] };

test("joining is once per person and gives the welcome points once", async () => {
  const u = await user("join", false);
  assert.equal(await clubStatus(t.sql, u), null);
  assert.deepEqual(await joinClub(t.sql, u), { joined: true, points: 20 });
  assert.deepEqual(await joinClub(t.sql, u), { joined: false, points: 0 });
  const s = await clubStatus(t.sql, u);
  assert.equal(s!.available, 20);
  assert.equal(s!.level, 1);
});

test("points come from paid orders only, once, and wait for the return period", async () => {
  const u = await user("earn");
  const o = await order(u, 20); // €49.80 of products
  assert.equal((await clubStatus(t.sql, u))!.pending, 0, "an unpaid order earns nothing");
  await pay(o.orderId);
  let s = (await clubStatus(t.sql, u))!;
  assert.deepEqual([s.pending, s.available, s.earned], [49, 20, 69]);
  await assert.rejects(redeemReward(t.sql, u, "small", "EUR"), /more points/);
  // Not a member, or a guest: the order goes through without points.
  const outsider = await user("outsider", false);
  await pay((await order(outsider, 2)).orderId);
  await pay((await order(null, 2)).orderId);
  assert.equal(await clubStatus(t.sql, outsider), null);
  // A second paid order counts for the level straight away.
  await pay((await order(u, 20)).orderId);
  s = (await clubStatus(t.sql, u))!;
  assert.equal(s.earned, 118);
  assert.equal(s.name, "Explorer");
});

test("a refund takes the points back: the same share for a part, the rest for everything", async () => {
  const u = await user("refund");
  const o = await order(u, 40); // €99.60 of products, free delivery
  await pay(o.orderId);
  assert.equal((await clubStatus(t.sql, u))!.earned, 20 + 99);
  const [p] = await t.sql<{ id: string }[]>`insert into public.payments (order_id, provider, provider_payment_id, status, amount, currency, is_test) values (${o.orderId}, 'dev-simulator', 'pi_club', 'succeeded', 9960, 'EUR', true) returning id`;
  const refund = async (amount: number) => {
    const [r] = await t.sql<{ id: string }[]>`insert into public.refunds (payment_id, order_id, provider, amount, currency, reason, status, idempotency_key) values (${p!.id}, ${o.orderId}, 'dev-simulator', ${amount}, 'EUR', 'test', 'pending', ${randomUUID()}) returning id`;
    assert.equal(await finalizeRefund(t.sql, r!.id, "succeeded", null), true);
    assert.equal(await finalizeRefund(t.sql, r!.id, "succeeded", null), false, "a repeated webhook changes nothing");
  };
  await refund(4980); // half
  let s = (await clubStatus(t.sql, u))!;
  assert.equal(s.earned, 20 + 49);
  assert.equal(s.available, 20, "points still on the way are reduced, not the balance");
  await refund(4980); // the rest
  s = (await clubStatus(t.sql, u))!;
  assert.deepEqual([s.earned, s.available, s.pending], [20, 20, 0]);
});

test("a voucher costs points, works once, only for its owner, and comes back when the order isn't paid", async () => {
  const u = await user("voucher");
  await adjustPoints(t.sql, admin, u, 200, "Test balance");
  // Two clicks at the same moment: 220 points pay for two vouchers of 100, never three.
  const tries = await Promise.allSettled([1, 2, 3].map(() => redeemReward(t.sql, u, "small", "EUR")));
  assert.equal(tries.filter((x) => x.status === "fulfilled").length, 2);
  const s = (await clubStatus(t.sql, u))!;
  assert.equal(s.available, 20);
  assert.equal(s.earned, 220, "spending points never lowers the level");
  assert.equal(s.vouchers.length, 2);
  const code = s.vouchers[0]!.code;

  const other = await user("thief");
  await assert.rejects(order(other, 20, code), /not valid/);
  await assert.rejects(order(null, 20, code), /Sign in/);
  await assert.rejects(order(u, 4, code), /minimum/);
  const both = await Promise.allSettled([order(u, 20, code), order(u, 21, code)]);
  assert.equal(both.filter((x) => x.status === "fulfilled").length, 1, "one voucher, one order, even at the same moment");
  const first = both.find((x) => x.status === "fulfilled") as PromiseFulfilledResult<{ orderId: string }>;
  const [row] = await t.sql<{ discount_total: number }[]>`select discount_total from public.orders where id = ${first.value.orderId}`;
  assert.equal(row!.discount_total, 300);
  await assert.rejects(order(u, 20, code), /another order/);
  await transitionOrderInDb(t.sql, first.value.orderId, "cancelled", { type: "system", id: "test" }, { reason: "Not paid" });
  assert.equal((await clubStatus(t.sql, u))!.vouchers.length, 2, "usable again");
  const again = await order(u, 20, code);
  await pay(again.orderId);
  const after = (await clubStatus(t.sql, u))!;
  assert.equal(after.vouchers.length, 1);
  assert.equal(after.pending, Math.floor((4980 - 300) / 100) * 11 / 10 | 0, "points count what was paid, with the level bonus");
});

const coupon = (c: Partial<CouponInput>): CouponInput => ({
  code: "X", name: "", kind: "percent", basisPoints: 1000, amount: null, currency: null, minSubtotal: null, startsAt: null, endsAt: null,
  maxRedemptions: null, perCustomerLimit: null, isActive: true, appliesTo: "all", targetIds: [], ...c,
});

test("members-only codes need a membership and a level; hidden codes are never listed", async () => {
  await saveCoupon(t.sql, admin, coupon({ code: "PACK10", audience: "members", minLevel: 2, isListed: true, headline: "10% for Explorers" }));
  await saveCoupon(t.sql, admin, coupon({ code: "SECRET5", basisPoints: 500 }));
  const u = await user("deal");
  const check = async (id: string | null) => (await loadCouponForCode(t.sql, "pack10", CTX, null, id)).result;
  assert.match(((await check(null)) as { reason: string }).reason, /Sign in/);
  assert.match(((await check(u)) as { reason: string }).reason, /level 2/);
  assert.match(((await check(await user("nomember", false))) as { reason: string }).reason, /club members/);
  await adjustPoints(t.sql, admin, u, 100, "Level up");
  assert.equal((await check(u)).ok, true);
  assert.equal((await loadCouponForCode(t.sql, "SECRET5", CTX, null, null)).result.ok, true);

  const seen = await listDeals(t.sql, 1);
  assert.deepEqual(seen.map((d) => [d.headline, d.code]), [["10% for Explorers", ""]], "shown, but the code stays hidden below the level");
  assert.equal((await listDeals(t.sql, 2))[0]!.code, "PACK10");
  await assert.rejects(saveCoupon(t.sql, admin, coupon({ code: "NOHEAD", isListed: true })), /headline/);
  await assert.rejects(saveCoupon(t.sql, admin, coupon({ code: "MINE", audience: "personal", ownerEmail: "nobody@test.local" })), /No customer account/);
  await saveCoupon(t.sql, admin, coupon({ code: "SORRY-DEAL", audience: "personal", ownerEmail: "DEAL@test.local", headline: "Sorry for the delay" }));
  assert.deepEqual((await clubStatus(t.sql, u))!.vouchers.map((v) => v.code), ["SORRY-DEAL"]);
});

test("discoveries count once each", async () => {
  const u = await user("quest");
  assert.equal(await completeQuest(t.sql, u, "fountain"), 2);
  assert.equal(await completeQuest(t.sql, u, "fountain"), 0);
  assert.equal(await completeQuest(t.sql, await user("quest2", false), "fountain"), 0);
  assert.deepEqual((await clubStatus(t.sql, u))!.quests, ["fountain"]);
});

test("the lucky wheel gives points once a day, to members only", async () => {
  const u = await user("spin");
  const both = await Promise.all([dailySpin(t.sql, u), dailySpin(t.sql, u)]);
  const won = both.filter((x) => x !== null);
  assert.equal(won.length, 1, "two spins at the same moment count once");
  assert.ok(won[0]! >= 1 && won[0]! <= 3);
  const s = (await clubStatus(t.sql, u))!;
  assert.deepEqual([s.available, s.spunToday, s.quests], [20 + won[0]!, true, []]);
  await t.sql`update public.club_points set ref = '2026-01-01' where user_id = ${u} and kind = 'spin'`;
  assert.notEqual(await dailySpin(t.sql, u), null, "again the next day");
  assert.equal(await dailySpin(t.sql, await user("spin2", false)), null);
});

test("deleting an account removes everything personal and keeps the order for the books", async () => {
  const u = await user("goodbye");
  const id = (await order(u, 50)).orderId;
  await pay(id);
  await adjustPoints(t.sql, admin, u, 500, "Test points");
  const { code } = await redeemReward(t.sql, u, "small", "EUR");
  await t.sql`insert into public.addresses (user_id, full_name, line1, city, postal_code, country) values (${u}, 'A B', 'Via 1', 'Roma', '00100', 'IT')`;
  assert.deepEqual(await findMember(t.sql, "GOODBYE@test.local"), { id: u, member: true });
  const before = await clubNumbers(t.sql);
  await deleteCustomerData(t.sql, u);
  const [left] = await t.sql`select (select count(*)::int from public.addresses where user_id = ${u}) as addresses, (select count(*)::int from public.club_points where user_id = ${u}) as points,
    (select user_id from public.orders where id = ${id}) as owner, (select is_active from public.discounts where code = ${code}) as voucher`;
  assert.deepEqual({ ...left }, { addresses: 0, points: 0, owner: null, voucher: false });
  assert.equal((await clubNumbers(t.sql)).members, before.members - 1);
  await t.sql`delete from auth.users where id = ${u}`; // what Supabase does when the sign-in goes: nothing may block it
  assert.equal(await findMember(t.sql, "goodbye@test.local"), null);
});

const HOUR = 3_600_000;
const giveaway = (e: Partial<EventInput> = {}): EventInput => ({
  kind: "giveaway", title: "Dog bed giveaway", summary: "", prize: "One dog bed", rules: "Free entry. ".repeat(12), startsAt: new Date(Date.now() - HOUR), endsAt: new Date(Date.now() + HOUR),
  winners: 2, pointsBps: null, minLevel: null, countries: ["FR"], status: "published", ...e,
});

test("giveaway: one free entry each, drawn after the end, a missing winner is replaced", async () => {
  await assert.rejects(saveEvent(t.sql, admin, giveaway({ rules: "short" })), /rules/);
  await assert.rejects(saveEvent(t.sql, admin, giveaway({ countries: [] })), /country/);
  const id = await saveEvent(t.sql, admin, giveaway());
  const people = await Promise.all(["g1", "g2", "g3", "g4"].map((x) => user(x)));
  for (const p of people) assert.deepEqual(await enterGiveaway(t.sql, p, id, "fr"), { already: false });
  assert.deepEqual(await enterGiveaway(t.sql, people[0]!, id, "FR"), { already: true });
  await assert.rejects(enterGiveaway(t.sql, await user("us"), id, "US"), /country/);
  await assert.rejects(enterGiveaway(t.sql, await user("out", false), id, "FR"), /Join the club/);
  await assert.rejects(drawGiveaway(t.sql, admin, id), /still open/);
  await assert.rejects(saveEvent(t.sql, admin, { ...giveaway(), id, prize: "A sticker" }), /already entered/);

  await t.sql`update public.club_events set starts_at = now() - interval '2 days', ends_at = now() - interval '1 minute' where id = ${id}`;
  await assert.rejects(enterGiveaway(t.sql, await user("late"), id, "FR"), /ended/);
  assert.deepEqual(await drawGiveaway(t.sql, admin, id), { entries: 4, winners: 2 });
  await assert.rejects(drawGiveaway(t.sql, admin, id), /already drawn/);
  const [w] = await listWinners(t.sql, id);
  await forfeitWinner(t.sql, admin, id, w!.user_id);
  assert.deepEqual(await drawGiveaway(t.sql, admin, id), { entries: 4, winners: 1 });
  const winners = await listWinners(t.sql, id);
  assert.equal(winners.filter((x) => !x.forfeited_at).length, 2);
  assert.equal(new Set(winners.map((x) => x.user_id)).size, 3, "the replaced person isn't drawn again");
  const [{ mails }] = (await t.sql`select count(*)::int as mails from public.email_outbox where template = 'giveaway_won'`) as unknown as [{ mails: number }];
  assert.equal(mails, 3);
  const mine = (await listPublicEvents(t.sql, w!.user_id)).find((e) => e.id === id)!;
  assert.deepEqual([mine.entered, mine.won, mine.phase, mine.drawn], [true, false, "over", true]);

  await t.sql`update public.club_events set drawn_at = now() - interval '7 months' where id = ${id}`;
  assert.equal(await purgeOldEntries(t.sql), 1, "only people who never won are deleted");
});

test("an event multiplies order points while it runs", async () => {
  const id = await saveEvent(t.sql, admin, giveaway({ kind: "event", title: "Double points weekend", prize: "", rules: "", winners: null, pointsBps: 20_000, countries: [] }));
  const u = await user("event");
  await pay((await order(u, 20)).orderId);
  assert.equal((await clubStatus(t.sql, u))!.pending, 98);
  await saveEvent(t.sql, admin, { ...giveaway({ kind: "event", title: "Double points weekend", prize: "", rules: "", winners: null, pointsBps: 20_000, countries: [], status: "cancelled" }), id });
  await pay((await order(u, 20)).orderId);
  assert.equal((await clubStatus(t.sql, u))!.pending, 98 + Math.floor(49 * 1.1));
});

test("leaving deletes points and entries and stops the vouchers; the browser can't read the tables", async () => {
  const u = await user("leave");
  await adjustPoints(t.sql, admin, u, 100, "Test");
  const { code } = await redeemReward(t.sql, u, "small", "EUR");
  await leaveClub(t.sql, u);
  assert.equal(await clubStatus(t.sql, u), null);
  const [c] = await t.sql<{ n: number }[]>`select count(*)::int as n from public.club_points where user_id = ${u}`;
  assert.equal(c!.n, 0);
  assert.equal((await loadCouponForCode(t.sql, code, CTX, null, u)).result.ok, false);
  for (const table of ["club_members", "club_points", "club_events", "club_entries"]) {
    for (const role of ["anon", "authenticated"]) {
      const [g] = await t.sql<{ ok: boolean }[]>`select has_table_privilege(${role}, ${`public.${table}`}, 'select') as ok`;
      assert.equal(g!.ok, false, `${role} must not read ${table}`);
    }
  }
});

test("clothes open with points earned, are checked on the server, and stay when points are spent", async () => {
  const u = await user("dresser");
  const royal = { ...DEFAULT_LOOK, outfit: "royal", hat: "crown", back: "mantle", dance: "royal" };
  assert.equal((await clubStatus(t.sql, u))!.look, null, "nothing chosen yet");
  await assert.rejects(saveLook(t.sql, u, royal), /Royal Court opens at 1,000 points/);
  assert.equal((await clubStatus(t.sql, u))!.look, null, "a refused look is not saved");
  await saveLook(t.sql, u, { ...DEFAULT_LOOK, outfit: "hoodie", junk: "x" });
  assert.deepEqual((await clubStatus(t.sql, u))!.look, { ...DEFAULT_LOOK, outfit: "hoodie" });
  await adjustPoints(t.sql, admin, u, 980, "test"); // 20 + 980 = 1,000
  await saveLook(t.sql, u, royal);
  await t.sql`insert into public.club_points (user_id, kind, points, available_at, note) values (${u}, 'reward', -900, now(), 'test')`;
  await saveLook(t.sql, u, royal); // spent points still count for the clothes
  assert.deepEqual((await clubStatus(t.sql, u))!.look, royal);
  await assert.rejects(saveLook(t.sql, await user("nonmember", false), DEFAULT_LOOK), /Join the club/);
});

test("the champions' stage shows only members who chose a name, best first, in clothes they really have", async () => {
  const [gold, silver, shy] = [await user("gold"), await user("silver"), await user("shy")];
  await adjustPoints(t.sql, admin, gold, 50_000, "test");
  await adjustPoints(t.sql, admin, silver, 40_000, "test");
  await adjustPoints(t.sql, admin, shy, 90_000, "test");
  assert.deepEqual(await listChampions(t.sql), [], "nobody is shown without asking to be");
  await saveLook(t.sql, gold, { ...DEFAULT_LOOK, outfit: "legend", hat: "diamond" });
  assert.equal(await setStageName(t.sql, gold, "  Goldie  "), "Goldie");
  await setStageName(t.sql, silver, "Sterling");
  await assert.rejects(setStageName(t.sql, shy, "gOLDIE"), /already has this name/);
  await assert.rejects(setStageName(t.sql, shy, "www.shop.com"), /Use letters|web address/);
  let list = await listChampions(t.sql);
  assert.deepEqual(list.map((c) => [c.name, c.points, c.levelName]), [["Goldie", 50_020, "Legend"], ["Sterling", 40_020, "Legend"]]);
  assert.equal(list[0]!.look.hat, "diamond");
  assert.deepEqual(Object.keys(list[0]!).sort(), ["level", "levelName", "look", "name", "points"], "no id, email or date leaves the server");
  assert.deepEqual((await clubStatus(t.sql, gold))!.stage, { name: "Goldie", hidden: false });

  // Points taken back: the clothes go back too, and so does the place.
  await adjustPoints(t.sql, admin, gold, -49_000, "correction");
  list = await listChampions(t.sql);
  assert.deepEqual(list.map((c) => c.name), ["Sterling", "Goldie"]);
  assert.equal(list[1]!.look.hat, "none");

  // The shop can take a name down; the member still sees that it happened.
  await hideFromStage(t.sql, admin, silver, true);
  assert.deepEqual((await listChampions(t.sql)).map((c) => c.name), ["Goldie"]);
  assert.deepEqual((await clubStatus(t.sql, silver))!.stage, { name: "Sterling", hidden: true });
  assert.equal((await stageMembers(t.sql)).find((m) => m.name === "Sterling")?.hidden, true);
  await setStageName(t.sql, silver, "Sterling Two");
  assert.deepEqual((await listChampions(t.sql)).map((c) => c.name), ["Goldie"], "a new name doesn't undo it");
  await hideFromStage(t.sql, admin, silver, false);

  // Off the stage: by choice, by leaving the club, by deleting the account.
  await setStageName(t.sql, silver, null);
  assert.equal((await clubStatus(t.sql, silver))!.stage, null);
  await leaveClub(t.sql, gold);
  assert.deepEqual(await listChampions(t.sql), []);
});
