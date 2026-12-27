"use client";

import { ArrowUp, ArrowUpRight, Check, Circle, CircleDot, Hourglass, PawPrint, RotateCcw, ShoppingCart, Square, ThumbsDown, ThumbsUp, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import Link from "@/components/SmartLink";
import { useCart } from "@/features/cart/cart-store";
import { MAX_MESSAGE, type AgentCard, type Audience } from "@/lib/agent/events";
import { resizedImageUrl } from "@/lib/catalog/image";
import { guideLink } from "@/lib/store-guide";
import { type Entry, useAgent } from "./agent-store";
import { ChartCard } from "./ChartCard";
import { GoldieIcon } from "./GoldieIcon";
import { PageLink } from "./PageLink";
import { useGuideHost } from "./guide-host";
import { RichText } from "./RichText";

const START: Record<Audience, { hello: string; ideas: string[] }> = {
  shopper: { hello: "Hi, I'm Goldie. I can find the right thing for your pet, fill your cart, check your order, or run ahead of you to any shelf of our 3D store.", ideas: ["Help me find something for my dog", "Where is my order?", "What does delivery cost?", "I want to return something"] },
  owner: { hello: "Hi, I'm Goldie. I read your real numbers, draw them for you, and search the internet for products and ideas that fit your customers.", ideas: ["How is my shop doing? Show me a chart", "Which product would be good for my customers?", "Where do my visitors come from?", "What do people ask that you can't answer?"] },
  renter: { hello: "Hi, I'm Goldie. I can set up your shop with you: write your products, check what's missing and explain your numbers.", ideas: ["What should I do next?", "Write a new product with me", "How is my shop doing?", "Open my shop to shoppers"] },
};

export function AgentPanel() {
  const { entries, busy, doing, audience, unsent, rated } = useAgent();
  const { setOpen, send, restart, stop, rate } = useAgent.getState();
  const [text, setText] = useState("");
  const [restored, setRestored] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  /** Follow the answer only while the reader is at the end of it. */
  const atEnd = useRef(true);
  const label = useId();

  // A message that got no answer goes back into the box, unless something new was typed.
  if (unsent !== restored) {
    setRestored(unsent);
    if (unsent && !text) setText(unsent);
  }
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) box.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      requestAnimationFrame(() => document.getElementById("agent-launcher")?.focus());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);
  useEffect(() => {
    if (atEnd.current) log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [entries, doing]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [text]);

  const submit = (message: string) => {
    const m = message.trim();
    if (!m || busy) return;
    atEnd.current = true;
    setText("");
    void send(m);
  };
  /** On a phone the chat covers the page: get out of the way when a link is used. */
  const leave = () => {
    if (window.innerWidth < 640) setOpen(false);
  };
  const { hello, ideas } = START[audience];
  const answered = !busy && entries.at(-1)?.who === "assistant";

  return (
    <section
      aria-labelledby={label}
      className="fixed inset-0 z-[65] flex flex-col bg-cream sm:inset-auto sm:bottom-4 sm:right-4 sm:h-[min(44rem,calc(100dvh-2rem))] sm:w-[25.5rem] sm:overflow-hidden sm:rounded-2xl sm:shadow-[0_28px_80px_-20px_rgb(13_15_14/0.5)] sm:ring-1 sm:ring-ink/10 motion-safe:animate-[vsw-chat-in_.28s_cubic-bezier(.2,.9,.3,1)]"
      style={{ paddingTop: "env(safe-area-inset-top, 0px)", paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      <header className="flex items-center gap-3 bg-brand-deep px-4 py-3 text-white">
        <GoldieIcon size={52} />
        <div className="min-w-0 flex-1">
          <h2 id={label} className="font-display text-xl font-extrabold leading-tight">Goldie</h2>
          <p className="text-sm text-white/75">AI assistant of WEGO SHIIIP</p>
        </div>
        {entries.length > 0 && (
          <button type="button" onClick={restart} aria-label="Start a new chat" title="New chat" className="grid h-10 w-10 place-items-center rounded-lg text-white/75 transition hover:bg-white/10 hover:text-white"><RotateCcw aria-hidden className="h-[18px] w-[18px]" /></button>
        )}
        <button type="button" onClick={() => setOpen(false)} aria-label="Close the chat" className="grid h-10 w-10 place-items-center rounded-lg text-white/75 transition hover:bg-white/10 hover:text-white"><X aria-hidden className="h-5 w-5" /></button>
      </header>

      <div
        ref={log}
        role="log"
        aria-label="Chat with Goldie"
        tabIndex={0}
        onScroll={(e) => {
          const el = e.currentTarget;
          atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        }}
        className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-5 text-[15px] leading-relaxed"
      >
        <p>{hello}</p>
        {entries.length === 0 && (
          <ul className="space-y-2">
            {ideas.map((i) => (
              <li key={i}><button type="button" onClick={() => submit(i)} className="w-full rounded-xl bg-white px-4 py-3 text-left font-semibold ring-1 ring-line transition hover:ring-ink">{i}</button></li>
            ))}
          </ul>
        )}
        {entries.map((e) => <Said key={e.id} entry={e} busy={busy} leave={leave} />)}
        {busy && doing && (
          <p role="status" className="flex items-center gap-2.5 text-sm text-ink-soft">
            <span aria-hidden className="relative flex h-2.5 w-2.5"><span className="absolute inset-0 rounded-full bg-amber motion-safe:animate-ping" /><span className="relative h-2.5 w-2.5 rounded-full bg-amber-deep" /></span>
            {doing}
          </p>
        )}
        {answered && entries.length > 1 && (
          <p className="flex items-center gap-1 text-sm text-ink-soft">
            {rated ? "Thank you, that helps." : (
              <>
                Did this help?
                <button type="button" onClick={() => rate(1)} aria-label="Yes, it helped" className="ml-1 grid h-8 w-8 place-items-center rounded-lg transition hover:bg-sand hover:text-ink"><ThumbsUp aria-hidden className="h-4 w-4" /></button>
                <button type="button" onClick={() => rate(-1)} aria-label="No, it didn't help" className="grid h-8 w-8 place-items-center rounded-lg transition hover:bg-sand hover:text-ink"><ThumbsDown aria-hidden className="h-4 w-4" /></button>
              </>
            )}
          </p>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(text);
        }}
        className="border-t border-line bg-white px-3 pb-2 pt-3"
      >
        <div className="flex items-end gap-2 rounded-2xl bg-sand/70 p-1.5 ring-1 ring-line focus-within:ring-2 focus-within:ring-brand-light">
          <textarea
            ref={box}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit(text);
              }
            }}
            dir="auto"
            rows={1}
            maxLength={MAX_MESSAGE}
            aria-label="Your message"
            placeholder="Write in your language"
            className="max-h-36 min-h-10 flex-1 resize-none bg-transparent px-2.5 py-2 text-base !outline-none placeholder:text-ink-soft/80 sm:text-[15px]"
          />
          {busy ? (
            <button type="button" onClick={stop} aria-label="Stop" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-ink text-white transition hover:bg-brand"><Square aria-hidden className="h-3.5 w-3.5 fill-current" /></button>
          ) : (
            <button type="submit" disabled={!text.trim()} aria-label="Send" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber text-ink transition hover:bg-amber-deep disabled:bg-line disabled:text-ink-soft"><ArrowUp aria-hidden className="h-5 w-5" strokeWidth={2.4} /></button>
          )}
        </div>
        <p className="px-1 pt-2 text-xs text-ink-soft">Goldie is an AI and can make mistakes. Never share passwords or card numbers. Chats are deleted after 30 days.</p>
      </form>
    </section>
  );
}

function Said({ entry, busy, leave }: { entry: Entry; busy: boolean; leave: () => void }) {
  if (entry.who === "you") return <p dir="auto" className="ml-auto w-fit max-w-[85%] whitespace-pre-line break-words rounded-2xl rounded-br-md bg-ink px-4 py-2.5 text-white">{entry.parts[0]?.kind === "text" && entry.parts[0].text}</p>;
  if (entry.who === "problem") return <p role="alert" className="rounded-xl bg-amber/20 px-4 py-3 text-sm">{entry.parts[0]?.kind === "text" && entry.parts[0].text}</p>;
  if (!entry.parts.length) return null;
  return (
    <div className="space-y-3 break-words">
      {entry.parts.map((p, i) => (p.kind === "text" ? <RichText key={i} text={p.text} onNavigate={leave} /> : <Card key={i} card={p.card} choice={p.choice} busy={busy} leave={leave} decide={(yes) => void useAgent.getState().decide(entry.id, i, yes)} />))}
    </div>
  );
}

/** Starts the walk with Goldie, the dog: right away inside the 3D store, by a link into it from everywhere else. */
function WalkThere({ to, title, leave, small = false }: { to: string; title: string; leave: () => void; small?: boolean }) {
  const go = useGuideHost((s) => s.go);
  const look = small
    ? "flex w-full items-center justify-center gap-2 rounded-lg bg-amber/25 px-3 py-2 text-sm font-semibold transition hover:bg-amber/45"
    : "flex w-full items-center gap-3 rounded-xl bg-amber p-3 text-left font-semibold transition hover:bg-amber-deep";
  const inside = small ? (
    <><PawPrint aria-hidden className="h-4 w-4" />Goldie, take me there<span className="sr-only">: {title}</span></>
  ) : (
    <>
      <GoldieIcon size={44} className="rounded-full" />
      <span className="min-w-0 flex-1"><span className="block leading-snug">Goldie, take me there</span><span className="block truncate text-sm font-normal">{title}</span></span>
      <PawPrint aria-hidden className="h-6 w-6 shrink-0" />
    </>
  );
  if (go) return <button type="button" onClick={() => go(to)} className={look}>{inside}</button>;
  return <Link href={guideLink(to)} onClick={leave} className={look}>{inside}</Link>;
}

function Card({ card, choice, busy, leave, decide }: { card: AgentCard; choice?: "yes" | "no"; busy: boolean; leave: () => void; decide: (yes: boolean) => void }) {
  switch (card.kind) {
    case "products":
      return (
        <ul className="divide-y divide-line overflow-hidden rounded-xl bg-white ring-1 ring-line">
          {card.items.map((p) => (
            <li key={p.slug} className="flex flex-wrap items-center gap-x-3 gap-y-2 p-2.5">
              <Link href={`/catalog/${p.slug}`} onClick={leave} className="flex min-w-0 flex-1 items-center gap-3">
                <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-sand text-center text-[11px] leading-tight text-ink-soft">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {p.imageUrl ? <img src={resizedImageUrl(p.imageUrl, 256)} alt="" className="h-full w-full object-cover" /> : "No photo"}
                </span>
                <span className="min-w-0"><span className="line-clamp-2 font-semibold leading-snug">{p.name}</span><span className="text-sm">{p.soldOut ? "Sold out" : (p.price ?? "")}</span></span>
              </Link>
              {p.variantId && !p.soldOut && <AddButton variantId={p.variantId} name={p.name} />}
              {p.inStore && <WalkThere to={`product:${p.slug}`} title={p.name} leave={leave} small />}
            </li>
          ))}
        </ul>
      );
    case "guide":
      return <WalkThere to={card.to} title={card.title} leave={leave} />;
    case "links":
      return (
        <ul className="flex flex-wrap gap-2">
          {card.items.map((l) => <li key={l.href}><PageLink href={l.href} onClick={leave} className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2.5 text-sm font-semibold ring-1 ring-line transition hover:ring-ink">{l.label}<ArrowUpRight aria-hidden className="h-4 w-4" /></PageLink></li>)}
        </ul>
      );
    case "cart":
      return (
        <div className="flex items-center gap-3 rounded-xl bg-white p-3 text-sm ring-1 ring-line">
          <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-amber"><ShoppingCart className="h-[18px] w-[18px]" /></span>
          <span className="min-w-0 flex-1"><b>In your cart:</b> {card.quantity} × {card.name}</span>
          <button type="button" onClick={() => { leave(); useCart.getState().setOpen(true); }} className="shrink-0 font-semibold underline underline-offset-2">See cart</button>
        </div>
      );
    case "chart":
      return <ChartCard chart={card.chart} />;
    case "sources":
      return (
        <div className="text-sm">
          <p className="text-ink-soft">I read these pages:</p>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {card.items.map((s) => <li key={s.url} className="max-w-full"><a href={s.url} title={s.title} target="_blank" rel="noopener noreferrer nofollow" className="flex min-h-8 items-center gap-1 rounded-full bg-white px-3 ring-1 ring-line transition hover:ring-ink"><span className="truncate">{s.site}</span><ArrowUpRight aria-hidden className="h-3.5 w-3.5 shrink-0" /></a></li>)}
          </ul>
        </div>
      );
    case "plan":
      return (
        <ol aria-label="Goldie's plan" className="space-y-2 rounded-xl bg-white p-4 text-sm ring-1 ring-line">
          {card.steps.map((s, i) => {
            const [Icon, tone, word] = s.state === "done" ? [Check, "text-brand-light", "Done"] : s.state === "doing" ? [CircleDot, "text-amber-deep", "Now"] : s.state === "waiting" ? [Hourglass, "text-ink", "Waiting for you"] : [Circle, "text-line", "To do"];
            return <li key={i} className={`flex items-start gap-2.5 ${s.state === "done" ? "text-ink-soft" : ""}`}><Icon aria-label={word} className={`mt-0.5 h-4 w-4 shrink-0 ${tone}`} strokeWidth={2.4} />{s.text}</li>;
          })}
        </ol>
      );
    case "confirm":
      return (
        <div className="rounded-xl bg-white p-4 ring-2 ring-ink">
          <p className="font-semibold">{card.title}</p>
          <ul className="mt-2 max-h-52 space-y-1 overflow-y-auto text-sm text-ink-soft">{card.lines.map((l, i) => <li key={i} dir="auto" className="whitespace-pre-line break-words">{l}</li>)}</ul>
          {choice ? <p className="mt-3 text-sm font-semibold">{choice === "yes" ? "You said yes." : "Not done."}</p> : (
            <div className="mt-4 flex gap-2">
              <button type="button" disabled={busy} onClick={() => decide(true)} className="btn-yellow flex-1 px-4 py-2.5 text-sm disabled:opacity-50">{card.button}</button>
              <button type="button" disabled={busy} onClick={() => decide(false)} className="btn-ghost px-4 py-2.5">Not now</button>
            </div>
          )}
        </div>
      );
    case "order-lookup":
      return <OrderLookup target={card.target} leave={leave} />;
  }
}

function AddButton({ variantId, name }: { variantId: string; name: string }) {
  const inCart = useCart((s) => s.lines.some((l) => l.variantId === variantId));
  return (
    <button type="button" onClick={() => useCart.getState().add(variantId)} aria-label={inCart ? `${name} is in your cart. Add one more` : `Add ${name} to your cart`} className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg transition ${inCart ? "bg-brand-light text-white" : "bg-amber text-ink hover:bg-amber-deep"}`}>
      {inCart ? <Check aria-hidden className="h-5 w-5" /> : <ShoppingCart aria-hidden className="h-[18px] w-[18px]" />}
    </button>
  );
}

/** Goes straight to the shop's order search: the assistant never sees what is typed here. */
function OrderLookup({ target, leave }: { target: "order" | "withdraw"; leave: () => void }) {
  const [state, setState] = useState<{ busy?: boolean; error?: string; url?: string }>({});
  async function find(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setState({ busy: true });
    try {
      const res = await fetch("/api/orders/lookup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: f.get("email"), orderNumber: f.get("orderNumber"), target }) });
      const b = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      setState(res.ok && b.url ? { url: new URL(b.url).pathname + new URL(b.url).search } : { error: b.error ?? "That didn't work. Please try again." });
    } catch {
      setState({ error: "No connection. Please try again." });
    }
  }
  if (state.url) return <Link href={state.url} onClick={leave} className="btn-yellow inline-flex px-5 py-3 text-sm">{target === "order" ? "Open my order" : "Cancel or return it"}<ArrowUpRight aria-hidden className="ml-1 h-4 w-4" /></Link>;
  return (
    <form onSubmit={find} className="space-y-3 rounded-xl bg-white p-4 ring-1 ring-line">
      <label className="block text-sm font-semibold">Email you ordered with<input name="email" type="email" required autoComplete="email" maxLength={254} className="admin-input mt-1 font-normal" /></label>
      <label className="block text-sm font-semibold">Order number<input name="orderNumber" required inputMode="numeric" pattern="#?[0-9]{1,12}" maxLength={13} className="admin-input mt-1 font-normal" /></label>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <button type="submit" disabled={state.busy} className="btn-primary w-full px-4 py-2.5">{state.busy ? "Looking…" : target === "order" ? "Find my order" : "Find the order to return"}</button>
    </form>
  );
}
