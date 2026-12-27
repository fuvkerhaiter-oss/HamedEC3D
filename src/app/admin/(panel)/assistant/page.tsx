import Link from "@/components/SmartLink";
import { ActionForm, SubmitButton } from "@/features/admin/ActionForm";
import { Badge, Card, EmptyState, Field, fmtDate, inputCls, Notice, PageHeader, Stat, Table } from "@/features/admin/ui";
import { agentNumbers, openGaps, recentChats } from "@/lib/agent/admin";
import { fmtUsd, FREE_MODEL, MODEL } from "@/lib/agent/config";
import { pauseReason } from "@/lib/agent/health";
import { modelReady } from "@/lib/agent/model";
import { loadAgentSettings } from "@/lib/agent/store";
import { requirePage } from "@/lib/admin/guard";
import { getSql } from "@/lib/db/client";
import { assistantSettingsAction, dismissGapAction, teachAction, testModelAction, unteachAction } from "./actions";

export const metadata = { title: "AI assistant" };

export default async function AssistantPage() {
  await requirePage("settings.manage");
  const db = getSql();
  const [ready] = await db<{ ok: boolean }[]>`select to_regclass('public.agent_conversations') is not null as ok`;
  const header = <PageHeader title="AI assistant" description="Goldie answers shoppers and shop renters day and night, and does things for them: finds products, fills the cart, looks up orders, writes product texts." />;
  if (!ready?.ok) return <>{header}<Notice tone="warn" title="The database needs an update first">Run docs/live-database-update.sql in the Supabase SQL editor, then come back.</Notice></>;
  const [s, n, gaps, chats, paused] = await Promise.all([loadAgentSettings(db), agentNumbers(db), openGaps(db), recentChats(db), pauseReason(db)]);
  return (
    <>
      {header}
      {paused && (
        <div className="mb-5">
          <Notice tone="warn" title="Goldie is hidden from visitors, because it can't answer">{paused} Then press “Test Goldie now”: if it answers, visitors see it again.</Notice>
        </div>
      )}
      {!modelReady() && (
        <div className="mb-5">
          <Notice tone="warn" title="Goldie has no model on this computer, so nobody sees it">
            The live website on Vercel needs no key. To try Goldie on this computer, put a free test key from build.nvidia.com in .env.local as NVIDIA_API_KEY.
          </Notice>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Spent today" value={fmtUsd(n.todayMicros)} hint={`Stops at $${s.dailyLimitUsd} a day`} tone={n.todayMicros >= s.dailyLimitUsd * 800_000 ? "warn" : "default"} />
        <Stat label="Last 30 days" value={fmtUsd(n.monthMicros)} hint={n.monthAnswers ? `${n.monthAnswers} answers, about ${fmtUsd(n.monthMicros / n.monthAnswers)} each` : "No answers yet"} />
        <Stat label="Did it help?" value={n.good + n.bad ? `${Math.round((n.good * 100) / (n.good + n.bad))}% yes` : "No votes yet"} hint={`${n.good} yes, ${n.bad} no in ${n.chats} chats`} />
        <Stat label="Passed to your team" value={n.handedOver} hint="Chats where Goldie wrote to you" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <Card title="Switches">
          <ActionForm action={assistantSettingsAction} className="space-y-4">
            <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="shoppers" defaultChecked={s.shoppers} className="mt-0.5 h-4 w-4" /><span><b>For shoppers</b><span className="block text-ink-soft">On the website and in the 3D store.</span></span></label>
            <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="renters" defaultChecked={s.renters} className="mt-0.5 h-4 w-4" /><span><b>For shop renters</b><span className="block text-ink-soft">In their shop dashboard.</span></span></label>
            <Field label="Spend at most per day (US dollars)" hint="When it is reached, Goldie says so and points to your contact page until the next day (UTC).">
              <input name="dailyLimitUsd" type="number" min={1} max={500} step={1} defaultValue={s.dailyLimitUsd} required className={inputCls} />
            </Field>
            <SubmitButton>Save</SubmitButton>
          </ActionForm>
          <div className="mt-5 border-t border-line pt-4">
            <p className="text-sm text-ink-soft">No key is needed. {FREE_MODEL.name} answers for free on your Cloudflare account, up to a fixed amount a day. With a payment card on file at Vercel, {MODEL.name} answers first.</p>
            <ActionForm action={testModelAction} submitLabel="Test Goldie now" variant="ghost" className="mt-3" />
          </div>
        </Card>

        <Card title={`Questions it couldn't answer${gaps.length ? ` (${gaps.length})` : ""}`}>
          {gaps.length === 0 ? <EmptyState title="Nothing open">When people ask something your website doesn&apos;t say, the question appears here and you can teach Goldie the answer.</EmptyState> : (
            <ul className="space-y-4">
              {gaps.map((g) => (
                <li key={g.id} className="rounded-xl border border-line p-4">
                  <p className="text-sm font-semibold">{g.question} <span className="font-normal text-ink-soft">asked {g.asked === 1 ? "once" : `${g.asked} times`} by {g.audience === "renter" ? "shop renters" : "shoppers"}</span></p>
                  <ActionForm action={teachAction} className="mt-3 space-y-2">
                    <input type="hidden" name="gap" value={g.id} /><input type="hidden" name="q" value={g.question} />
                    <textarea name="a" required maxLength={1000} rows={2} className={inputCls} aria-label={`Answer to: ${g.question}`} placeholder="Your answer" />
                    <SubmitButton>Teach Goldie</SubmitButton>
                  </ActionForm>
                  <ActionForm action={dismissGapAction} className="mt-2"><input type="hidden" name="gap" value={g.id} /><SubmitButton variant="ghost">Not needed</SubmitButton></ActionForm>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title="What you taught it" className="mt-6">
        <ActionForm action={teachAction} className="grid items-end gap-3 sm:grid-cols-[1fr_1.6fr_auto]" resetOnSuccess>
          <Field label="When someone asks"><input name="q" required minLength={3} maxLength={300} className={inputCls} placeholder="Do you wrap gifts?" /></Field>
          <Field label="Goldie says"><input name="a" required maxLength={1000} className={inputCls} placeholder="Yes, for free. Write it in the order note." /></Field>
          <SubmitButton>Add</SubmitButton>
        </ActionForm>
        {s.lessons.length > 0 && (
          <ul className="mt-5 divide-y divide-line border-t border-line">
            {s.lessons.map((l) => (
              <li key={l.q} className="flex items-start justify-between gap-4 py-3 text-sm">
                <div className="min-w-0"><p className="font-semibold">{l.q}</p><p className="text-ink-soft">{l.a}</p></div>
                <ActionForm action={unteachAction}><input type="hidden" name="q" value={l.q} /><SubmitButton variant="ghost">Delete</SubmitButton></ActionForm>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Latest chats" className="mt-6" pad={false}>
        <Table head={["Last message", "Who", "First question", "Answers", "Cost", ""]} empty={chats.length === 0 ? "No chats yet" : undefined}>
          {chats.map((c) => (
            <tr key={c.id}>
              <td className="whitespace-nowrap">{fmtDate(c.updated_at)}</td>
              <td>{c.audience === "owner" ? "You (admin)" : c.audience === "renter" ? "Renter" : "Shopper"}</td>
              <td className="max-w-md"><Link href={`/admin/assistant/${c.id}`} className="underline underline-offset-2">{c.first ?? "(open)"}</Link></td>
              <td className="tabular-nums">{c.turns}</td>
              <td className="tabular-nums">{fmtUsd(c.cost_micros)}</td>
              <td className="space-x-1 whitespace-nowrap">{c.rating === 1 && <Badge tone="green">Helped</Badge>}{c.rating === -1 && <Badge tone="red">Didn&apos;t help</Badge>}{c.handed_over && <Badge tone="amber">Wrote to you</Badge>}</td>
            </tr>
          ))}
        </Table>
        <p className="px-5 py-3 text-xs text-ink-soft">Chats are deleted 30 days after the last message.</p>
      </Card>
    </>
  );
}
