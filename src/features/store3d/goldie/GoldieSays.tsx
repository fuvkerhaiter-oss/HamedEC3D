"use client";

/**
 * Goldie's speech bubble. It pops out of the 3D dog's head and goes with him (Goldie.tsx moves it): a short word on the
 * way, everything about the thing where he stopped, and the assistant's own answer while the shopper chats in the store.
 */
import { Hand, MessageCircle } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { useAgent } from "@/features/agent/agent-store";
import { useStoreUi } from "../ui-store";
import { bubble } from "./bubble";
import { openGoal, type Say, talkToGoldie, useGoldie } from "./goldie-store";

const Key = ({ children }: { children: string }) => <kbd className="rounded-md bg-ink px-1.5 py-0.5 font-mono text-xs font-semibold text-white">{children}</kbd>;
/** Plain words for the bubble: no stars, no links, not too much at once. */
function spoken(text: string, max = 190): string {
  const t = text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*_#`]/g, "").replace(/\s*\n+\s*(?:[-•]\s*)?/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return end > 60 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

export function GoldieSays() {
  const own = useGoldie((s) => s.say);
  const phase = useGoldie((s) => s.phase);
  const touch = useStoreUi((s) => s.touchMode);
  const locked = useStoreUi((s) => s.locked);
  const chatting = useAgent((s) => s.open);
  const doing = useAgent((s) => (s.busy ? (s.doing ?? "") : null));
  const answer = useAgent((s) => {
    const last = s.entries.at(-1);
    return last?.who === "assistant" ? last.parts.map((p) => (p.kind === "text" ? p.text : "")).join(" ").trim() : "";
  });
  let say: Say | null = locked ? own : null;
  if (!locked && chatting && !touch) say = doing !== null && !answer ? { text: `${doing}…` } : answer ? { text: spoken(answer) } : { text: "I'm all ears! What are you looking for?" };
  return say ? <Bubble say={say} there={locked && phase === "there"} touch={touch} /> : null;
}

function Bubble({ say, there, touch }: { say: Say; there: boolean; touch: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const measure = () => {
      bubble.w = el.offsetWidth;
      bubble.h = el.offsetHeight;
    };
    bubble.el = el;
    bubble.fresh = true;
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => {
      watch.disconnect();
      bubble.el = null;
    };
  }, []);
  const open = there && say.goal?.action;
  const see = open ? (open.kind === "shop" ? "See the shop" : "Look closer and buy") : null;
  return (
    // Hidden until Goldie.tsx has put it at his head for the first time.
    <div ref={ref} role="status" aria-live="polite" data-side="down" style={{ visibility: "hidden" }} className={`vsw-goldie-says pointer-events-none fixed left-0 top-0 z-20 will-change-transform ${touch ? "max-w-[min(19rem,72vw)]" : "max-w-[22rem]"}`}>
      <div key={say.text} className="vsw-goldie-bubble rounded-[1.25rem] bg-white px-4 py-3 text-ink shadow-[0_18px_50px_-12px_rgb(13_15_14/0.55)] ring-[3px] ring-amber">
        <p className={`text-pretty font-semibold leading-snug ${say.price ? "text-lg" : "text-base"}`}>{say.text}</p>
        {say.price && <p className="font-display text-2xl font-extrabold leading-tight text-brand">{say.price}</p>}
        {say.lines && <ul className="mt-1 space-y-1 text-sm leading-snug text-ink-soft">{say.lines.map((l, i) => <li key={l} className={touch ? `line-clamp-2 ${i > 1 ? "short:hidden" : ""}` : "line-clamp-3"}>{l}</li>)}</ul>}
        {there && (touch ? (
          <p className="pointer-events-auto mt-2.5 flex flex-wrap gap-2">
            {see && <button type="button" onClick={openGoal} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-amber px-4 text-sm font-semibold text-ink"><Hand aria-hidden className="h-4 w-4" />{see}</button>}
            <button type="button" onClick={talkToGoldie} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-sand px-4 text-sm font-semibold"><MessageCircle aria-hidden className="h-4 w-4" />Ask me</button>
          </p>
        ) : (
          <p className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm font-semibold">
            {see && <span className="flex items-center gap-1.5"><Key>E</Key>{see}</span>}
            <span className="flex items-center gap-1.5"><Key>T</Key>Ask me anything</span>
          </p>
        ))}
      </div>
      <span aria-hidden className="vsw-goldie-tail" />
    </div>
  );
}
