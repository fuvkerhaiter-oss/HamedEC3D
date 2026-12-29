"use server";
import { revalidateLanding } from "@/lib/cache/landing";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { bool, int, optInt, optStr, optUuid, reqStr, str, strList, uuid } from "@/lib/admin/form";
import { adminAction, UserError } from "@/lib/admin/guard";
import { setSetting } from "@/lib/admin/services/settings";
import { drawGiveaway, forfeitWinner, saveEvent } from "@/lib/club/events";
import { CLUB_SETTING } from "@/lib/club/program";
import { ClubProgram } from "@/lib/club/program-schema";
import { adjustPoints } from "@/lib/club/service";
import { CHAMPIONS_TAG, hideFromStage } from "@/lib/club/looks";
import { expirePublicData } from "@/lib/cache/public-data";
import { fromDecimalString } from "@/lib/money";

/** Service rules ("the winners are already drawn") become a message for the admin; database errors don't. */
async function friendly<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof Error && !("code" in e) && e.constructor === Error) throw new UserError(e.message);
    throw e;
  }
}
const refresh = () => {
  revalidatePath("/admin/club");
  revalidatePath("/club");
  revalidateLanding(); // the homepage explains the points
};

/** Rows of repeated inputs; a row without a name/points is an empty line of the form. */
const whole = (v: string, what: string) => {
  if (!/^\d{1,9}$/.test(v.trim())) throw new UserError(`${what}: type a whole number`);
  return Number(v);
};
const cents = (v: string, what: string) => {
  try {
    return fromDecimalString(v.trim().replace(",", "."), "EUR").amount;
  } catch {
    throw new UserError(`${what}: type an amount like 12.50`);
  }
};

export const saveProgramAction = adminAction(
  "discounts.manage",
  z.object({
    enabled: bool, pointsPerUnit: int(1, 100), holdDays: int(0, 60), welcomePoints: int(0, 1000), questPoints: int(0, 100), spinMax: int(0, 50), voucherDays: int(7, 730), notice: str(400),
    levelName: strList, levelFrom: strList, levelBonus: strList, rewardId: strList, rewardPoints: strList, rewardAmount: strList, rewardMin: strList,
  }),
  async (i, { sql, actor }) => {
    const levels = i.levelName.flatMap((name, k) => {
      if (!name.trim()) return [];
      const bonus = (i.levelBonus[k] ?? "").trim().replace(",", ".");
      if (!/^\d(\.\d{1,2})?$/.test(bonus)) throw new UserError(`Level ${name}: type the bonus like 1.25`);
      return [{ name, from: whole(i.levelFrom[k] ?? "", `Level ${name}`), bonusBps: Math.round(Number(bonus) * 100) * 100 }];
    });
    const rewards = i.rewardPoints.flatMap((points, k) =>
      points.trim() ? [{ id: i.rewardId[k] || `r${k + 1}`, points: whole(points, "Voucher"), amount: cents(i.rewardAmount[k] ?? "", "Voucher value"), minOrder: cents(i.rewardMin[k] ?? "", "Smallest order") }] : [],
    );
    const parsed = ClubProgram.safeParse({ ...i, levels, rewards });
    if (!parsed.success) throw new UserError(parsed.error.issues.map((x) => x.message).join(". "));
    await setSetting(sql, actor, CLUB_SETTING, parsed.data);
    refresh();
    return { ok: true, message: "Club settings saved. They count from now on; points already earned stay." };
  },
);

const utc = (s: string, what: string) => {
  const d = new Date(`${s}Z`);
  if (!s || Number.isNaN(d.getTime())) throw new UserError(`${what}: pick a date and time`);
  return d;
};
export const saveEventAction = adminAction(
  "discounts.manage",
  z.object({
    id: optUuid, kind: z.enum(["giveaway", "event"]), title: reqStr(120), summary: str(300), prize: str(200), rules: str(8000), startsAt: str(30), endsAt: str(30),
    winners: optInt(1, 100), multiplier: optStr(5), minLevel: optInt(1, 10), countries: strList, status: z.enum(["draft", "published", "cancelled"]),
  }),
  async (i, { sql, actor }) => {
    const { multiplier, ...e } = i;
    let pointsBps: number | null = null;
    if (multiplier) {
      const m = multiplier.replace(",", ".");
      if (!/^\d{1,2}(\.\d{1,2})?$/.test(m) || Number(m) <= 1 || Number(m) > 10) throw new UserError("Points multiplier: a number above 1, up to 10 (2 = double points)");
      pointsBps = Math.round(Number(m) * 100) * 100;
    }
    await friendly(() => saveEvent(sql, actor, { ...e, id: i.id ?? undefined, startsAt: utc(i.startsAt, "Start"), endsAt: utc(i.endsAt, "End"), pointsBps }));
    refresh();
    return { ok: true, message: i.status === "published" ? "Saved and shown to members." : "Saved." };
  },
);

export const drawAction = adminAction("discounts.manage", z.object({ id: uuid }), async (i, { sql, actor }) => {
  const r = await friendly(() => drawGiveaway(sql, actor, i.id));
  refresh();
  return { ok: true, message: `${r.winners} winner${r.winners === 1 ? "" : "s"} drawn from ${r.entries} entr${r.entries === 1 ? "y" : "ies"}.` };
});

export const forfeitAction = adminAction("discounts.manage", z.object({ eventId: uuid, userId: uuid }), async (i, { sql, actor }) => {
  await friendly(() => forfeitWinner(sql, actor, i.eventId, i.userId));
  refresh();
  return { ok: true, message: "This place is free again: draw to fill it." };
});

/** Takes a name and character off the champions' stage, or allows them back. */
export const stageAction = adminAction("discounts.manage", z.object({ userId: uuid, hidden: z.enum(["yes", "no"]) }), async (i, { sql, actor }) => {
  await friendly(() => hideFromStage(sql, actor, i.userId, i.hidden === "yes"));
  expirePublicData(CHAMPIONS_TAG);
  revalidatePath("/admin/club");
  return { ok: true, message: i.hidden === "yes" ? "Taken off the stage." : "Allowed on the stage again." };
});

export const adjustAction = adminAction(
  "discounts.manage",
  z.object({ userId: uuid, points: z.coerce.number().int("Whole number").min(-100_000).max(100_000), reason: reqStr(200) }),
  async (i, { sql, actor }) => {
    await friendly(() => adjustPoints(sql, actor, i.userId, i.points, i.reason));
    revalidatePath("/admin/club");
    return { ok: true, message: "Points changed." };
  },
);
