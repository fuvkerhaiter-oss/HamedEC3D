import { BrandName, BrandText } from "@/components/Brand";
import { ActionForm } from "@/features/admin/ActionForm";
import { Badge, Card, Field, fmtDate, HBars, Notice, PageHeader } from "@/features/admin/ui";
import { requirePage } from "@/lib/admin/guard";
import { getSql } from "@/lib/db/client";
import { PLANS } from "@/lib/usage/limits";
import { fmtBytes, saverActive, usageItems, type Level, type UsageItem } from "@/lib/usage/report";
import { loadUsageSettings, loadUsageState, measure, storageUse } from "@/lib/usage/watch";
import { cleanUpNowAction, usageSettingsAction } from "./actions";

export const metadata = { title: "Limits & savings" };
export const dynamic = "force-dynamic";

const LEVEL: Record<Level, { word: string; tone: "green" | "amber" | "red"; bar: string }> = {
  ok: { word: "Fine", tone: "green", bar: "bg-brand" },
  warn: { word: "Keep an eye on it", tone: "amber", bar: "bg-amber" },
  high: { word: "Nearly full", tone: "red", bar: "bg-red-600" },
};

const ADVICE: Partial<Record<UsageItem["id"], string>> = {
  database: "Use “Clean up now”. If it stays full, the Supabase Pro plan has 16 times the room.",
  storage: "Use “Clean up now” and delete pictures and 3D models you no longer need.",
  transfer: "The saving mode makes the pages lighter. If your visitors keep growing, this is the moment for a bigger plan.",
  requests: "The saving mode helps a little. If your visitors keep growing, this is the moment for a bigger plan.",
};

const BUCKET_NAMES: Record<string, string> = { products: "Pictures", "product-images": "Old pictures", "product-models": "3D models" };

function Meter({ item }: { item: UsageItem }) {
  const level = LEVEL[item.level];
  const amount = (n: number) => (item.unit === "bytes" ? fmtBytes(n) : Math.round(n).toLocaleString("en"));
  const pct = Math.round(item.share * 100);
  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="font-semibold"><BrandText>{item.label}</BrandText></p>
        <Badge tone={level.tone}>{level.word}</Badge>
      </div>
      <div role="meter" aria-label={item.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, pct)} aria-valuetext={`${pct}% used`} className="mt-2 h-2.5 overflow-hidden rounded-full bg-sand">
        <div className={`h-full rounded-full ${level.bar}`} style={{ width: `${Math.max(1, Math.min(100, item.share * 100))}%` }} />
      </div>
      <p className="mt-1.5 text-sm text-ink-soft">
        {item.exact ? "" : "About "}{amount(item.used)} of {amount(item.limit)} ({pct < 1 && item.used > 0 ? "less than 1" : pct}%)
      </p>
      {item.level !== "ok" && ADVICE[item.id] && <p className="mt-1 text-sm">{ADVICE[item.id]}</p>}
    </li>
  );
}

export default async function UsagePage() {
  await requirePage("settings.manage");
  const db = getSql();
  const [settings, state, now, files, tables] = await Promise.all([
    loadUsageSettings(db), loadUsageState(db), measure(db), storageUse(db),
    db<{ name: string; bytes: string }[]>`
      select relname as name, pg_total_relation_size(relid)::text as bytes from pg_stat_user_tables where schemaname = 'public'
       order by pg_total_relation_size(relid) desc limit 6`,
  ]);
  const items = usageItems(now, settings);
  const saver = saverActive(items, settings, state?.saver ?? false);

  return (
    <>
      <PageHeader title="Limits & savings" description={<BrandText>How much of your Supabase and Vercel plans the shop uses, and what keeps it low.</BrandText>} />
      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card title="How full your plans are">
          <ul className="divide-y divide-line">{items.map((i) => <Meter key={i.id} item={i} />)}</ul>
          <div className="mt-4 grid gap-3 empty:hidden">
            {settings.vercel === "free" && (
              <Notice tone="warn">
                Vercel&apos;s{" "}
                <a className="underline" href="https://vercel.com/legal/terms" target="_blank" rel="noreferrer">terms</a>{" "}
                allow the free plan only for personal or non-commercial use. Before the shop takes real payments, move it to Vercel Pro.
              </Notice>
            )}
            {now.storageBytes === null && <Notice tone="info">File storage can&apos;t be measured from this database.</Notice>}
          </div>
          <p className="mt-4 border-t border-line pt-4 text-sm text-ink-soft">
            Database and files are measured. “About” means worked out from your own visitor log, on the high side. Every night the shop checks these numbers and puts a warning under Alerts from 70%.
            Supabase downloads (egress, {fmtBytes(PLANS.supabase[settings.supabase].downloads)} a month) can&apos;t be measured from here, but visitors no longer load files from Supabase. The official numbers are in{" "}
            <a className="text-brand underline" href="https://supabase.com/dashboard/org/_/usage" target="_blank" rel="noreferrer"><BrandName id="supabase">Supabase usage</BrandName></a> and{" "}
            <a className="text-brand underline" href="https://vercel.com/dashboard/usage" target="_blank" rel="noreferrer"><BrandName id="vercel">Vercel usage</BrandName></a>.
          </p>
        </Card>

        <div className="grid content-start gap-5">
          <Card title={<>Saving mode: {saver ? "on" : "off"}</>}>
            <p className="text-sm text-ink-soft">While it is on, the homepage shows still pictures instead of the film, and the 3D shelves use smaller photos. Everything else works the same.</p>
            <ActionForm action={usageSettingsAction} submitLabel="Save" className="mt-4 grid gap-4">
              <Field label="Saving mode">
                <select name="saver" defaultValue={settings.saver} className="admin-input">
                  <option value="auto">Automatic: on from 80% of a visitor limit</option>
                  <option value="on">Always on</option>
                  <option value="off">Always off</option>
                </select>
              </Field>
              <Field label="Your Supabase plan">
                <select name="supabase" defaultValue={settings.supabase} className="admin-input">
                  <option value="free">{PLANS.supabase.free.label}</option>
                  <option value="pro">{PLANS.supabase.pro.label}</option>
                </select>
              </Field>
              <Field label="Your Vercel plan">
                <select name="vercel" defaultValue={settings.vercel} className="admin-input">
                  <option value="free">{PLANS.vercel.free.label}</option>
                  <option value="pro">{PLANS.vercel.pro.label}</option>
                </select>
              </Field>
            </ActionForm>
          </Card>

          <Card title="Clean up">
            <p className="text-sm text-ink-soft">Runs by itself: old log lines every night, unused files every Sunday. Orders, invoices, customers and pictures in use are never touched.</p>
            <ActionForm action={cleanUpNowAction} submitLabel="Clean up now" variant="ghost" className="mt-4" confirm="Delete files no product or shop uses, and old log lines? This can't be undone." />
          </Card>
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card title="What takes space in the file storage">
          {files?.length ? <HBars rows={files.map((f) => ({ label: `${BUCKET_NAMES[f.bucket] ?? f.bucket} (${f.files.toLocaleString("en")})`, value: f.bytes }))} format={fmtBytes} /> : <p className="text-sm text-ink-soft">No files stored yet.</p>}
        </Card>
        <Card title="Largest lists in the database">
          <HBars rows={tables.map((t) => ({ label: t.name.replaceAll("_", " "), value: Number(t.bytes) }))} format={fmtBytes} />
        </Card>
      </div>
      {state && <p className="mt-4 text-sm text-ink-soft">Last nightly check: {fmtDate(state.measured.at)}</p>}
    </>
  );
}
