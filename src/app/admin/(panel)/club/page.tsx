import { ActionForm } from "@/features/admin/ActionForm";
import { Badge, Card, EmptyState, Field, fmtDate, Notice, PageHeader, Stat, Table } from "@/features/admin/ui";
import { countryName } from "@/features/club/format";
import { requirePage } from "@/lib/admin/guard";
import { listEvents, listWinners, rulesTemplate } from "@/lib/club/events";
import { clubNumbers, clubStatus, findMember, loadProgram } from "@/lib/club/service";
import type { ClubProgram } from "@/lib/club/program";
import { getSql } from "@/lib/db/client";
import { getEmailProvider } from "@/lib/email/provider";
import { marketCountries } from "@/lib/markets";
import { toDecimalString } from "@/lib/money";
import { getStorefrontSettings } from "@/lib/storefront/settings";
import { stageMembers } from "@/lib/club/looks";
import { adjustAction, drawAction, forfeitAction, saveEventAction, saveProgramAction, stageAction } from "./actions";

export const metadata = { title: "Rewards club" };

type Event = Awaited<ReturnType<typeof listEvents>>[number];
const dec = (amount: number) => toDecimalString({ amount, currency: "EUR" });
const times = (bps: number) => String(bps / 10_000);
const localDt = (d?: Date) => (d ? d.toISOString().slice(0, 16) : "");
const blank = <T,>(rows: T[], n: number): (T | undefined)[] => [...rows, ...Array<undefined>(Math.max(0, n - rows.length)).fill(undefined)];

function ProgramForm({ p }: { p: ClubProgram }) {
  return (
    <ActionForm action={saveProgramAction} submitLabel="Save club settings">
      <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="enabled" defaultChecked={p.enabled} className="h-4 w-4" /> The club is open (members earn points and can join)</label>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Points per 1.00 spent" hint="On products, after discounts, without delivery"><input name="pointsPerUnit" type="number" min={1} max={100} defaultValue={p.pointsPerUnit} required className="admin-input" /></Field>
        <Field label="Days before points can be spent" hint="Keep 14: customers can change their mind for 14 days"><input name="holdDays" type="number" min={0} max={60} defaultValue={p.holdDays} required className="admin-input" /></Field>
        <Field label="Welcome points"><input name="welcomePoints" type="number" min={0} max={1000} defaultValue={p.welcomePoints} required className="admin-input" /></Field>
        <Field label="Points per discovery" hint="First visit to each place in the 3D store"><input name="questPoints" type="number" min={0} max={100} defaultValue={p.questPoints} required className="admin-input" /></Field>
        <Field label="Lucky wheel: most points a day" hint="A member gets 1 to this many, once a day. 0 = just for fun"><input name="spinMax" type="number" min={0} max={50} defaultValue={p.spinMax} required className="admin-input" /></Field>
        <Field label="Vouchers are valid for (days)"><input name="voucherDays" type="number" min={7} max={730} defaultValue={p.voucherDays} required className="admin-input" /></Field>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Levels</legend>
        <p className="text-xs text-ink-soft">Points earned in total to reach the level, and how much more its members earn (1.25 = 25% more points). Leave the name empty to remove a level.</p>
        {blank(p.levels, 6).map((l, i) => (
          <div key={i} className="grid grid-cols-3 gap-2">
            <input name="levelName" aria-label={`Level ${i + 1} name`} placeholder="Name" maxLength={30} defaultValue={l?.name ?? ""} className="admin-input" />
            <input name="levelFrom" aria-label={`Level ${i + 1}: points needed`} placeholder="From points" inputMode="numeric" defaultValue={l?.from ?? ""} className="admin-input font-mono" />
            <input name="levelBonus" aria-label={`Level ${i + 1}: points multiplier`} placeholder="× points" inputMode="decimal" defaultValue={l ? times(l.bonusBps) : ""} className="admin-input font-mono" />
          </div>
        ))}
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Vouchers members can get with points</legend>
        <p className="text-xs text-ink-soft">Points it costs, money off, smallest order it works on. The same amounts count in euros and dollars. Leave the points empty to remove a voucher.</p>
        {blank(p.rewards, 5).map((r, i) => (
          <div key={i} className="grid grid-cols-3 gap-2">
            <input type="hidden" name="rewardId" value={r?.id ?? ""} />
            <input name="rewardPoints" aria-label={`Voucher ${i + 1}: points`} placeholder="Points" inputMode="numeric" defaultValue={r?.points ?? ""} className="admin-input font-mono" />
            <input name="rewardAmount" aria-label={`Voucher ${i + 1}: money off`} placeholder="Money off" inputMode="decimal" defaultValue={r ? dec(r.amount) : ""} className="admin-input font-mono" />
            <input name="rewardMin" aria-label={`Voucher ${i + 1}: smallest order`} placeholder="Smallest order" inputMode="decimal" defaultValue={r ? dec(r.minOrder) : ""} className="admin-input font-mono" />
          </div>
        ))}
      </fieldset>
      <Field label="News for members" hint="Shown at the top of the club. If you change rules to members' disadvantage or close the club, announce it here at least 30 days before (club rule 8)."><textarea name="notice" rows={2} maxLength={400} defaultValue={p.notice} className="admin-input" /></Field>
    </ActionForm>
  );
}

function EventForm({ e, rules }: { e?: Event; rules: string }) {
  const locked = !!e && e.entries > 0;
  return (
    <ActionForm action={saveEventAction} submitLabel={e ? "Save" : "Create"} resetOnSuccess={!e}>
      {e && <input type="hidden" name="id" value={e.id} />}
      {locked && <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">People have entered: the prize, rules, winners, countries and end date can&apos;t change any more. You can still correct the texts or cancel it.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Type"><select name="kind" defaultValue={e?.kind ?? "giveaway"} className="admin-input"><option value="giveaway">Giveaway (prize draw, free entry)</option><option value="event">Event (for example double points)</option></select></Field>
        <Field label="Shown to members"><select name="status" defaultValue={e?.status ?? "draft"} className="admin-input"><option value="draft">Not yet (draft)</option><option value="published">Yes</option><option value="cancelled">Cancelled</option></select></Field>
        <Field label="Title"><input name="title" defaultValue={e?.title} required maxLength={120} className="admin-input" /></Field>
        <Field label="One sentence about it"><input name="summary" defaultValue={e?.summary} maxLength={300} className="admin-input" /></Field>
        <Field label="Starts (UTC)"><input name="startsAt" type="datetime-local" defaultValue={localDt(e?.starts_at)} required className="admin-input" /></Field>
        <Field label="Ends (UTC)"><input name="endsAt" type="datetime-local" defaultValue={localDt(e?.ends_at)} required className="admin-input" /></Field>
        <Field label="Only from level" hint="Empty = every member"><input name="minLevel" type="number" min={1} max={10} defaultValue={e?.min_level ?? ""} className="admin-input" /></Field>
        <Field label="Event: points multiplier" hint="2 = double points on orders paid during the event"><input name="multiplier" inputMode="decimal" defaultValue={e?.points_bps ? times(e.points_bps) : ""} className="admin-input font-mono" /></Field>
        <Field label="Giveaway: prize" hint="Exactly what the winner gets, with its value"><input name="prize" defaultValue={e?.prize} maxLength={200} className="admin-input" /></Field>
        <Field label="Giveaway: how many winners"><input name="winners" type="number" min={1} max={100} defaultValue={e?.winners ?? 1} className="admin-input" /></Field>
      </div>
      <Field label="Giveaway: people living here may enter" hint="Ctrl/⌘-click for several. Check each country's law before you add it: Italy, for example, wants a declaration to the ministry, a deposit and a notary before the start; Portugal wants a permit.">
        <select name="countries" multiple defaultValue={e ? e.countries : ["FR"]} className="admin-input h-28">
          {marketCountries().map(({ country }) => ({ country, name: countryName(country) })).sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.country} value={c.country}>{c.name}</option>)}
        </select>
      </Field>
      <Field label="Giveaway: rules" hint="A starting text. Read it, fill what is in [brackets] and change what doesn't fit before you publish."><textarea name="rules" rows={8} maxLength={8000} defaultValue={e ? e.rules : rules} className="admin-input text-xs" /></Field>
    </ActionForm>
  );
}

async function Winners({ e }: { e: Event }) {
  const rows = await listWinners(getSql(), e.id);
  if (!rows.length) return null;
  return (
    <ul className="mt-3 space-y-2 text-sm">
      {rows.map((w) => (
        <li key={w.user_id} className="flex flex-wrap items-center gap-3">
          <span>{w.email ?? "(account deleted)"} · {countryName(w.country)}</span>
          {w.forfeited_at ? <Badge>place given up</Badge> : (
            <ActionForm action={forfeitAction} inline submitLabel="Didn't answer" variant="ghost" confirm="Take this person's prize back and open the place for a new draw?">
              <input type="hidden" name="eventId" value={e.id} /><input type="hidden" name="userId" value={w.user_id} />
            </ActionForm>
          )}
        </li>
      ))}
    </ul>
  );
}

export default async function ClubAdminPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requirePage("discounts.manage");
  const sql = getSql();
  const q = ((await searchParams).q ?? "").trim().slice(0, 254);
  const [program, numbers, events, { business }, member, stage] = await Promise.all([loadProgram(sql), clubNumbers(sql), listEvents(sql), getStorefrontSettings(), q ? findMember(sql, q) : null, stageMembers(sql)]);
  const status = member?.member ? await clubStatus(sql, member.id, program) : null;
  const rules = rulesTemplate({ seller: business.legalName, address: business.address, contact: business.supportEmail });
  const now = new Date();
  return (
    <>
      <PageHeader title="Rewards club" description="Points, levels, vouchers, giveaways and events for customers who join. Offers only for members are made under Discount codes." />
      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <Stat label="Members" value={numbers.members} hint={`${numbers.new30} joined in the last 30 days`} />
        <Stat label="Points members can still spend" value={numbers.points.toLocaleString("en")} hint={program.rewards.length ? "Includes points of recent orders that aren't free yet" : undefined} />
        <Stat label="Vouchers not used yet" value={numbers.vouchers} />
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Card title="How the club works"><ProgramForm p={program} /></Card>
        <div className="space-y-4">
          <Card title={`Giveaways and events (${events.length})`} pad={false}>
            {events.length === 0 ? <div className="p-5"><EmptyState title="Nothing planned yet" /></div> : (
              <Table head={["What", "When (UTC)", "Entries", "Status"]}>
                {events.map((e) => {
                  const over = e.ends_at <= now;
                  const canDraw = e.kind === "giveaway" && e.status === "published" && over && e.entries > 0 && e.won < (e.winners ?? 1);
                  return (
                    <tr key={e.id}>
                      <td>
                        <details>
                          <summary className="cursor-pointer font-medium">{e.title}</summary>
                          {!e.drawn_at && <div className="mt-3 w-[min(80vw,620px)] rounded-xl bg-cream p-4"><EventForm e={e} rules={rules} /></div>}
                          {e.drawn_at && <Winners e={e} />}
                        </details>
                        <span className="block text-xs text-ink-soft">{e.kind === "giveaway" ? e.prize : e.points_bps ? `${times(e.points_bps)}× points` : "Event"}</span>
                      </td>
                      <td className="text-xs text-ink-soft">{fmtDate(e.starts_at)} → {fmtDate(e.ends_at)}</td>
                      <td className="font-mono">{e.kind === "giveaway" ? e.entries : "—"}</td>
                      <td className="space-y-2">
                        {e.status === "cancelled" ? <Badge tone="red">cancelled</Badge> : e.status === "draft" ? <Badge>draft</Badge> : e.drawn_at && !canDraw ? <Badge tone="green">{e.won} drawn</Badge> : over ? <Badge tone="amber">over</Badge> : e.starts_at > now ? <Badge tone="blue">planned</Badge> : <Badge tone="green">running</Badge>}
                        {canDraw && <ActionForm action={drawAction} submitLabel="Draw winners" confirm={`Draw the winners of “${e.title}” now? They get an email. This can't be undone.`}><input type="hidden" name="id" value={e.id} /></ActionForm>}
                      </td>
                    </tr>
                  );
                })}
              </Table>
            )}
          </Card>
          {!getEmailProvider() && events.some((e) => e.kind === "giveaway") && <Notice tone="warn">Emails aren&apos;t set up, so winners don&apos;t get their message. Tell them yourself, or set up email first.</Notice>}
          <Card title="New giveaway or event"><EventForm rules={rules} /></Card>
          <Card title={`Champions' stage (${stage.length})`}>
            <p className="text-sm text-ink-soft">Members who asked to be shown at the entrance of the 3D store. The ten with the most points are listed, the first three stand there as characters. Take a name off if it is offensive or pretends to be someone else.</p>
            {stage.length > 0 && (
              <ol className="mt-3 divide-y divide-line text-sm">
                {stage.map((m) => (
                  <li key={m.userId} className="flex flex-wrap items-center justify-between gap-3 py-2">
                    <span><b className="font-semibold">{m.name}</b> <span className="text-ink-soft">{m.levelName} · {m.points.toLocaleString("en")} points</span> {m.hidden && <Badge tone="red">taken off</Badge>}</span>
                    <ActionForm action={stageAction} inline submitLabel={m.hidden ? "Allow again" : "Take off"} variant="ghost">
                      <input type="hidden" name="userId" value={m.userId} /><input type="hidden" name="hidden" value={m.hidden ? "no" : "yes"} />
                    </ActionForm>
                  </li>
                ))}
              </ol>
            )}
          </Card>
          <Card title="A member's points">
            <form className="flex flex-wrap gap-2"><input name="q" type="email" defaultValue={q} placeholder="customer@email.com" aria-label="Customer email" className="admin-input max-w-xs" /><button className="btn-ghost">Find</button></form>
            {q && !member && <p className="mt-3 text-sm text-ink-soft">No customer account uses this email.</p>}
            {member && !member.member && <p className="mt-3 text-sm text-ink-soft">This customer has an account but hasn&apos;t joined the club.</p>}
            {member && status && (
              <div className="mt-4 space-y-4">
                <p className="text-sm"><strong>{status.available}</strong> points to spend{status.pending ? `, ${status.pending} more after the waiting time` : ""} · level {status.level}: {status.name}</p>
                <ActionForm action={adjustAction} submitLabel="Change points" resetOnSuccess>
                  <input type="hidden" name="userId" value={member.id} />
                  <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
                    <Field label="Points (+ or −)"><input name="points" type="number" required className="admin-input font-mono" /></Field>
                    <Field label="Reason" hint="The member sees it in their history"><input name="reason" required maxLength={200} className="admin-input" /></Field>
                  </div>
                </ActionForm>
                <ul className="divide-y divide-line text-sm">{status.history.map((h, i) => <li key={i} className="flex justify-between gap-3 py-1.5"><span>{h.note || h.kind} <span className="text-xs text-ink-soft">{fmtDate(h.createdAt, false)}</span></span><span className="font-mono">{h.points > 0 ? "+" : ""}{h.points}</span></li>)}</ul>
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
