/**
 * What a tool of the assistant looks like. The model only chooses a tool and fills in its input; who is asking comes
 * from the session (never from the model), so it can't reach anyone else's data whatever it is told.
 */
import { z } from "zod";
import type { Db } from "../db/client";
import type { CartLineInput } from "../cart/pricing";
import type { MarketId } from "../markets";
import type { LeaseRow } from "../rentals/service";
import type { TenantRow } from "../tenants/service";
import type { AgentCard, AgentEvent, Audience, ProductCard } from "./events";

export interface ToolContext {
  db: Db;
  now: Date;
  siteUrl: string;
  visitor: string;
  audience: Audience;
  conversationId: string;
  /** Signed in with a confirmed email address, or null. */
  user: { id: string; email: string } | null;
  /** Renter dashboard only. */
  shop: { tenant: TenantRow; leases: LeaseRow[] } | null;
  /** Admin area only: what this admin may see. */
  admin?: { permissions: ReadonlySet<string> } | null;
  market: MarketId;
  cart: CartLineInput[];
  /** Products it looked up in this answer: one it names gets its card, with the way into the 3D store, even if it forgot to show it. */
  found: Map<string, ProductCard>;
  /** Everything it had in front of it so far in this chat (set by the brain). */
  sources?: () => string[];
  show(card: AgentCard): void;
  emit(event: AgentEvent): void;
}

/** What the person sees before they press the button. */
export interface Proposal {
  title: string;
  lines: string[];
  button: string;
}

export interface AgentTool {
  name: string;
  description: string;
  input: z.ZodType;
  /** Shown while it works. */
  doing: string;
  /** Often enough in one answer: a model that goes round in circles is stopped. */
  atMost?: number;
  /** Checks the input and describes the change; null = harmless, do it right away. */
  confirm?: (input: never, ctx: ToolContext) => Promise<Proposal | null>;
  run: (input: never, ctx: ToolContext) => Promise<unknown>;
}

export function defineTool<S extends z.ZodType>(t: {
  name: string;
  description: string;
  input: S;
  doing: string;
  atMost?: number;
  confirm?: (input: z.infer<S>, ctx: ToolContext) => Promise<Proposal | null>;
  run: (input: z.infer<S>, ctx: ToolContext) => Promise<unknown>;
}): AgentTool {
  return t as unknown as AgentTool;
}

/** A problem the model can explain or work around ("That product no longer exists."). */
export class ToolProblem extends Error {
  override name = "ToolProblem";
}

export interface ToolDefinition {
  name: string;
  description: string;
  input_schema: { type: "object"; [k: string]: unknown };
}

export const toolDefinitions = (tools: readonly AgentTool[]): ToolDefinition[] =>
  tools.map((t) => {
    const schema = z.toJSONSchema(t.input, { io: "input" }) as Record<string, unknown>;
    delete schema.$schema;
    return { name: t.name, description: t.description, input_schema: { ...schema, type: "object" } };
  });

const MAX_RESULT = 14_000;
/** Tool result as text for the model. Too long = said so, instead of cut in silence. */
export function resultText(v: unknown): string {
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length <= MAX_RESULT ? s : `${s.slice(0, MAX_RESULT)}\n[Cut here: ask for something narrower to see the rest.]`;
}
