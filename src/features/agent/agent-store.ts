"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { useCart } from "@/features/cart/cart-store";
import type { AgentCard, AgentEvent, AgentRequest, Audience } from "@/lib/agent/events";

export type Part = { kind: "text"; text: string } | { kind: "card"; card: AgentCard; choice?: "yes" | "no" };
export interface Entry {
  id: number;
  who: "you" | "assistant" | "problem";
  parts: Part[];
}

interface ChatState {
  open: boolean;
  audience: Audience;
  conversation: { id: string; secret: string } | null;
  entries: Entry[];
  busy: boolean;
  doing: string | null;
  /** What to put back in the box when a message got no answer. */
  unsent: string;
  rated: 1 | -1 | null;
  setOpen(open: boolean, audience?: Audience): void;
  send(message: string): Promise<void>;
  decide(entry: number, part: number, approve: boolean): Promise<void>;
  rate(rating: 1 | -1): void;
  restart(): void;
  stop(): void;
}

let running: AbortController | null = null;
/** Called when the assistant changed something the page shows. */
let onRefresh: () => void = () => {};
export const setRefresh = (fn: () => void) => {
  onRefresh = fn;
};

const FRESH = { conversation: null, entries: [], busy: false, doing: null, unsent: "", rated: null };

export const useAgent = create<ChatState>()(
  persist(
    (set, get) => {
      const nextId = () => (get().entries.at(-1)?.id ?? 0) + 1;
      /** Changes the assistant's entry that is being written. */
      const write = (change: (parts: Part[]) => Part[]) => set((s) => ({ entries: s.entries.map((e, i) => (i === s.entries.length - 1 && e.who === "assistant" ? { ...e, parts: change(e.parts) } : e)) }));
      const drop = (chars: number) =>
        write((parts) => {
          const out = [...parts];
          for (let left = chars; left > 0 && out.length; ) {
            const last = out.at(-1)!;
            if (last.kind !== "text") break;
            if (last.text.length > left) {
              out[out.length - 1] = { kind: "text", text: last.text.slice(0, -left) };
              break;
            }
            left -= last.text.length;
            out.pop();
          }
          return out;
        });

      const take = (e: AgentEvent) => {
        if (e.t === "start") set({ conversation: e.conversation });
        else if (e.t === "doing") set({ doing: e.label });
        else if (e.t === "text") {
          set({ doing: null });
          write((p) => (p.at(-1)?.kind === "text" ? [...p.slice(0, -1), { kind: "text", text: (p.at(-1) as { text: string }).text + e.text }] : [...p, { kind: "text", text: e.text }]));
        } else if (e.t === "rewind") drop(e.chars);
        else if (e.t === "card") {
          // A newer plan takes the place of the one before it.
          if (e.card.kind === "plan") set((s) => ({ entries: s.entries.map((x) => ({ ...x, parts: x.parts.filter((p) => !(p.kind === "card" && p.card.kind === "plan")) })) }));
          write((p) => [...p, { kind: "card", card: e.card }]);
        } else if (e.t === "add-to-cart") useCart.getState().add(e.variantId, e.quantity);
        else if (e.t === "refresh") onRefresh();
        else if (e.t === "end") {
          if (e.closed) set({ conversation: null });
        } else {
          set((s) => ({ entries: [...s.entries.filter((x) => x.who !== "assistant" || x.parts.length), { id: nextId(), who: "problem", parts: [{ kind: "text", text: e.message }] }], ...(e.closed ? { conversation: null } : {}) }));
        }
      };

      async function ask(what: Pick<AgentRequest, "message" | "decision">) {
        running?.abort();
        const ctl = (running = new AbortController());
        const { lines, market } = useCart.getState();
        const s = get();
        const body: AgentRequest = { audience: s.audience, ...(s.conversation ? { conversation: s.conversation } : {}), ...what, page: window.location.pathname, market, cart: lines.slice(0, 50) };
        set((x) => ({ busy: true, doing: "Thinking", unsent: "", entries: [...x.entries, { id: nextId(), who: "assistant", parts: [] }] }));
        let ended = false;
        try {
          const res = await fetch("/api/agent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal });
          if (!res.ok || !res.body) {
            const e = (await res.json().catch(() => ({}))) as { error?: string };
            take({ t: "error", message: e.error ?? "I can't answer right now. Please try again in a moment.", closed: false });
            ended = true;
          } else {
            const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
            let rest = "";
            for (;;) {
              const { value, done } = await reader.read();
              if (done) break;
              const rows = (rest + value).split("\n");
              rest = rows.pop()!;
              for (const row of rows) {
                if (!row) continue;
                const e = JSON.parse(row) as AgentEvent;
                if (e.t === "end" || e.t === "error") ended = true;
                take(e);
              }
            }
          }
          if (!ended) take({ t: "error", message: "The connection was lost. Please try again.", closed: false });
        } catch {
          if (!ctl.signal.aborted) take({ t: "error", message: "The connection was lost. Please try again.", closed: false });
        } finally {
          if (running === ctl) {
            running = null;
            const last = get().entries.at(-1);
            set((x) => ({ busy: false, doing: null, unsent: last?.who === "problem" ? (what.message ?? "") : "", entries: x.entries.filter((e) => e.who !== "assistant" || e.parts.length) }));
          }
        }
      }

      return {
        open: false,
        audience: "shopper",
        ...FRESH,
        setOpen: (open, audience) => set((s) => (audience && audience !== s.audience ? { open, audience, ...FRESH } : { open })),
        send: async (message) => {
          if (get().busy) return;
          set((s) => ({ entries: [...s.entries, { id: nextId(), who: "you", parts: [{ kind: "text", text: message }] }] }));
          await ask({ message });
        },
        decide: async (entry, part, approve) => {
          const p = get().entries.find((e) => e.id === entry)?.parts[part];
          if (get().busy || p?.kind !== "card" || p.card.kind !== "confirm" || p.choice) return;
          const { id } = p.card;
          set((s) => ({ entries: s.entries.map((e) => (e.id === entry ? { ...e, parts: e.parts.map((x, i) => (i === part ? { ...x, choice: approve ? ("yes" as const) : ("no" as const) } : x)) } : e)) }));
          await ask({ decision: { id, approve } });
        },
        rate: (rating) => {
          const { conversation, audience } = get();
          set({ rated: rating });
          if (conversation) void fetch("/api/agent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ audience, conversation, rating, page: "/", market: "EU", cart: [] }) }).catch(() => {});
        },
        restart: () => {
          running?.abort();
          running = null;
          set(FRESH);
        },
        stop: () => running?.abort(),
      };
    },
    // Kept for this browser tab only, so a chat survives going to another page but not closing the tab.
    { name: "wego-chat", version: 1, storage: createJSONStorage(() => sessionStorage), skipHydration: true, partialize: (s) => ({ audience: s.audience, conversation: s.conversation, entries: s.entries.slice(-60), open: s.open, rated: s.rated }) },
  ),
);
