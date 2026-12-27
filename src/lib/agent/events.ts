/** What travels between the assistant (server) and the chat window (browser): one JSON object per line. */
import type { MarketId } from "../markets";
import type { Chart } from "./chart";

/** owner: a signed-in admin, inside the admin area. */
export type Audience = "shopper" | "renter" | "owner";

export interface ProductCard {
  slug: string;
  name: string;
  imageUrl: string | null;
  /** "€24.90" or "from €24.90". */
  price: string | null;
  soldOut: boolean;
  /** Set when there is exactly one choice: it can go into the cart from the card. */
  variantId: string | null;
  /** It stands on a shelf of the 3D store: Goldie can walk them there. */
  inStore: boolean;
}

/** Things the assistant shows besides text. */
export type AgentCard =
  | { kind: "products"; items: ProductCard[] }
  /** Goldie, the dog in the 3D store, walks ahead of them (`to`: lib/store-guide). */
  | { kind: "guide"; to: string; title: string }
  | { kind: "links"; items: { label: string; href: string }[] }
  /** The person proves an order is theirs in this form; nothing typed there goes through the assistant. */
  | { kind: "order-lookup"; target: "order" | "withdraw" }
  | { kind: "confirm"; id: string; title: string; lines: string[]; button: string }
  | { kind: "cart"; name: string; quantity: number }
  | { kind: "chart"; chart: Chart }
  /** Pages on the internet it has read. */
  | { kind: "sources"; items: { title: string; site: string; url: string }[] }
  /** A newer plan replaces the one on screen. */
  | { kind: "plan"; steps: { text: string; state: "todo" | "doing" | "done" | "waiting" }[] };

export type AgentEvent =
  | { t: "start"; conversation: { id: string; secret: string } }
  /** What it is doing right now, e.g. "Looking through our products". */
  | { t: "doing"; label: string }
  | { t: "text"; text: string }
  /** The words since the last card or step are written again (a dropped connection). */
  | { t: "rewind"; chars: number }
  | { t: "card"; card: AgentCard }
  /** Done in the browser: the cart lives there. */
  | { t: "add-to-cart"; variantId: string; quantity: number }
  | { t: "refresh" }
  | { t: "end"; closed: boolean }
  | { t: "error"; message: string; closed: boolean };

export interface AgentRequest {
  audience: Audience;
  conversation?: { id: string; secret: string };
  message?: string;
  /** The person pressed a button on a "confirm" card. */
  decision?: { id: string; approve: boolean };
  page: string;
  market: MarketId;
  cart: { variantId: string; quantity: number }[];
}

export const MAX_MESSAGE = 2000;
