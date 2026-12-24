/**
 * Rewards club on the database: joining, points (from verified payments, one-time discoveries in the 3D mall, or an
 * admin with a reason), vouchers, members-only deals. Every write that spends points locks the member's row.
 */
import { randomInt } from "node:crypto"; // not guessable, unlike Math.random
import { getSetting } from "../admin/services/settings";
import { logActivity, type Actor } from "../admin/audit";
import { inTx, type Db, type Tx } from "../db/client";
import { logError } from "../log";
import type { CurrencyCode } from "../money";
import { CLUB_SETTING, CLUB_TERMS_VERSION, levelOf, levelProgress, pointsForOrder, QUEST_IDS, type ClubProgram, type ClubReward, type LevelProgress, type QuestId } from "./program";
import { programFrom } from "./program-schema";
import { cleanLook, type Look } from "./wardrobe";

export class ClubError extends Error {
  override name = "ClubError";
}

export async function loadProgram(db: Db): Promise<ClubProgram> {
  return programFrom(await getSetting(db, CLUB_SETTING));
}

interface Totals {
  joined_at: Date;
  earned: number;
  available: number;
  pending: number;
  look: unknown;
  stage_name: string | null;
  stage_hidden: boolean;
}
/**
 * null = not a member. Vouchers bought with points don't lower the level. The clock is read when the query runs, not
 * when the transaction began: a request that waited for the member's row lock must see what was just spent.
 */
async function totals(db: Db, userId: string): Promise<Totals | null> {
  const [row] = await db<Totals[]>`
    select m.joined_at, m.look, m.stage_name, m.stage_hidden,
           coalesce(sum(p.points) filter (where p.kind <> 'reward'), 0)::int as earned,
           coalesce(sum(p.points) filter (where p.available_at <= c.t), 0)::int as available,
           coalesce(sum(p.points) filter (where p.available_at > c.t), 0)::int as pending
      from public.club_members m cross join (select clock_timestamp() as t) c left join public.club_points p on p.user_id = m.user_id
     where m.user_id = ${userId} group by m.user_id`;
  return row ?? null;
}

/** A member's level (1-based); null when they haven't joined. */
export async function memberLevel(db: Db, userId: string): Promise<number | null> {
  const t = await totals(db, userId);
  return t ? levelOf(await loadProgram(db), t.earned) : null;
}

export async function joinClub(db: Db, userId: string): Promise<{ joined: boolean; points: number }> {
  return inTx(db, async (tx) => {
    const program = await loadProgram(tx);
    if (!program.enabled) throw new ClubError("The club is closed at the moment.");
    const rows = await tx`insert into public.club_members (user_id, terms_version) values (${userId}, ${CLUB_TERMS_VERSION}) on conflict do nothing returning user_id`;
    if (!rows.length) return { joined: false, points: 0 };
    if (program.welcomePoints)
      await tx`insert into public.club_points (user_id, points, kind, note) values (${userId}, ${program.welcomePoints}, 'welcome', 'Welcome to the club')`;
    return { joined: true, points: program.welcomePoints };
  });
}

/** Leaving deletes the points, the history and the giveaway entries; unused vouchers stop working. */
export async function leaveClub(db: Db, userId: string): Promise<void> {
  await inTx(db, async (tx) => {
    await tx`update public.discounts set is_active = false where audience = 'personal' and user_id = ${userId}`;
    await tx`delete from public.club_members where user_id = ${userId}`;
  });
}

// ───────────────────────── Earning ─────────────────────────

/** Points must never stand in the way of a payment or refund: a failure is undone on its own and logged. */
export async function clubStep(tx: Tx, name: string, run: (tx: Db) => Promise<unknown>): Promise<void> {
  try {
    await tx.savepoint(async (sp) => {
      await run(sp as unknown as Db);
    });
  } catch (e) {
    logError(`club: ${name} failed`, e);
  }
}

/** Called in the transaction that marks an order paid (verified provider payment). Counts once per order. */
export async function awardOrderPoints(tx: Db, orderId: string): Promise<number> {
  const [o] = await tx<{ user_id: string; order_number: number; subtotal: number; discount_total: number; is_test: boolean }[]>`
    select o.user_id, o.order_number, o.subtotal, o.discount_total, o.is_test
      from public.orders o join public.club_members m on m.user_id = o.user_id where o.id = ${orderId}`;
  // Test payments on the live site must not turn into real vouchers.
  if (!o || (o.is_test && process.env.NODE_ENV === "production")) return 0;
  const program = await loadProgram(tx);
  if (!program.enabled) return 0;
  const t = await totals(tx, o.user_id);
  const [event] = await tx<{ bps: number | null }[]>`
    select max(points_bps) as bps from public.club_events where status = 'published' and kind = 'event' and starts_at <= now() and ends_at > now()`;
  const points = pointsForOrder(program, Number(o.subtotal) - Number(o.discount_total), levelProgress(program, t?.earned ?? 0).bonusBps, event?.bps ?? undefined);
  if (points <= 0) return 0;
  const rows = await tx`
    insert into public.club_points (user_id, points, kind, ref, order_id, note, available_at)
    values (${o.user_id}, ${points}, 'order', ${orderId}, ${orderId}, ${`Order #${o.order_number}`}, now() + make_interval(days => ${program.holdDays}))
    on conflict do nothing returning id`;
  return rows.length ? points : 0;
}

/**
 * Takes an order's points back: all of them (order refunded or cancelled) or a share (partial refund: `refunded` of
 * `paid`). They leave on the day they would have arrived, so a balance never dips because of points still on the way.
 */
export async function returnOrderPoints(tx: Db, orderId: string, part?: { refundId: string; refunded: number; paid: number }): Promise<number> {
  const [row] = await tx<{ user_id: string; note: string; given: number; left: number; available_at: Date }[]>`
    select user_id, max(note) filter (where kind = 'order') as note, coalesce(sum(points) filter (where kind = 'order'), 0)::int as given,
           sum(points)::int as left, max(available_at) filter (where kind = 'order') as available_at
      from public.club_points where order_id = ${orderId} and kind in ('order', 'order_return') group by user_id`;
  if (!row || row.left <= 0) return 0;
  const points = part ? Math.min(row.left, Math.ceil((row.given * part.refunded) / Math.max(1, part.paid))) : row.left;
  if (points <= 0) return 0;
  const rows = await tx`
    insert into public.club_points (user_id, points, kind, ref, order_id, note, available_at)
    values (${row.user_id}, ${-points}, 'order_return', ${part ? `${orderId}:${part.refundId}` : orderId}, ${orderId}, ${`${row.note} refunded`}, greatest(now(), ${row.available_at}::timestamptz))
    on conflict do nothing returning id`;
  return rows.length ? points : 0;
}

export async function completeQuest(db: Db, userId: string, quest: QuestId): Promise<number> {
  const program = await loadProgram(db);
  if (!program.enabled || !program.questPoints || !QUEST_IDS.includes(quest)) return 0;
  const rows = await db`
    insert into public.club_points (user_id, points, kind, ref, note)
    select user_id, ${program.questPoints}, 'quest', ${quest}, 'Discovery in the mall' from public.club_members where user_id = ${userId}
    on conflict do nothing returning id`;
  return rows.length ? program.questPoints : 0;
}

/** The lucky wheel's points: the server draws them, once per member and day (UTC). null = nothing (more) today. */
export async function dailySpin(db: Db, userId: string): Promise<number | null> {
  const program = await loadProgram(db);
  if (!program.enabled || !program.spinMax) return null;
  const points = randomInt(1, program.spinMax + 1);
  const rows = await db`
    insert into public.club_points (user_id, points, kind, ref, note)
    select user_id, ${points}, 'spin', (now() at time zone 'utc')::date::text, 'Lucky wheel' from public.club_members where user_id = ${userId}
    on conflict do nothing returning id`;
  return rows.length ? points : null;
}

export async function adjustPoints(db: Db, actor: Actor, userId: string, points: number, reason: string): Promise<void> {
  if (!Number.isInteger(points) || points === 0 || Math.abs(points) > 100_000) throw new Error("Enter a whole number of points (not 0)");
  if (reason.trim().length < 3) throw new Error("Write a short reason");
  await inTx(db, async (tx) => {
    const [m] = await tx`select user_id from public.club_members where user_id = ${userId} for update`;
    if (!m) throw new Error("This person isn't a club member");
    await tx`insert into public.club_points (user_id, points, kind, note, created_by) values (${userId}, ${points}, 'adjust', ${reason.trim().slice(0, 200)}, ${actor.id})`;
    await logActivity(tx, actor, { action: "club.adjust", entity: "club_member", entityId: userId, summary: `${points > 0 ? "+" : ""}${points} points: ${reason.trim().slice(0, 120)}` });
  });
}

// ───────────────────────── Spending ─────────────────────────

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I
const newCode = () => `CLUB-${Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("")}`;

/** Trades points for a personal voucher: one order, this member only. */
export async function redeemReward(db: Db, userId: string, rewardId: string, currency: CurrencyCode): Promise<{ code: string; reward: ClubReward; endsAt: Date }> {
  return inTx(db, async (tx) => {
    const [m] = await tx`select user_id from public.club_members where user_id = ${userId} for update`;
    if (!m) throw new ClubError("Join the club first.");
    const program = await loadProgram(tx);
    const reward = program.rewards.find((r) => r.id === rewardId);
    if (!program.enabled || !reward) throw new ClubError("This reward isn't available any more.");
    const t = await totals(tx, userId);
    if (!t || t.available < reward.points) throw new ClubError(`You need ${reward.points - Math.max(0, t?.available ?? 0)} more points for this one.`);
    const code = newCode();
    const [d] = await tx<{ id: string; ends_at: Date }[]>`
      insert into public.discounts (code, name, headline, kind, amount, currency, min_subtotal, ends_at, max_redemptions, per_customer_limit, audience, user_id)
      values (${code}, 'Club voucher', 'Club voucher', 'fixed', ${reward.amount}, ${currency}, ${reward.minOrder}, now() + make_interval(days => ${program.voucherDays}), 1, 1, 'personal', ${userId})
      returning id, ends_at`;
    await tx`insert into public.club_points (user_id, points, kind, ref, note) values (${userId}, ${-reward.points}, 'reward', ${d!.id}, ${`Voucher ${code}`})`;
    return { code, reward, endsAt: d!.ends_at };
  });
}

// ───────────────────────── What a member sees ─────────────────────────

export interface ClubCode {
  code: string;
  headline: string;
  kind: "percent" | "fixed";
  basisPoints: number | null;
  amount: number | null;
  currency: CurrencyCode | null;
  minSubtotal: number | null;
  endsAt: string | null;
  audience: "public" | "members" | "personal";
  minLevel: number | null;
}
interface CodeRow { code: string; headline: string; kind: "percent" | "fixed"; basis_points: number | null; amount: number | null; currency: CurrencyCode | null; min_subtotal: number | null; ends_at: Date | null; audience: ClubCode["audience"]; min_level: number | null }
const toCode = (r: CodeRow): ClubCode => ({
  code: r.code, headline: r.headline, kind: r.kind, basisPoints: r.basis_points, amount: r.amount === null ? null : Number(r.amount), currency: r.currency,
  minSubtotal: r.min_subtotal === null ? null : Number(r.min_subtotal), endsAt: r.ends_at?.toISOString() ?? null, audience: r.audience, minLevel: r.min_level,
});

const live = (db: Db) => db`
  d.is_active and (d.starts_at is null or d.starts_at <= now()) and (d.ends_at is null or d.ends_at > now())
  and (d.max_redemptions is null or d.max_redemptions > (select count(*) from public.discount_redemptions r join public.orders o on o.id = r.order_id
        where r.discount_id = d.id and o.status not in ('cancelled', 'failed') and not (d.audience = 'personal' and o.status = 'refunded')))`;

/** Running offers the shop chose to show. For members-only ones the code itself is left out (`code` empty) unless `level` allows it. */
export async function listDeals(db: Db, level: number | null): Promise<ClubCode[]> {
  const rows = await db<CodeRow[]>`
    select d.code, d.headline, d.kind, d.basis_points, d.amount, d.currency, d.min_subtotal, d.ends_at, d.audience, d.min_level
      from public.discounts d where d.is_listed and d.audience <> 'personal' and ${live(db)} order by d.ends_at nulls last, d.created_at desc limit 24`;
  return rows.map(toCode).map((c) => (c.audience === "members" && (level === null || level < (c.minLevel ?? 1)) ? { ...c, code: "" } : c));
}

export async function listVouchers(db: Db, userId: string): Promise<ClubCode[]> {
  const rows = await db<CodeRow[]>`
    select d.code, d.headline, d.kind, d.basis_points, d.amount, d.currency, d.min_subtotal, d.ends_at, d.audience, d.min_level
      from public.discounts d where d.audience = 'personal' and d.user_id = ${userId} and ${live(db)} order by d.ends_at`;
  return rows.map(toCode);
}

export interface ClubStatus extends LevelProgress {
  joinedAt: string;
  earned: number;
  available: number;
  pending: number;
  quests: QuestId[];
  /** The lucky wheel already gave its points today. */
  spunToday: boolean;
  vouchers: ClubCode[];
  /** What their character wears; null = nothing saved yet. */
  look: Look | null;
  /** The name they chose for the champions' stage; `hidden` = taken down by the shop. */
  stage: { name: string; hidden: boolean } | null;
  history: { points: number; kind: string; note: string; createdAt: string; availableAt: string }[];
}
export async function clubStatus(db: Db, userId: string, program?: ClubProgram): Promise<ClubStatus | null> {
  const t = await totals(db, userId);
  if (!t) return null;
  const [p, played, vouchers, history] = await Promise.all([
    program ?? loadProgram(db),
    db<{ kind: string; ref: string }[]>`select kind, ref from public.club_points where user_id = ${userId}
      and (kind = 'quest' or (kind = 'spin' and ref = (now() at time zone 'utc')::date::text))`,
    listVouchers(db, userId),
    db<{ points: number; kind: string; note: string; created_at: Date; available_at: Date }[]>`
      select points, kind, note, created_at, available_at from public.club_points where user_id = ${userId} order by created_at desc, id desc limit 50`,
  ]);
  return {
    ...levelProgress(p, t.earned),
    joinedAt: t.joined_at.toISOString(),
    earned: t.earned,
    available: t.available,
    pending: t.pending,
    spunToday: played.some((q) => q.kind === "spin"),
    quests: played.map((q) => q.ref).filter((q): q is QuestId => (QUEST_IDS as string[]).includes(q)),
    vouchers,
    look: t.look && Object.keys(t.look).length ? cleanLook(t.look) : null,
    stage: t.stage_name ? { name: t.stage_name, hidden: t.stage_hidden } : null,
    history: history.map((h) => ({ points: h.points, kind: h.kind, note: h.note, createdAt: h.created_at.toISOString(), availableAt: h.available_at.toISOString() })),
  };
}

// ───────────────────────── Admin ─────────────────────────

export async function clubNumbers(db: Db): Promise<{ members: number; new30: number; points: number; vouchers: number }> {
  const [n] = await db<{ members: number; new30: number; points: number; vouchers: number }[]>`
    select (select count(*)::int from public.club_members) as members,
           (select count(*)::int from public.club_members where joined_at > now() - interval '30 days') as new30,
           (select coalesce(sum(points), 0)::int from public.club_points) as points,
           (select count(*)::int from public.discounts d where d.audience = 'personal' and d.user_id is not null and d.is_active and (d.ends_at is null or d.ends_at > now())
              and not exists (select 1 from public.discount_redemptions r where r.discount_id = d.id)) as vouchers`;
  return n!;
}

export async function findMember(db: Db, email: string): Promise<{ id: string; member: boolean } | null> {
  const [u] = await db<{ id: string; member: boolean }[]>`
    select u.id, exists (select 1 from public.club_members m where m.user_id = u.id) as member from auth.users u where lower(u.email) = lower(${email.trim()}) limit 1`;
  return u ?? null;
}
