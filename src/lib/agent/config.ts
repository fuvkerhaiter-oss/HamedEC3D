/** Settings, models and limits of the assistant. Pure (unit tested); the settings live in store_settings "agent.settings". */
import { z } from "zod";

export const AGENT_SETTINGS_KEY = "agent.settings";

/** Millionths of a US dollar per 1,000 tokens (Anthropic's list prices of December 2026; a cache write costs 1.25 × input). */
export const MODELS = {
  "claude-opus-5-6": { name: "Claude Opus 5.6", note: "Smartest", input: 4000, output: 20000, cacheRead: 200, cacheWrite: 5000 },
  "claude-sonnet-5-6": { name: "Claude Sonnet 5.6", note: "Half the price", input: 2000, output: 10000, cacheRead: 100, cacheWrite: 2500 },
} as const;
export type ModelId = keyof typeof MODELS;
export const DEFAULT_MODEL: ModelId = "claude-opus-5-6";

/** One answer may take this many rounds of looking things up. */
export const MAX_STEPS = 12;
/** Then the visitor starts a new chat: long ones get slow and expensive. */
export const MAX_TURNS = 40;
export const RETENTION_DAYS = 30;

const Settings = z.object({
  shoppers: z.boolean().catch(false),
  renters: z.boolean().catch(false),
  model: z.enum(Object.keys(MODELS) as [ModelId, ...ModelId[]]).catch(DEFAULT_MODEL),
  /** Whole US dollars a day, for everyone together. */
  dailyLimitUsd: z.number().int().min(1).max(500).catch(5),
  /** What the owner taught it. */
  lessons: z.array(z.object({ q: z.string().min(3).max(300), a: z.string().min(1).max(1000) })).max(100).catch([]),
});
export type AgentSettings = z.infer<typeof Settings>;
export type Lesson = AgentSettings["lessons"][number];

export const agentSettings = (stored: unknown): AgentSettings => Settings.parse(stored && typeof stored === "object" ? stored : {});

export interface TokenUse {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
}

/** Cost of one reply in millionths of a dollar, rounded up. */
export function costMicros(model: string, u: TokenUse): number {
  const p = MODELS[model as ModelId] ?? MODELS[DEFAULT_MODEL];
  const nano = (u.input_tokens ?? 0) * p.input + (u.output_tokens ?? 0) * p.output + (u.cache_read_input_tokens ?? 0) * p.cacheRead + (u.cache_creation_input_tokens ?? 0) * p.cacheWrite;
  return Math.ceil(nano / 1000);
}

export const fmtUsd = (micros: number): string => (micros > 0 && micros < 10_000 ? "under $0.01" : `$${(micros / 1_000_000).toFixed(2)}`);

export const agentKeyReady = (env: Partial<NodeJS.ProcessEnv> = process.env): boolean => (env.ANTHROPIC_API_KEY ?? "").trim().length > 20;
