"use client";

import { MessageCircle } from "lucide-react";
import { useAgent } from "@/features/agent/agent-store";

/** Questions people really have. One tap opens the chat (AgentLauncher, same page) and asks it. */
const QUESTIONS = ["A bed for an old dog", "Toys for a bored cat", "Something under 20 euros"];

export function AskGoldie() {
  const setOpen = useAgent((s) => s.setOpen);
  const send = useAgent((s) => s.send);
  const busy = useAgent((s) => s.busy);
  return (
    <ul className="mt-5 flex flex-wrap gap-2.5">
      {QUESTIONS.map((q) => (
        <li key={q}>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setOpen(true, "shopper");
              void send(q);
            }}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-4 font-semibold text-ink transition hover:bg-amber disabled:opacity-60"
          >
            <MessageCircle aria-hidden className="size-4 text-brand-light" strokeWidth={2.4} />
            {q}
          </button>
        </li>
      ))}
    </ul>
  );
}
