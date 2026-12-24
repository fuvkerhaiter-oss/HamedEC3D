/**
 * Wardrobe and champions' stage on the database (rules: ./wardrobe). What a member may wear is always worked out here from
 * their own points. Nobody is shown to other visitors without having chosen a name for the stage.
 */
import { logActivity, type Actor } from "../admin/audit";
import { cachedPublic } from "../cache/public-data";
import { getSql, inTx, isDbConfigured, type Db } from "../db/client";
import { logError } from "../log";
import { levelProgress, type ClubProgram } from "./program";
import { ClubError, loadProgram } from "./service";
import { CHAMPION_PLACES, checkStageName, cleanLook, fitLook, needText, tooEarly, type Champion, type Look } from "./wardrobe";

/** Shared cache of the stage; expired when someone steps on or off it. */
export const CHAMPIONS_TAG = "public:champions";

const earnedSum = (db: Db) => db`coalesce(sum(p.points) filter (where p.kind <> 'reward'), 0)::int`;

async function earnedBy(db: Db, userId: string): Promise<number | null> {
  const [row] = await db<{ earned: number }[]>`
    select ${earnedSum(db)} as earned from public.club_members m left join public.club_points p on p.user_id = m.user_id
     where m.user_id = ${userId} group by m.user_id`;
  return row?.earned ?? null;
}

/** Saves what a member wears. Refused when a piece isn't open for them yet. */
export async function saveLook(db: Db, userId: string, raw: unknown): Promise<Look> {
  const look = cleanLook(raw);
  const earned = await earnedBy(db, userId);
  if (earned === null) throw new ClubError("Join the club first.");
  const program = await loadProgram(db);
  const early = tooEarly(look, earned, program);
  if (early) throw new ClubError(`${early.name} opens at ${needText(early, program)}.`);
  await db`update public.club_members set look = ${db.json(look as never)} where user_id = ${userId}`;
  return look;
}

/** Steps onto the champions' stage under a name, changes the name, or steps off (null). */
export async function setStageName(db: Db, userId: string, raw: string | null): Promise<string | null> {
  let name: string | null = null;
  if (raw !== null) {
    const r = checkStageName(raw);
    if ("problem" in r) throw new ClubError(r.problem);
    name = r.name;
    const [taken] = await db`select 1 from public.club_members where lower(stage_name) = lower(${name}) and user_id <> ${userId} limit 1`;
    if (taken) throw new ClubError("Someone on the stage already has this name. Choose another one.");
  }
  const rows = await db`
    update public.club_members set stage_name = ${name}, stage_since = case when ${name}::text is null then null else coalesce(stage_since, now()) end
     where user_id = ${userId} returning user_id`;
  if (!rows.length) throw new ClubError("Join the club first.");
  return name;
}

interface Row { user_id: string; stage_name: string; look: unknown; earned: number; stage_hidden: boolean }
const ranked = (db: Db, limit: number, hidden: boolean) => db<Row[]>`
  select m.user_id, m.stage_name, m.look, m.stage_hidden, ${earnedSum(db)} as earned
    from public.club_members m left join public.club_points p on p.user_id = m.user_id
   where m.stage_name is not null and (${hidden} or not m.stage_hidden)
   group by m.user_id order by earned desc, m.joined_at, m.user_id limit ${limit}`;

const champion = (r: Row, program: ClubProgram): Champion => {
  const { level, name } = levelProgress(program, r.earned);
  // Points can go down (a refund): nobody stands there in clothes they no longer have.
  return { name: r.stage_name, level, levelName: name, points: r.earned, look: fitLook(cleanLook(r.look), r.earned, program) };
};

/** Best members first, only those who asked to be shown. */
export async function listChampions(db: Db): Promise<Champion[]> {
  const program = await loadProgram(db);
  if (!program.enabled) return [];
  return (await ranked(db, CHAMPION_PLACES, false)).filter((r) => r.earned > 0).map((r) => champion(r, program));
}

/** For the store and the homepage. Points change with every order: the hour of the shared cache is soon enough. */
export const getChampions = cachedPublic("club-champions-v1", CHAMPIONS_TAG, async () => (isDbConfigured() ? listChampions(getSql()) : []), {
  fallback: (e): Champion[] => {
    logError("champions not loaded", e);
    return [];
  },
});

// ───────────────────────── Admin ─────────────────────────

export interface StageMember extends Champion {
  userId: string;
  hidden: boolean;
}
export async function stageMembers(db: Db): Promise<StageMember[]> {
  const program = await loadProgram(db);
  return (await ranked(db, 50, true)).map((r) => ({ ...champion(r, program), userId: r.user_id, hidden: r.stage_hidden }));
}

export async function hideFromStage(db: Db, actor: Actor, userId: string, hidden: boolean): Promise<void> {
  await inTx(db, async (tx) => {
    const [m] = await tx<{ stage_name: string | null }[]>`update public.club_members set stage_hidden = ${hidden} where user_id = ${userId} returning stage_name`;
    if (!m) throw new Error("This person isn't a club member any more");
    await logActivity(tx, actor, { action: "club.stage", entity: "club_member", entityId: userId, summary: `${hidden ? "Taken off" : "Back on"} the champions' stage: ${m.stage_name ?? "(no name)"}` });
  });
}
