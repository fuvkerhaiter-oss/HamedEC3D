/**
 * Can Goldie's model answer at all? When its host turns everyone away (no payment card, credit used up, website not
 * recognised), a chat button would only disappoint people. Then Goldie hides, tells the owner why, and comes back as
 * soon as a test question works again: from Admin → AI assistant, or in the nightly job. The owner's switches stay.
 */
import { getSetting } from "../admin/services/settings";
import { notify } from "../admin/services/notifications";
import type { Db } from "../db/client";
import { logError } from "../log";
import { askModel, ModelError, type ModelLine, modelTrouble } from "./model";

const KEY = "agent.paused";

/** Why Goldie is hidden, in words for the owner; null = it isn't. */
export async function pauseReason(db: Db): Promise<string | null> {
  const v = await getSetting(db, KEY);
  return typeof v === "string" ? v : null;
}

/** Refused for everyone, not just busy or a broken line. */
export const turnedAway = (e: unknown): e is ModelError => e instanceof ModelError && [401, 402, 403].includes(e.status);

export async function pause(db: Db, e: ModelError): Promise<void> {
  const reason = modelTrouble(e);
  const [first] = await db`insert into public.store_settings (key, value) values (${KEY}, ${db.json(reason)}) on conflict (key) do nothing returning key`;
  if (first) await notify(db, { kind: "assistant_paused", severity: "warning", title: "Goldie is hidden: its model doesn't answer", body: reason, link: "/admin/assistant" });
}

/** One real question. True + what it said, or what the owner should do. A good answer ends the pause. */
export async function tryModel(db: Db, line: ModelLine | null): Promise<{ ok: boolean; message: string; back: boolean }> {
  if (!line) return { ok: false, message: "Goldie's model can't be reached from here. On Vercel, OIDC tokens must be on (project settings, Security).", back: false };
  const started = Date.now();
  try {
    const r = await askModel(line, { system: "You are Goldie, a golden balloon dog. Answer with one short, friendly sentence.", tools: [], messages: [{ role: "user", content: "Are you ready to help our visitors?" }], signal: AbortSignal.timeout(20_000), onText: () => {} });
    const back = await db`delete from public.store_settings where key = ${KEY} returning key`;
    const said = r.content.map((b) => (b.type === "text" ? b.text : "")).join("").slice(0, 200);
    return { ok: true, message: `Goldie answered in ${((Date.now() - started) / 1000).toFixed(1)} seconds: “${said}”`, back: back.length > 0 };
  } catch (e) {
    logError("[agent] test question", e);
    if (turnedAway(e)) await pause(db, e);
    return { ok: false, message: modelTrouble(e), back: false };
  }
}
