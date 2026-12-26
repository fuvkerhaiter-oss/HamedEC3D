"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { resolveGap } from "@/lib/agent/admin";
import { AGENT_SETTINGS_KEY, type AgentSettings, type ModelId, MODELS } from "@/lib/agent/config";
import { loadAgentSettings } from "@/lib/agent/store";
import type { Actor } from "@/lib/admin/audit";
import { bool, int, reqStr, uuid } from "@/lib/admin/form";
import { adminAction, UserError } from "@/lib/admin/guard";
import { setSetting } from "@/lib/admin/services/settings";
import { expirePublicData, STOREFRONT_TAG } from "@/lib/cache/public-data";
import type { Sql } from "@/lib/db/client";

async function change(sql: Sql, actor: Actor, patch: (s: AgentSettings) => Partial<AgentSettings>) {
  const s = await loadAgentSettings(sql);
  await setSetting(sql, actor, AGENT_SETTINGS_KEY, { ...s, ...patch(s) });
  expirePublicData(STOREFRONT_TAG); // the button in the corner appears or goes
  revalidatePath("/admin/assistant");
}

export const assistantSettingsAction = adminAction(
  "settings.manage",
  z.object({ shoppers: bool, renters: bool, model: z.enum(Object.keys(MODELS) as [ModelId, ...ModelId[]]), dailyLimitUsd: int(1, 500) }),
  async (i, { sql, actor }) => {
    await change(sql, actor, () => i);
    return { ok: true, message: i.shoppers || i.renters ? "Saved. Goldie is on." : "Saved. Goldie is off." };
  },
);

const teach = (q: string, a: string) => (s: AgentSettings) => {
  if (s.lessons.length >= 100) throw new UserError("Goldie can keep 100 answers. Delete one first.");
  return { lessons: [...s.lessons.filter((l) => l.q !== q), { q, a }] };
};

export const teachAction = adminAction("settings.manage", z.object({ q: reqStr(300).pipe(z.string().min(3)), a: reqStr(1000), gap: z.preprocess((v) => v || undefined, uuid.optional()) }), async ({ q, a, gap }, { sql, actor }) => {
  await change(sql, actor, teach(q, a));
  if (gap) await resolveGap(sql, gap);
  revalidatePath("/admin/assistant");
  return { ok: true, message: "Goldie knows it from the next chat on." };
});

export const unteachAction = adminAction("settings.manage", z.object({ q: reqStr(300) }), async ({ q }, { sql, actor }) => {
  await change(sql, actor, (s) => ({ lessons: s.lessons.filter((l) => l.q !== q) }));
  return { ok: true };
});

export const dismissGapAction = adminAction("settings.manage", z.object({ gap: uuid }), async ({ gap }, { sql }) => {
  await resolveGap(sql, gap);
  revalidatePath("/admin/assistant");
  return { ok: true };
});
