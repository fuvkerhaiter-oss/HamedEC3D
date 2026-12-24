/** Giveaways (free entry, winners drawn at random by the server) and events (e.g. a double-points weekend). */
import { randomInt } from "node:crypto";
import { logActivity, type Actor } from "../admin/audit";
import { inTx, type Db } from "../db/client";
import { giveawayWonEmail } from "../email/club-templates";
import { publicSiteUrl } from "../email/outbox";
import { getEmailProvider } from "../email/provider";
import { marketCountries } from "../markets";
import { ClubError, memberLevel } from "./service";

const SOLD_TO: ReadonlySet<string> = new Set(marketCountries().map((c) => c.country));

export interface ClubEventRow {
  id: string;
  kind: "giveaway" | "event";
  title: string;
  summary: string;
  prize: string;
  rules: string;
  starts_at: Date;
  ends_at: Date;
  winners: number | null;
  points_bps: number | null;
  min_level: number | null;
  countries: string[];
  status: "draft" | "published" | "cancelled";
  drawn_at: Date | null;
}

/** Safe to send to the browser (no counts of other people, no drafts). */
export interface PublicEvent {
  id: string;
  kind: "giveaway" | "event";
  title: string;
  summary: string;
  prize: string;
  rules: string;
  startsAt: string;
  endsAt: string;
  winners: number | null;
  pointsBps: number | null;
  minLevel: number | null;
  countries: string[];
  phase: "soon" | "open" | "over";
  drawn: boolean;
  entered: boolean;
  won: boolean;
}

/** Published events that are running, coming up, or ended in the last 30 days. */
export async function listPublicEvents(db: Db, userId: string | null, now = new Date()): Promise<PublicEvent[]> {
  const rows = await db<(ClubEventRow & { entered: boolean; won: boolean })[]>`
    select e.*, (en.user_id is not null) as entered, (en.won_at is not null and en.forfeited_at is null) as won
      from public.club_events e left join public.club_entries en on en.event_id = e.id and en.user_id = ${userId}
     where e.status = 'published' and e.ends_at > ${now}::timestamptz - interval '30 days' order by e.ends_at limit 30`;
  return rows.map((e) => ({
    id: e.id, kind: e.kind, title: e.title, summary: e.summary, prize: e.prize, rules: e.rules,
    startsAt: e.starts_at.toISOString(), endsAt: e.ends_at.toISOString(), winners: e.winners, pointsBps: e.points_bps, minLevel: e.min_level, countries: e.countries,
    phase: now < e.starts_at ? "soon" : now < e.ends_at ? "open" : "over",
    drawn: e.drawn_at !== null, entered: e.entered, won: e.won,
  }));
}

/** Free entry, one per member. The country is where they live (prizes are sent there). */
export async function enterGiveaway(db: Db, userId: string, eventId: string, country: string): Promise<{ already: boolean }> {
  const c = country.trim().toUpperCase();
  const [e] = await db<ClubEventRow[]>`select * from public.club_events where id = ${eventId} and kind = 'giveaway' and status = 'published'`;
  if (!e) throw new ClubError("This giveaway isn't available.");
  const now = new Date();
  if (now < e.starts_at) throw new ClubError("This giveaway hasn't started yet.");
  if (now >= e.ends_at || e.drawn_at) throw new ClubError("This giveaway has ended.");
  if (!SOLD_TO.has(c) || !e.countries.includes(c)) throw new ClubError("This giveaway isn't open to people living in that country.");
  const level = await memberLevel(db, userId);
  if (level === null) throw new ClubError("Join the club first. It's free.");
  if (e.min_level && level < e.min_level) throw new ClubError(`This giveaway is for members from level ${e.min_level}.`);
  const rows = await db`insert into public.club_entries (event_id, user_id, country) values (${eventId}, ${userId}, ${c}) on conflict do nothing returning user_id`;
  return { already: !rows.length };
}

// ───────────────────────── Admin ─────────────────────────

export interface EventInput {
  id?: string;
  kind: "giveaway" | "event";
  title: string;
  summary: string;
  prize: string;
  rules: string;
  startsAt: Date;
  endsAt: Date;
  winners: number | null;
  pointsBps: number | null;
  minLevel: number | null;
  countries: string[];
  status: "draft" | "published" | "cancelled";
}

export async function listEvents(db: Db) {
  return db<(ClubEventRow & { entries: number; won: number })[]>`
    select e.*, (select count(*)::int from public.club_entries en where en.event_id = e.id) as entries,
           (select count(*)::int from public.club_entries en where en.event_id = e.id and en.won_at is not null and en.forfeited_at is null) as won
      from public.club_events e order by e.starts_at desc limit 200`;
}

export async function listWinners(db: Db, eventId: string) {
  return db<{ user_id: string; email: string | null; country: string; won_at: Date; forfeited_at: Date | null }[]>`
    select en.user_id, u.email, en.country, en.won_at, en.forfeited_at from public.club_entries en join auth.users u on u.id = en.user_id
     where en.event_id = ${eventId} and en.won_at is not null order by u.email`;
}

export async function saveEvent(db: Db, actor: Actor, e: EventInput): Promise<string> {
  if (e.endsAt <= e.startsAt) throw new Error("The end must be after the start");
  if (e.kind === "giveaway" && !e.winners) throw new Error("Say how many people can win");
  if (e.kind === "giveaway" && e.status === "published" && (e.prize.length < 3 || e.rules.length < 100)) throw new Error("A public giveaway needs a prize and complete rules (at least 100 characters)");
  if (e.countries.some((c) => !SOLD_TO.has(c))) throw new Error("Pick countries you sell to");
  if (e.kind === "giveaway" && e.status === "published" && !e.countries.length) throw new Error("Pick at least one country whose residents may enter");
  const vals = {
    kind: e.kind, title: e.title, summary: e.summary, prize: e.kind === "giveaway" ? e.prize : "", rules: e.rules, starts_at: e.startsAt, ends_at: e.endsAt,
    winners: e.kind === "giveaway" ? e.winners : null, points_bps: e.kind === "event" ? e.pointsBps : null, min_level: e.minLevel, countries: e.countries, status: e.status,
  };
  return inTx(db, async (tx) => {
    if (e.id) {
      const [before] = await tx<(ClubEventRow & { entries: number })[]>`
        select e.*, (select count(*)::int from public.club_entries en where en.event_id = e.id) as entries from public.club_events e where id = ${e.id} for update`;
      if (!before) throw new Error("Not found");
      if (before.drawn_at) throw new Error("The winners are drawn: this giveaway can't be changed any more");
      // People entered under these terms: only the texts may still be corrected, or the whole thing cancelled.
      if (before.entries > 0 && (vals.kind !== before.kind || vals.prize !== before.prize || vals.rules !== before.rules || vals.winners !== before.winners || +vals.ends_at !== +before.ends_at || vals.countries.join() !== before.countries.join() || vals.status === "draft"))
        throw new Error("People have already entered. The prize, rules, number of winners and end date can't change now; you can still cancel it");
      await tx`update public.club_events set ${tx(vals)} where id = ${e.id}`;
      await logActivity(tx, actor, { action: "club.event.update", entity: "club_event", entityId: e.id, summary: `Updated ${e.kind} “${e.title}”`, before, after: vals });
      return e.id;
    }
    const [row] = await tx<{ id: string }[]>`insert into public.club_events ${tx({ ...vals, created_by: actor.id })} returning id`;
    await logActivity(tx, actor, { action: "club.event.create", entity: "club_event", entityId: row!.id, summary: `Created ${e.kind} “${e.title}”`, after: vals });
    return row!.id;
  });
}

/**
 * Draws the winners after the end, with the system's cryptographic random numbers, and emails them. Can run again only
 * to fill the place of a winner who didn't answer (forfeitWinner).
 */
export async function drawGiveaway(db: Db, actor: Actor, eventId: string): Promise<{ entries: number; winners: number }> {
  return inTx(db, async (tx) => {
    const [e] = await tx<ClubEventRow[]>`select * from public.club_events where id = ${eventId} for update`;
    if (!e || e.kind !== "giveaway" || e.status !== "published") throw new Error("Only a published giveaway can be drawn");
    if (e.ends_at > new Date()) throw new Error("The giveaway is still open. Draw it after it ends");
    const all = await tx<{ user_id: string; won_at: Date | null; forfeited_at: Date | null }[]>`
      select user_id, won_at, forfeited_at from public.club_entries where event_id = ${eventId} order by user_id`;
    if (!all.length) throw new Error("Nobody entered this giveaway");
    const open = (e.winners ?? 1) - all.filter((r) => r.won_at && !r.forfeited_at).length;
    if (open <= 0) throw new Error("The winners are already drawn");
    const pool = all.filter((r) => !r.won_at).map((r) => r.user_id);
    if (!pool.length) throw new Error("There is nobody left to draw");
    const won: string[] = [];
    while (won.length < open && pool.length) won.push(...pool.splice(randomInt(pool.length), 1));
    await tx`update public.club_entries set won_at = now() where event_id = ${eventId} and user_id = any(${won}::uuid[])`;
    await tx`update public.club_events set drawn_at = coalesce(drawn_at, now()) where id = ${eventId}`;
    const mail = giveawayWonEmail({ title: e.title, prize: e.prize, url: `${publicSiteUrl()}/account/rewards` });
    await tx`insert into public.email_outbox (to_address, subject, body_text, body_html, template, status, dedupe_key)
             select u.email, ${mail.subject}, ${mail.text}, ${mail.html}, 'giveaway_won', ${getEmailProvider() ? "queued" : "not_configured"}, 'giveaway:' || ${eventId}::text || ':' || u.id::text
               from auth.users u where u.id = any(${won}::uuid[]) and u.email is not null
             on conflict (dedupe_key) where dedupe_key is not null do nothing`;
    await logActivity(tx, actor, { action: "club.event.draw", entity: "club_event", entityId: eventId, summary: `Drew ${won.length} winner(s) from ${all.length} entries for “${e.title}”` });
    return { entries: all.length, winners: won.length };
  });
}

/** The winner didn't answer in time (or can't win under the rules): their place can be drawn again. */
export async function forfeitWinner(db: Db, actor: Actor, eventId: string, userId: string): Promise<void> {
  await inTx(db, async (tx) => {
    const rows = await tx`update public.club_entries set forfeited_at = now() where event_id = ${eventId} and user_id = ${userId} and won_at is not null and forfeited_at is null returning user_id`;
    if (!rows.length) throw new Error("This person isn't a current winner");
    await logActivity(tx, actor, { action: "club.event.forfeit", entity: "club_event", entityId: eventId, summary: "Opened a winner's place for a new draw" });
  });
}

/** Rules to start from: free entry, who, when, how, prize, personal data. The owner completes and checks them. */
export function rulesTemplate(p: { seller: string; address: string; contact: string }): string {
  return [
    `Organiser: ${p.seller || "[company name]"}, ${p.address || "[address]"}.`,
    "Who can enter: club members aged 18 or over who live in one of the countries listed above. One entry per person. People who work for the organiser, and their households, can't enter.",
    "How to enter: sign in and press “Enter” before the end date shown above (UTC). Entry is free. No purchase is needed, and buying something does not raise your chances.",
    "Draw: within 7 days after the end, the winners are drawn at random by computer among all valid entries.",
    "Prize: as shown above. It can't be exchanged for cash or passed on to someone else.",
    "Winners get an email at their account address and have 14 days to answer. After that we draw another winner.",
    "Delivery: we send the prize free of charge within 30 days after the winner has confirmed their address.",
    `Personal data: we use your account email and country only to run this giveaway and delete the list of entries 6 months after the draw. Questions, or a request to be taken off the list: ${p.contact || "[contact email]"}.`,
    "These rules follow the law of the country where the organiser is based, without taking away any protection the law of your own country gives you as a consumer.",
  ].join("\n\n");
}

/** Entry lists are kept 6 months after the draw (see the rules), then deleted. Winners stay for the accounts. */
export async function purgeOldEntries(db: Db): Promise<number> {
  const rows = await db`
    delete from public.club_entries en using public.club_events e
     where e.id = en.event_id and en.won_at is null and coalesce(e.drawn_at, e.ends_at) < now() - interval '6 months' returning en.user_id`;
  return rows.length;
}
