/** Checks the club settings the owner saves (server only: keeps zod out of the store's download). */
import { z } from "zod";
import { DEFAULT_PROGRAM } from "./program";

const BPS = 10_000;

const Level = z.object({
  name: z.string().trim().min(2).max(30),
  /** Points earned in total to reach it. */
  from: z.number().int().min(0).max(1_000_000),
  /** 12500 = 1.25 points for every point. */
  bonusBps: z.number().int().min(BPS).max(5 * BPS),
});
const Reward = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,20}$/),
  points: z.number().int().min(1).max(1_000_000),
  /** Money off, in cents (same number in EUR and USD). */
  amount: z.number().int().min(100).max(100_000),
  /** Smallest order it can be used on, in cents. */
  minOrder: z.number().int().min(0).max(1_000_000),
});

export const ClubProgram = z
  .object({
    enabled: z.boolean(),
    /** Points for each full 1.00 spent on products (after discounts, without delivery). */
    pointsPerUnit: z.number().int().min(1).max(100),
    /** Days before the points of an order can be spent (the time to change your mind about it). */
    holdDays: z.number().int().min(0).max(60),
    welcomePoints: z.number().int().min(0).max(1000),
    questPoints: z.number().int().min(0).max(100),
    /** The lucky wheel gives members 1 to this many points, once a day (0 = just for fun). */
    spinMax: z.number().int().min(0).max(50),
    voucherDays: z.number().int().min(7).max(730),
    levels: z.array(Level).min(1).max(10),
    rewards: z.array(Reward).max(10),
    /** News for members, shown at the top of the club (e.g. a change of the rules, 30 days ahead). */
    notice: z.string().trim().max(400),
  })
  .superRefine((p, ctx) => {
    if (p.levels[0]!.from !== 0) ctx.addIssue({ code: "custom", message: "The first level must start at 0 points" });
    p.levels.forEach((l, i) => {
      if (i && l.from <= p.levels[i - 1]!.from) ctx.addIssue({ code: "custom", message: `Level ${l.name} must need more points than the one before it` });
    });
    for (const r of p.rewards) if (r.minOrder <= r.amount) ctx.addIssue({ code: "custom", message: "A voucher's smallest order must be more than the voucher itself" });
    if (new Set(p.rewards.map((r) => r.id)).size !== p.rewards.length) ctx.addIssue({ code: "custom", message: "Every reward needs its own id" });
  });
export type ClubProgram = z.infer<typeof ClubProgram>;

/** Stored settings → a valid programme (anything broken falls back to the defaults, switched off). */
export function programFrom(value: unknown): ClubProgram {
  if (value === null || value === undefined) return DEFAULT_PROGRAM;
  const r = ClubProgram.safeParse(value);
  return r.success ? r.data : { ...DEFAULT_PROGRAM, enabled: false };
}
