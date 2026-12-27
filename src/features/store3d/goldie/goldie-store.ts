"use client";

/** What Goldie, the golden dog in the store, is doing and saying. The chat, the map and links send him somewhere; Goldie.tsx walks. */
import { create } from "zustand";
import { useAgent } from "@/features/agent/agent-store";
import { useRoute } from "../map/route-store";
import { useStoreUi } from "../ui-store";
import { goalFor, type Goal, type World } from "./goals";

export interface Say {
  text: string;
  price?: string | null;
  lines?: string[];
  /** What the shopper can open from here. */
  goal?: Goal;
}

interface GoldieState {
  /** Goldie is in the store. */
  on: boolean;
  /** He can answer questions (his model isn't resting). */
  talks: boolean;
  /** free: keeps the shopper company · calling: sits in front of them, ready to go · leading: walks ahead · there: sits at the goal. */
  phase: "free" | "calling" | "leading" | "there";
  /** Where to go, as text (lib/store-guide), while `calling`. */
  wanted: string | null;
  /** Its name, for the start screen. */
  wantedTitle: string | null;
  goal: Goal | null;
  say: Say | null;
  /** Sends Goldie somewhere; he sets off as soon as the shopper is walking. */
  ask: (to: string) => void;
  /** The shopper is walking: work out the way and go. */
  begin: () => void;
  arrived: () => void;
  stop: () => void;
  tell: (say: Say | null) => void;
}

/** The store as it is now (shelves, shops, prices); set by StoreExperience. */
let world: (() => World) | null = null;
export const setWorld = (w: (() => World) | null) => {
  world = w;
};

export const useGoldie = create<GoldieState>()((set, get) => ({
  on: false,
  talks: false,
  phase: "free",
  wanted: null,
  wantedTitle: null,
  goal: null,
  say: null,
  ask: (to) => {
    useRoute.getState().clear();
    const title = world ? goalFor(to, world()) : null;
    if (typeof title === "string") return set({ phase: "free", wanted: null, goal: null, say: { text: title } });
    set({ phase: "calling", wanted: to, wantedTitle: title?.title ?? null, goal: null, say: { text: title ? `Come with me, I'll take you to “${title.title}”!` : "Come with me!" } });
  },
  begin: () => {
    const { wanted } = get();
    if (!wanted || !world) return;
    const goal = goalFor(wanted, world());
    if (typeof goal === "string") return set({ phase: "free", wanted: null, say: { text: goal } });
    const way = useRoute.getState().pin(goal.place, () => get().arrived());
    if (!way) return set({ phase: "free", wanted: null, say: { text: "I can't find a way there from here. Try the mall map: press N." } });
    set({ phase: "leading", wanted: null, goal, say: { text: `Follow me to “${goal.title}”!` } });
  },
  arrived: () => {
    const { goal } = get();
    if (goal) set({ phase: "there", say: { text: goal.action?.kind === "shop" ? `Here we are: ${goal.title}` : goal.title, price: goal.price, lines: goal.lines, goal } });
  },
  stop: () => {
    if (get().phase === "leading") useRoute.getState().clear();
    set({ phase: "free", wanted: null, goal: null, say: null });
  },
  tell: (say) => {
    if (say?.text !== get().say?.text) set({ say });
  },
}));

export const RESTING = "I've talked so much today that my voice rests until tomorrow. Pick a place on the map and I'll walk you there!";

/** Opens the chat from inside the store. */
export function talkToGoldie(): void {
  if (!useGoldie.getState().talks) return useGoldie.getState().tell({ text: RESTING });
  useAgent.getState().setOpen(true, "shopper");
  useStoreUi.getState().releaseLock();
}

/** What the shopper can open where Goldie brought them (key E without aiming, or the button on a phone). */
export function openGoal(): boolean {
  const { phase, goal } = useGoldie.getState();
  if (phase !== "there" || !goal?.action) return false;
  const ui = useStoreUi.getState();
  if (goal.action.kind === "product") ui.openProduct(goal.action.productId);
  else if (goal.action.kind === "tenantProduct") ui.openTenantProductPanel({ shopId: goal.action.shopId, productId: goal.action.productId });
  else ui.openShop(goal.action.shopId);
  ui.releaseLock();
  return true;
}
