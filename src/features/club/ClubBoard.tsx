"use client";

/**
 * The rewards club, the same everywhere (club page, account, 3D store panel): join, points and level, vouchers, member
 * deals, giveaways and events, discoveries. `compact` leaves out the history and the "leave" button.
 */
import { CalendarDays, Check, Compass, Copy, Crown, Gift, Sparkles, Tag, Ticket } from "lucide-react";
import Link from "@/components/SmartLink";
import { useEffect, useState } from "react";
import { useAuthStore } from "@/features/auth/auth-store";
import { useCart } from "@/features/cart/cart-store";
import { bonusText, QUEST_IDS, QUESTS } from "@/lib/club/program";
import type { ClubCode, ClubData, ClubStatus, PublicEvent } from "@/lib/club/types";
import { findPiece, nextPieces, pointsFor, type Slot } from "@/lib/club/wardrobe";
import { useClub } from "./club-store";
import { cash, countryName, day, eventWhen, offText, termsText } from "./format";

const CARD = "rounded-2xl bg-white p-5 ring-1 ring-line sm:p-6";

/** `onWardrobe`: inside the store the fitting room opens right there instead of through a link. */
export function ClubBoard({ initial, compact = false, onWardrobe }: { initial?: ClubData; compact?: boolean; onWardrobe?: (tab?: "champions") => void }) {
  const data = useClub((s) => s.data) ?? initial ?? null;
  const loading = useClub((s) => s.loading);
  const error = useClub((s) => s.error);
  const message = useClub((s) => s.message);
  const user = useAuthStore((s) => s.user);

  // Fresh numbers on opening, and again when the shopper signs in or out.
  useEffect(() => {
    void useClub.getState().load();
  }, [user?.id]);

  if (!data) return <div className={`${CARD} min-h-48 text-sm text-ink-soft`} aria-busy={loading}>{error ?? "Loading the club…"}</div>;
  const { status, program } = data;

  return (
    <div className="space-y-5 text-ink">
      <div aria-live="polite" className="empty:hidden">
        {message && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">{message}</p>}
        {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      </div>

      {program.notice && <p className="rounded-2xl bg-amber/25 px-5 py-4 text-sm leading-relaxed">{program.notice}</p>}
      {!program.enabled && <p className={`${CARD} text-sm text-ink-soft`}>The club is taking a break. {status ? "Your points and vouchers are kept." : "Please come back later."}</p>}
      {status ? <Level status={status} data={data} /> : program.enabled && <Join data={data} />}

      {status && <Vouchers status={status} data={data} />}
      {program.enabled && <Wardrobe status={status} program={program} onOpen={onWardrobe} />}
      <Deals deals={data.deals} member={!!status} levels={program.levels.map((l) => l.name)} />
      <Events events={data.events} status={status} />
      {program.enabled && program.questPoints > 0 && <Quests done={status?.quests ?? []} points={program.questPoints} program={program} member={!!status} compact={compact} />}
      {status && !compact && <History status={status} />}
    </div>
  );
}

function Title({ icon: Icon, children }: { icon: typeof Gift; children: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-2.5 font-display text-xl">
      <Icon aria-hidden className="h-5 w-5 text-brand" strokeWidth={2} /> {children}
    </h2>
  );
}

/** Clothes and dances for the character in the 3D store: what opens next, and the champions' stage. */
function Wardrobe({ status, program, onOpen }: { status: ClubStatus | null; program: ClubData["program"]; onOpen?: (tab?: "champions") => void }) {
  const next = nextPieces(status?.earned ?? 0, program);
  const at = (slot: Slot, id: string) => pointsFor(findPiece(slot, id)!, program).toLocaleString("en");
  const button = "inline-flex min-h-11 items-center rounded-full px-5 text-sm font-semibold transition";
  return (
    <section className={CARD}>
      <Title icon={Crown}>Your character</Title>
      <p className="mt-2 text-sm leading-relaxed text-ink-soft">
        {status ? "The points you earn open clothes, costumes and dances for your character in the 3D store. Spending points never takes them away." : "Members open clothes, costumes and dances for their character in the 3D store with the points they earn."}
      </p>
      {!status ? (
        <p className="mt-3 text-sm">
          <b className="font-semibold">{at("outfit", "explorer")} points</b> open the explorer outfit, <b className="font-semibold">{at("hat", "crown")}</b> the royal costume with its crown.
        </p>
      ) : next ? (
        <p className="mt-3 text-sm">
          <b className="font-semibold">{next.missing.toLocaleString("en")} more points</b> open {next.pieces.map((p) => p.name).join(", ")}.
        </p>
      ) : <p className="mt-3 text-sm font-semibold">Everything in the wardrobe is yours.</p>}
      {status?.stage && <p className="mt-1 text-sm">On the champions&apos; stage as <b className="font-semibold">{status.stage.name}</b>{status.stage.hidden ? " (taken down by the shop)" : ""}.</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {onOpen ? (
          <>
            <button type="button" onClick={() => onOpen()} className={`${button} bg-ink text-white hover:bg-brand`}>Open the fitting room</button>
            <button type="button" onClick={() => onOpen("champions")} className={`${button} ring-1 ring-line hover:bg-sand`}>Champions&apos; stage</button>
          </>
        ) : (
          <>
            <Link href="/store?wardrobe=1" className={`${button} bg-ink text-white hover:bg-brand`}>Open the fitting room</Link>
            <Link href="/store?wardrobe=champions" className={`${button} ring-1 ring-line hover:bg-sand`}>Champions&apos; stage</Link>
          </>
        )}
      </div>
    </section>
  );
}

function Join({ data }: { data: ClubData }) {
  const { act, busy } = useClub();
  const [accept, setAccept] = useState(false);
  const p = data.program;
  return (
    <section className={CARD}>
      <Title icon={Sparkles}>Join the club</Title>
      <p className="mt-2 text-sm leading-relaxed text-ink-soft">
        Free. {p.welcomePoints > 0 && `You start with ${p.welcomePoints} points, then `}{p.welcomePoints > 0 ? "earn" : "Earn"} {p.pointsPerUnit === 1 ? "a point" : `${p.pointsPerUnit} points`} for every euro or dollar you spend on products while signed in.
      </p>
      {data.signedIn ? (
        <form
          className="mt-4 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void act({ do: "join", accept: true }, "join");
          }}
        >
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" required checked={accept} onChange={(e) => setAccept(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-ink" />
            <span>I accept the <Link href="/club#rules" target="_blank" className="underline underline-offset-2">club rules</Link>.</span>
          </label>
          <button type="submit" disabled={busy !== null} className="btn-yellow px-6 py-3 text-sm">{busy === "join" ? "Joining…" : "Join for free"}</button>
        </form>
      ) : (
        <button type="button" onClick={() => useAuthStore.getState().openAuth("welcome")} className="btn-yellow mt-4 px-6 py-3 text-sm">Sign in to join</button>
      )}
    </section>
  );
}

function Level({ status: s, data }: { status: ClubStatus; data: ClubData }) {
  return (
    <section className="overflow-hidden rounded-2xl bg-brand-deep p-5 text-white sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <p className="text-sm text-white/75">Level {s.level} of {data.program.levels.length}</p>
          <p className="font-display text-3xl">{s.name}</p>
        </div>
        <div className="text-right">
          <p className="font-display text-4xl tabular-nums text-amber">{s.available.toLocaleString("en")}</p>
          <p className="text-sm text-white/75">points to spend</p>
        </div>
      </div>
      <div className="mt-5 h-2.5 overflow-hidden rounded-full bg-white/15" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={s.percent} aria-label="Progress to the next level">
        <div className="h-full rounded-full bg-amber transition-[width] duration-700" style={{ width: `${s.percent}%` }} />
      </div>
      <p className="mt-3 text-sm text-white/85">
        {s.next ? `${s.next.missing.toLocaleString("en")} more points to reach ${s.next.name}.` : "You're at the top level."}
        {s.bonusBps > 10_000 && ` Your orders earn ${bonusText(s.bonusBps)} points.`}
      </p>
      {s.pending > 0 && <p className="mt-1 text-sm text-white/75">{s.pending.toLocaleString("en")} more points are on the way. Points from an order can be spent {data.program.holdDays} days after you pay.</p>}
    </section>
  );
}

function CodeTicket({ code }: { code: ClubCode }) {
  const [copied, setCopied] = useState(false);
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-ink/25 bg-cream px-4 py-3">
      <div className="min-w-0">
        <p className="font-semibold">{offText(code)}{code.headline && code.headline !== "Club voucher" ? ` · ${code.headline}` : ""}</p>
        <p className="text-xs text-ink-soft">{termsText(code)}</p>
      </div>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard?.writeText(code.code).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          });
        }}
        aria-label={`Copy the code ${code.code}`}
        className="flex min-h-11 items-center gap-2 rounded-full bg-ink px-4 font-mono text-sm text-white transition hover:bg-brand"
      >
        {code.code} {copied ? <Check aria-hidden className="h-4 w-4 text-amber" /> : <Copy aria-hidden className="h-4 w-4" />}
      </button>
    </li>
  );
}

function Vouchers({ status, data }: { status: ClubStatus; data: ClubData }) {
  const { act, busy } = useClub();
  const market = useCart((s) => s.market);
  const currency = market === "US" ? "USD" : "EUR";
  return (
    <section className={CARD}>
      <Title icon={Ticket}>Your vouchers</Title>
      {status.vouchers.length > 0 ? (
        <ul className="mt-4 space-y-2">{status.vouchers.map((v) => <CodeTicket key={v.code} code={v} />)}</ul>
      ) : (
        <p className="mt-2 text-sm text-ink-soft">None yet. Trade your points for one below, then type its code at checkout.</p>
      )}
      {data.program.enabled && data.program.rewards.length > 0 && (
        <ul className="mt-4 grid gap-3 sm:grid-cols-3">
          {data.program.rewards.map((r) => {
            const short = r.points - status.available;
            return (
              <li key={r.id} className="flex flex-col rounded-xl bg-sand p-4">
                <p className="font-display text-2xl">{cash(r.amount, currency)} off</p>
                <p className="mt-0.5 text-xs text-ink-soft">on orders from {cash(r.minOrder, currency)}</p>
                <button
                  type="button"
                  disabled={short > 0 || busy !== null}
                  onClick={() => void act({ do: "redeem", reward: r.id, currency }, `redeem:${r.id}`)}
                  className="mt-4 min-h-11 rounded-full bg-ink px-4 text-sm font-semibold text-white transition hover:bg-brand disabled:bg-ink/10 disabled:text-ink-soft"
                >
                  {busy === `redeem:${r.id}` ? "Working…" : short > 0 ? `${short} points to go` : `Use ${r.points} points`}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Deals({ deals, member, levels }: { deals: ClubCode[]; member: boolean; levels: string[] }) {
  if (!deals.length) return null;
  return (
    <section className={CARD}>
      <Title icon={Tag}>Deals</Title>
      <ul className="mt-4 space-y-2">
        {deals.map((d, i) =>
          d.code ? (
            <CodeTicket key={d.code} code={d} />
          ) : (
            <li key={`locked-${i}`} className="rounded-xl border border-dashed border-ink/25 bg-cream px-4 py-3">
              <p className="font-semibold">{offText(d)}{d.headline && ` · ${d.headline}`}</p>
              <p className="text-xs text-ink-soft">
                {termsText(d) && `${termsText(d)} · `}{member ? `opens at level ${d.minLevel} (${levels[(d.minLevel ?? 1) - 1] ?? ""})` : (d.minLevel ?? 1) > 1 ? `for members from level ${d.minLevel}` : "for club members"}
              </p>
            </li>
          ),
        )}
      </ul>
    </section>
  );
}

function Events({ events, status }: { events: PublicEvent[]; status: ClubStatus | null }) {
  if (!events.length) return null;
  return (
    <section className={CARD}>
      <Title icon={CalendarDays}>Giveaways and events</Title>
      <ul className="mt-4 divide-y divide-line">{events.map((e) => <EventRow key={e.id} e={e} status={status} />)}</ul>
    </section>
  );
}

function EventRow({ e, status }: { e: PublicEvent; status: ClubStatus | null }) {
  const { act, busy } = useClub();
  const giveaway = e.kind === "giveaway";
  const low = !!e.minLevel && !!status && status.level < e.minLevel;
  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <p className="font-semibold">{e.title}</p>
      <p className="mt-0.5 text-sm text-ink-soft">{eventWhen(e)}</p>
      {e.summary && <p className="mt-2 text-sm leading-relaxed">{e.summary}</p>}
      {e.pointsBps && <p className="mt-2 text-sm">Orders paid while it runs earn {bonusText(e.pointsBps)} points.</p>}
      {giveaway && <p className="mt-2 text-sm">Prize: <b>{e.prize}</b>{e.winners && e.winners > 1 ? ` (${e.winners} winners)` : ""}</p>}
      {giveaway && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer py-1 underline underline-offset-2">Rules</summary>
          <p className="mt-2 text-ink-soft">Open to people living in: {e.countries.map(countryName).join(", ")}.</p>
          <p className="mt-2 whitespace-pre-line leading-relaxed text-ink-soft">{e.rules}</p>
        </details>
      )}
      {e.won ? (
        <p className="mt-3 rounded-xl bg-amber/25 px-4 py-3 text-sm font-semibold">You won! Check your email: we need your answer within 14 days.</p>
      ) : giveaway && e.entered ? (
        <p className="mt-3 flex items-center gap-2 text-sm font-semibold text-emerald-800"><Check aria-hidden className="h-4 w-4" /> {e.phase === "over" ? (e.drawn ? "The draw is done. You didn't win this time." : "You're in. The draw is soon.") : "You're in. Good luck!"}</p>
      ) : giveaway && e.phase === "open" ? (
        status && !low ? (
          <form
            className="mt-3 flex flex-wrap items-end gap-3"
            onSubmit={(ev) => {
              ev.preventDefault();
              void act({ do: "enter", eventId: e.id, country: String(new FormData(ev.currentTarget).get("country")), adult: true }, `enter:${e.id}`);
            }}
          >
            <label className="text-sm">
              <span className="block text-xs text-ink-soft">I live in</span>
              <select name="country" required defaultValue="" className="mt-1 min-h-11 rounded-xl border border-line bg-white px-3">
                <option value="" disabled>Choose…</option>
                {e.countries.map((c) => <option key={c} value={c}>{countryName(c)}</option>)}
              </select>
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" required className="h-5 w-5 accent-ink" /> I&apos;m 18 or over and accept the rules</label>
            <button type="submit" disabled={busy !== null} className="btn-yellow min-h-11 px-6 text-sm">{busy === `enter:${e.id}` ? "Entering…" : "Enter for free"}</button>
          </form>
        ) : (
          <p className="mt-3 text-sm text-ink-soft">{low ? `For members from level ${e.minLevel}.` : "Join the club to enter. Entry is free and needs no purchase."}</p>
        )
      ) : null}
    </li>
  );
}

function Quests({ done, points, program, member, compact }: { done: string[]; points: number; program: ClubData["program"]; member: boolean; compact: boolean }) {
  return (
    <section className={CARD}>
      <Title icon={Compass}>Discover the mall</Title>
      <p className="mt-2 text-sm text-ink-soft">
        {member ? `Each place you find in the 3D mall gives you ${points} points, once.` : `Members get ${points} points for each place they find in the 3D mall.`}
        {program.spinMax > 0 && ` The lucky wheel gives members up to ${program.spinMax} more, once a day.`}
        {!compact && <> <Link href="/store?map=1" className="underline underline-offset-2">Open the mall map</Link></>}
      </p>
      <ul className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
        {QUEST_IDS.map((id) => {
          const ok = done.includes(id);
          return (
            <li key={id} className="flex items-center gap-3">
              <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${ok ? "bg-brand text-white" : "ring-1 ring-ink/25"}`}>{ok && <Check aria-hidden className="h-3.5 w-3.5" strokeWidth={3} />}</span>
              <span className={ok ? "text-ink-soft" : ""}>{QUESTS[id].title}{ok && <span className="sr-only"> (done)</span>}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function History({ status }: { status: ClubStatus }) {
  const { act, busy } = useClub();
  const [now] = useState(() => Date.now());
  return (
    <section className={CARD}>
      <Title icon={Gift}>Points history</Title>
      <ul className="mt-4 divide-y divide-line text-sm">
        {status.history.map((h, i) => (
          <li key={i} className="flex justify-between gap-4 py-2.5">
            <span>
              {h.note}
              <span className="block text-xs text-ink-soft">{day(h.createdAt)}{new Date(h.availableAt).getTime() > now ? ` · can be spent from ${day(h.availableAt)}` : ""}</span>
            </span>
            <span className="font-semibold tabular-nums">{h.points > 0 ? "+" : "−"}{Math.abs(h.points).toLocaleString("en")}</span>
          </li>
        ))}
      </ul>
      <button
        type="button"
        disabled={busy !== null}
        onClick={() => {
          if (window.confirm("Leave the club? Your points, history and giveaway entries are deleted, and unused vouchers stop working. This can't be undone.")) void act({ do: "leave" }, "leave");
        }}
        className="mt-4 min-h-11 text-sm text-ink-soft underline underline-offset-2 hover:text-ink"
      >
        Leave the club
      </button>
    </section>
  );
}
