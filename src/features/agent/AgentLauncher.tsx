"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import type { Audience } from "@/lib/agent/events";
import { setRefresh, useAgent } from "./agent-store";
import { GoldieIcon } from "./GoldieIcon";

/** The chat window is only downloaded when someone opens it. */
const AgentPanel = dynamic(() => import("./AgentPanel").then((m) => m.AgentPanel), { ssr: false });

/** Goldie's button in the corner, and the chat window behind it. `inline`: a small button inside another bar (3D store). */
export function AgentLauncher({ audience, inline = false }: { audience: Audience; inline?: boolean }) {
  const router = useRouter();
  const open = useAgent((s) => s.open && s.audience === audience);
  const setOpen = useAgent((s) => s.setOpen);
  useEffect(() => {
    void useAgent.persist.rehydrate();
    setRefresh(() => router.refresh());
  }, [router]);
  return (
    <>
      {(inline || !open) && (
        <button
          type="button"
          id="agent-launcher"
          onClick={() => setOpen(!open, audience)}
          aria-expanded={open}
          aria-label="Ask Goldie, our AI assistant"
          className={
            inline
              ? "flex h-11 shrink-0 items-center gap-2 rounded-full bg-ink/80 p-1 text-sm font-semibold text-white backdrop-blur transition hover:bg-ink 2xl:pr-4"
              : "group fixed bottom-4 right-4 z-50 flex items-center gap-2.5 rounded-full bg-ink py-1.5 pl-1.5 pr-5 text-sm font-semibold text-white shadow-[0_12px_32px_-8px_rgb(13_15_14/0.55)] transition hover:-translate-y-0.5 hover:bg-brand print:hidden"
          }
          style={inline ? undefined : { marginBottom: "env(safe-area-inset-bottom, 0px)", marginRight: "env(safe-area-inset-right, 0px)" }}
        >
          <GoldieIcon size={inline ? 36 : 46} className="rounded-full transition-transform duration-300 group-hover:rotate-[-8deg] group-hover:scale-110" />
          <span className={inline ? "hidden 2xl:inline" : undefined}>Ask Goldie</span>
        </button>
      )}
      {open && <AgentPanel />}
    </>
  );
}
