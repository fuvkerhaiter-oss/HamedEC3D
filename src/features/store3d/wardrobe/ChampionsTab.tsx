"use client";

/** The best shoppers, and the shopper's own place among them: shown only to those who ask for it, for as long as they like. */
import { useState } from "react";
import { useAuthStore } from "@/features/auth/auth-store";
import { useChampions } from "@/features/club/champions-store";
import { useClub } from "@/features/club/club-store";
import { PODIUM, STAGE_NAME_MAX, STAGE_NAME_MIN, type Look } from "@/lib/club/wardrobe";
import { useStoreUi } from "../ui-store";
import { Shot } from "./Shot";
import css from "./wardrobe.module.css";
import { wear } from "./wearing";

const MEDAL = ["#f5c02e", "#cfd5da", "#d08a4e"];

export function ChampionsTab({ look }: { look: Look }) {
  const list = useChampions((s) => s.list);
  const club = useClub((s) => s.data);
  const busy = useClub((s) => s.busy);
  const error = useClub((s) => s.error);
  const message = useClub((s) => s.message);
  const act = useClub((s) => s.act);
  const on = club?.status?.stage ?? null;
  const [name, setName] = useState<string | null>(null);
  const [agree, setAgree] = useState(false);
  const typed = name ?? on?.name ?? "";

  return (
    <div className="grid gap-8 pt-1 xl:grid-cols-[1.25fr_1fr]">
      <section aria-labelledby="champions-title">
        <h3 id="champions-title" className={`${css.title} text-2xl text-[#ffe6ae]`}>Best shoppers</h3>
        <p className="mt-1 text-sm text-[#cfe0d2]">The first {PODIUM} stand on the stage in the entrance hall, in their own clothes.</p>
        {list.length ? (
          <ol className="mt-4 space-y-2">
            {list.map((c, i) => (
              <li key={c.name} className="flex items-center gap-3 rounded-2xl bg-black/25 py-1.5 pl-2 pr-4 ring-1 ring-white/10">
                <span className={`${css.title} grid h-9 w-9 shrink-0 place-items-center rounded-full text-base text-[#22190c]`} style={{ background: MEDAL[i] ?? "#efe4c9" }}>{i + 1}</span>
                <Shot look={c.look} frame="head" className="h-14 w-12 shrink-0 object-contain" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{c.name}</span>
                  <span className="block text-xs text-[#cfe0d2]">{c.levelName}</span>
                </span>
                <span className="font-mono text-sm tabular-nums text-amber">{c.points.toLocaleString("en")}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-4 rounded-2xl bg-black/25 p-5 text-sm leading-relaxed ring-1 ring-white/10">Nobody stands there yet. The first member who steps up takes the gold place.</p>
        )}
      </section>

      <section aria-labelledby="stage-title" className="h-fit rounded-2xl bg-[#f6eedb] p-5 text-[#22190c] sm:p-6">
        <h3 id="stage-title" className={`${css.title} text-xl`}>{on ? "You're in the running" : "Step onto the stage"}</h3>
        {!club?.status ? (
          <>
            <p className="mt-2 text-sm leading-relaxed">Members of the rewards club can show their character here. The more points you earn, the higher you stand.</p>
            {club?.signedIn ? (
              <button
                type="button"
                onClick={() => {
                  useStoreUi.getState().openAvatarPicker(false);
                  useStoreUi.getState().openClub(true);
                }}
                className="btn-dark mt-4 min-h-11 rounded-full px-6 text-sm font-semibold"
              >
                Join the club
              </button>
            ) : (
              <button type="button" onClick={() => useAuthStore.getState().openAuth("welcome")} className="btn-dark mt-4 min-h-11 rounded-full px-6 text-sm font-semibold">Sign in</button>
            )}
          </>
        ) : (
          <form
            className="mt-3 space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!agree && !on) return;
              await wear(look); // the stage shows what is saved in the club
              const r = await act({ do: "stage", name: typed, agree: true }, "stage");
              if (r.champions) useChampions.setState({ list: r.champions });
            }}
          >
            {on?.hidden && <p role="alert" className="rounded-xl bg-red-100 px-3 py-2 text-sm text-red-900">The shop has taken your name and character off the stage. Please write to us if you think this is a mistake.</p>}
            <label className="block text-sm font-semibold">
              The name everyone will see
              <input
                value={typed}
                onChange={(e) => setName(e.target.value)}
                minLength={STAGE_NAME_MIN}
                maxLength={STAGE_NAME_MAX}
                required
                autoComplete="off"
                placeholder="A nickname, not your full name"
                className="mt-1.5 block min-h-11 w-full rounded-xl border border-[#22190c]/30 bg-white px-3 text-base font-normal"
              />
            </label>
            {!on && (
              <label className="flex items-start gap-3 text-sm leading-snug">
                <input type="checkbox" required checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#12392b]" />
                <span>Show this name, my character, my level and my points to everyone who visits WEGO SHIIIP. I can step off at any time.</span>
              </label>
            )}
            <div aria-live="polite" className="text-sm empty:hidden">
              {message && <p className="font-semibold text-[#12392b]">{message}</p>}
              {error && <p role="alert" className="font-semibold text-red-800">{error}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={busy !== null || (!!on && typed.trim() === on.name)} className="btn-dark min-h-11 rounded-full px-6 text-sm font-semibold disabled:opacity-45">
                {busy === "stage" ? "One moment…" : on ? "Change my name" : "Show me on the stage"}
              </button>
              {on && (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={async () => {
                    const r = await act({ do: "unstage" }, "unstage");
                    if (r.champions) useChampions.setState({ list: r.champions });
                    if (r.ok) setName(null);
                  }}
                  className="min-h-11 rounded-full px-5 text-sm font-semibold ring-1 ring-[#22190c]/40 hover:bg-black/5"
                >
                  Step off
                </button>
              )}
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
