/**
 * Can Goldie's model answer at all? When its host turns everyone away (no payment card, credit used up, website not
 * recognised), a chat button would only disappoint people. Then Goldie hides, tells the owner why, and comes back as
 * soon as a test question works again: from Admin → AI assistant, or in the nightly job. The owner's switches stay.
 */
import { getSetting } from "../admin/services/settings";
import { notify } from "../admin/services/notifications";
import type { Db } from "../db/client";
import { logError } from "../log";
import { modelName } from "./config";
import { askModel, type ModelError, type ModelLine, modelTrouble, nextMidnight, turnedAway, usedUpToday, wakeAll } from "./model";

const KEY = "agent.paused";

/** Why Goldie is hidden, in words for the owner; null = it isn't. */
export async function pauseReason(db: Db): Promise<string | null> {
  const v = (await getSetting(db, KEY)) as { reason?: string; until?: number | null } | null;
  // Until midnight, when only the free part of the day is used up: then it ends by itself.
  return v?.reason && (!v.until || v.until > Date.now()) ? v.reason : null;
}

export async function pause(db: Db, e: ModelError): Promise<void> {
  const reason = modelTrouble(e);
  const already = await pauseReason(db);
  await db`insert into public.store_settings (key, value) values (${KEY}, ${db.json({ reason, until: usedUpToday(e) ? nextMidnight() : null })}) on conflict (key) do update set value = excluded.value`;
  if (!already) await notify(db, { kind: "assistant_paused", severity: "warning", title: "Goldie is hidden: its model doesn't answer", body: reason, link: "/admin/assistant" });
}

/** One real question. True + what it said, or what the owner should do. A good answer ends the pause. */
export async function tryModel(db: Db, lines: readonly ModelLine[]): Promise<{ ok: boolean; message: string; back: boolean }> {
  if (!lines.length) return { ok: false, message: "Goldie's model can't be reached from here. On Vercel, OIDC tokens must be on (project settings, Security).", back: false };
  const started = Date.now();
  wakeAll();
  try {
    const r = await askModel(lines, { system: "You are Goldie, a golden balloon dog. Answer with one short, friendly sentence.", tools: [], messages: [{ role: "user", content: "Are you ready to help our visitors?" }], signal: AbortSignal.timeout(20_000), onText: () => {} });
    const back = await db`delete from public.store_settings where key = ${KEY} returning key`;
    const said = r.content.map((b) => (b.type === "text" ? b.text : "")).join("").slice(0, 200);
    return { ok: true, message: `Goldie answered in ${((Date.now() - started) / 1000).toFixed(1)} seconds (${modelName(r.model)}): “${said}”`, back: back.length > 0 };
  } catch (e) {
    logError("[agent] test question", e);
    if (turnedAway(e)) await pause(db, e);
    return { ok: false, message: modelTrouble(e), back: false };
  }
}
