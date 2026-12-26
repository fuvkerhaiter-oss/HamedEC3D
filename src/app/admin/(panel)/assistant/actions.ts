"use server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { resolveGap } from "@/lib/agent/admin";
import { AGENT_SETTINGS_KEY, type AgentSettings } from "@/lib/agent/config";
import { askModel, modelLine, modelTrouble } from "@/lib/agent/model";
import { loadAgentSettings } from "@/lib/agent/store";
import type { Actor } from "@/lib/admin/audit";
import { bool, int, reqStr, uuid } from "@/lib/admin/form";
import { adminAction, UserError } from "@/lib/admin/guard";
import { setSetting } from "@/lib/admin/services/settings";
import { expirePublicData, STOREFRONT_TAG } from "@/lib/cache/public-data";
import type { Sql } from "@/lib/db/client";
import { logError } from "@/lib/log";

async function change(sql: Sql, actor: Actor, patch: (s: AgentSettings) => Partial<AgentSettings>) {
  const s = await loadAgentSettings(sql);
  await setSetting(sql, actor, AGENT_SETTINGS_KEY, { ...s, ...patch(s) });
  expirePublicData(STOREFRONT_TAG); // the button in the corner appears or goes
  revalidatePath("/admin/assistant");
}

/** One real question to the model. Says what is missing when it doesn't answer. */
async function tryModel(): Promise<string> {
  const line = modelLine((await headers()).get("x-vercel-oidc-token"));
  if (!line) throw new UserError("Goldie's model can't be reached from here. On Vercel, OIDC tokens must be on (project settings, Security).");
  const started = Date.now();
  try {
    const r = await askModel(line, { system: "You are Goldie, a golden balloon dog. Answer with one short, friendly sentence.", tools: [], messages: [{ role: "user", content: "Are you ready to help our visitors?" }], signal: AbortSignal.timeout(20_000), onText: () => {} });
    return `Goldie answered in ${((Date.now() - started) / 1000).toFixed(1)} seconds: “${r.content.map((b) => (b.type === "text" ? b.text : "")).join("").slice(0, 200)}”`;
  } catch (e) {
    logError("[agent] test question", e);
    throw new UserError(modelTrouble(e));
  }
}

export const testModelAction = adminAction("settings.manage", z.object({}), async () => ({ ok: true, message: await tryModel() }));

export const assistantSettingsAction = adminAction(
  "settings.manage",
  z.object({ shoppers: bool, renters: bool, dailyLimitUsd: int(1, 500) }),
  async (i, { sql, actor }) => {
    const before = await loadAgentSettings(sql);
    // Never show visitors an assistant that can't answer.
    if ((i.shoppers && !before.shoppers) || (i.renters && !before.renters)) await tryModel();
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
