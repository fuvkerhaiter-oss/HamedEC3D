/** Settings, models and limits of the assistant. Pure (unit tested); the settings live in store_settings "agent.settings". */
import { z } from "zod";

export const AGENT_SETTINGS_KEY = "agent.settings";

/** Prices are millionths of a US dollar per 1,000 tokens (December 2026). */
export interface Price {
  input: number;
  cached: number;
  output: number;
}
/** First choice, through Vercel's AI Gateway: the dearer of the two hosts we allow, so the daily limit is never too generous. */
export const MODEL = { id: "nvidia/nemotron-3.5-super-vl", trialId: "nvidia/nemotron-3.5-super-vl-120b-a12b", name: "NVIDIA Nemotron 3.5 Super", price: { input: 200, cached: 40, output: 500 } } as const;
/** Free, on the shop's own Cloudflare account (tools/cloudflare/goldie-brain.js): stops for the day instead of costing
 * money. Without its long thinking it was as right in our exam, and three to five times faster. */
export const FREE_MODEL = { id: "@cf/google/gemma-4-26b-a4b-it", name: "Google Gemma 4", url: "https://goldie-brain.devalicondo.workers.dev/v1", price: { input: 0, cached: 0, output: 0 }, extra: { chat_template_kwargs: { enable_thinking: false } } } as const;
export const modelName = (id: string): string => [MODEL, FREE_MODEL].find((m) => m.id === id)?.name ?? id;

/** One answer may take this many rounds of looking things up. */
export const MAX_STEPS = 12;
/** Then the visitor starts a new chat: long ones get slow and expensive. */
export const MAX_TURNS = 40;
export const RETENTION_DAYS = 30;

const Settings = z.object({
  shoppers: z.boolean().catch(false),
  renters: z.boolean().catch(false),
  /** Whole US dollars a day, for everyone together. */
  dailyLimitUsd: z.number().int().min(1).max(500).catch(1),
  /** What the owner taught it. */
  lessons: z.array(z.object({ q: z.string().min(3).max(300), a: z.string().min(1).max(1000) })).max(100).catch([]),
});
export type AgentSettings = z.infer<typeof Settings>;
export type Lesson = AgentSettings["lessons"][number];

export const agentSettings = (stored: unknown): AgentSettings => Settings.parse(stored && typeof stored === "object" ? stored : {});

export interface TokenUse {
  input: number;
  cached: number;
  output: number;
}

/** Cost of one reply in millionths of a dollar, rounded up. */
export const costMicros = (u: TokenUse, p: Price): number => Math.ceil((u.input * p.input + u.cached * p.cached + u.output * p.output) / 1000);

export const fmtUsd = (micros: number): string => (micros > 0 && micros < 10_000 ? "under $0.01" : `$${(micros / 1_000_000).toFixed(2)}`);
