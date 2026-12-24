import { NextResponse } from "next/server";
import { z } from "zod";
import { expirePublicData } from "@/lib/cache/public-data";
import { enterGiveaway } from "@/lib/club/events";
import { CHAMPIONS_TAG, listChampions, saveLook, setStageName } from "@/lib/club/looks";
import { QUEST_IDS } from "@/lib/club/program";
import { readClub } from "@/lib/club/read";
import { ClubError, completeQuest, dailySpin, joinClub, leaveClub, redeemReward } from "@/lib/club/service";
import { getSql, isDbConfigured } from "@/lib/db/client";
import { logError } from "@/lib/log";
import { clientIp, rateLimited, rateLimitedShared } from "@/lib/rate-limit";
import { getAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const noStore = { headers: { "Cache-Control": "no-store" } };

/** The club as this visitor sees it: rules, running deals and events, and their own points when signed in. */
export async function GET(req: Request) {
  if (rateLimited(`club:${clientIp(req)}`, 60, 60_000)) return NextResponse.json({ error: "Too many requests. Please wait a moment." }, { status: 429 });
  if (!isDbConfigured()) return NextResponse.json({ error: "The club isn't available right now." }, { status: 503 });
  try {
    return NextResponse.json(await readClub(getSql(), (await getAuthUser())?.id ?? null), noStore);
  } catch (e) {
    logError("club read failed", e);
    return NextResponse.json({ error: "The club isn't available right now." }, { status: 502 });
  }
}

const Body = z.discriminatedUnion("do", [
  z.object({ do: z.literal("join"), accept: z.literal(true) }),
  z.object({ do: z.literal("leave") }),
  z.object({ do: z.literal("redeem"), reward: z.string().max(20), currency: z.enum(["EUR", "USD"]) }),
  z.object({ do: z.literal("quest"), quest: z.enum(QUEST_IDS) }),
  z.object({ do: z.literal("spin") }),
  // What the character wears (known pieces only, see cleanLook) and the name for the champions' stage (null = step off).
  z.object({ do: z.literal("look"), look: z.record(z.string().max(20), z.union([z.string().max(20), z.number()])) }),
  z.object({ do: z.literal("stage"), name: z.string().max(60), agree: z.literal(true) }),
  z.object({ do: z.literal("unstage") }),
  z.object({ do: z.literal("enter"), eventId: z.string().uuid(), country: z.string().length(2), adult: z.literal(true) }),
]);

/** What a signed-in person does in the club. Points, levels and prices are always worked out here, never sent in. */
export async function POST(req: Request) {
  if (!isDbConfigured()) return NextResponse.json({ error: "The club isn't available right now." }, { status: 503 });
  const user = await getAuthUser();
  if (!user) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  if (await rateLimitedShared(`club-do:${user.id}`, 30, 60_000)) return NextResponse.json({ error: "Too many requests. Please wait a moment." }, { status: 429 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const b = parsed.data;
  const db = getSql();
  try {
    let done: { message: string; code?: string };
    if (b.do === "quest") {
      return NextResponse.json({ points: await completeQuest(db, user.id, b.quest) }, noStore); // sent while walking: keep it light
    } else if (b.do === "spin") {
      return NextResponse.json({ points: (await dailySpin(db, user.id)) ?? 0 }, noStore);
    } else if (b.do === "look") {
      // Other visitors see it on the stage at the next hourly refresh; their own screen shows it at once.
      return NextResponse.json({ look: await saveLook(db, user.id, b.look) }, noStore);
    } else if (b.do === "stage" || b.do === "unstage") {
      // Everyone's page is made new when the stage changes. Stepping off is never limited.
      if (b.do === "stage" && (await rateLimitedShared(`club-stage:${user.id}`, 10, 3_600_000))) return NextResponse.json({ error: "You changed your stage name many times. Please try again in an hour." }, { status: 429 });
      await setStageName(db, user.id, b.do === "stage" ? b.name : null);
      expirePublicData(CHAMPIONS_TAG); // on and off the stage counts at once for everyone
      return NextResponse.json({ message: b.do === "stage" ? "Your character is in the running for the stage." : "Your name and character are off the stage.", club: await readClub(db, user.id), champions: await listChampions(db) }, noStore);
    } else if (b.do === "join") {
      const r = await joinClub(db, user.id);
      done = { message: r.points ? `Welcome to the club! You start with ${r.points} points.` : "Welcome to the club!" };
    } else if (b.do === "leave") {
      await leaveClub(db, user.id);
      expirePublicData(CHAMPIONS_TAG);
      done = { message: "You left the club. Your points and club history are deleted." };
    } else if (b.do === "redeem") {
      done = { message: "Your voucher is ready.", code: (await redeemReward(db, user.id, b.reward, b.currency)).code };
    } else {
      const r = await enterGiveaway(db, user.id, b.eventId, b.country);
      done = { message: r.already ? "You're already in. Good luck!" : "You're in. Good luck!" };
    }
    return NextResponse.json({ ...done, club: await readClub(db, user.id) }, noStore);
  } catch (e) {
    if (e instanceof ClubError) return NextResponse.json({ error: e.message }, { status: 422 });
    logError(`club ${b.do} failed`, e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 502 });
  }
}
