import { BrandText } from "@/components/Brand";
import Link from "@/components/SmartLink";
import { redirect } from "next/navigation";
import { CheckCircle2, CircleAlert, CircleX } from "lucide-react";
import { ActionForm } from "@/features/admin/ActionForm";
import { Badge, Card, CsvLink, Notice, PageHeader } from "@/features/admin/ui";
import { maskEmail } from "@/lib/admin/services/people";
import { listSignups, signupCounts } from "@/lib/launch/signups";
import { sendLaunchEmailAction } from "./actions";
import { requirePage } from "@/lib/admin/guard";
import { getSql } from "@/lib/db/client";
import { logError } from "@/lib/log";
import { buildLaunchChecks, gatherLaunchFacts, type LaunchCheck } from "@/lib/launch/readiness";

export const metadata = { title: "Launch readiness" };
export const dynamic = "force-dynamic";

const ICON = {
  pass: <CheckCircle2 aria-hidden className="h-5 w-5 shrink-0 text-emerald-600" />,
  warn: <CircleAlert aria-hidden className="h-5 w-5 shrink-0 text-amber-600" />,
  fail: <CircleX aria-hidden className="h-5 w-5 shrink-0 text-red-600" />,
};
const WORD = { pass: "Done", warn: "Check", fail: "To do" } as const;

/**
 * Super admin only. Every row comes from lib/launch/readiness.ts, which uses the same checkoutGate()/checkoutOpen()
 * as /api/health, so this page and the health check always agree. Shows booleans and counts, never secrets.
 */
export default async function LaunchPage() {
  const session = await requirePage("admins.manage");
  if (session.user.role !== "SUPER_ADMIN") redirect("/admin/forbidden?p=admins.manage");

  let checks: LaunchCheck[] | null = null;
  let signups: { counts: Awaited<ReturnType<typeof signupCounts>>; rows: Awaited<ReturnType<typeof listSignups>> } | null = null;
  try {
    const sql = getSql();
    const [facts, counts, rows] = await Promise.all([gatherLaunchFacts(sql), signupCounts(sql), listSignups(sql, 50)]);
    checks = buildLaunchChecks(facts);
    signups = { counts, rows };
  } catch (e) {
    logError("admin launch readiness failed", e);
  }
  if (!checks) {
    return (
      <>
        <PageHeader title="Launch readiness" />
        <Notice tone="bad" title="Couldn't check">The database didn&apos;t answer. Reload in a minute; checkout stays closed while this can&apos;t be checked.</Notice>
      </>
    );
  }
  const gating = checks.filter((c) => c.gatesCheckout && c.id !== "checkout");
  const others = checks.filter((c) => !c.gatesCheckout);
  const open = checks.find((c) => c.id === "checkout")!;
  const todo = checks.filter((c) => c.status !== "pass").length;

  return (
    <>
      <PageHeader
        title="Launch readiness"
        description="What is left before the shop can sell. Checkout opens by itself once every row marked “gates checkout” is green."
      />
      <div data-testid="launch-summary" data-check="checkout" data-status={open.status} className="mb-4">
        <Notice tone={open.status === "pass" ? "ok" : "warn"} title={open.status === "pass" ? "Online ordering is open" : "Online ordering is closed"}>
          {open.detail} {todo > 0 && <>{todo} row(s) below still need you.</>}
        </Notice>
      </div>
      <Card title="Gates checkout" className="mb-4"><CheckList checks={gating} gating /></Card>
      <Card title="Launch hygiene" className="mb-4"><CheckList checks={others} /></Card>
      {signups && (
        <Card title="“Notify me when ordering opens” sign-ups" actions={<CsvLink href="/api/admin/export/launch-signups">Export CSV</CsvLink>}>
          <p data-testid="signup-counts" className="text-sm text-ink-soft">
            {signups.counts.total} total · {signups.counts.confirmed} confirmed · {signups.counts.pending} waiting for confirmation · {signups.counts.unsubscribed} unsubscribed · {signups.counts.toNotify} still to email
          </p>
          {signups.rows.length > 0 && (
            <ul className="mt-3 divide-y divide-line text-sm">
              {signups.rows.map((r, i) => (
                <li key={i} className="flex flex-wrap items-center gap-2 py-1.5">
                  <span className="font-mono">{maskEmail(r.email)}</span>
                  <Badge>{r.market}</Badge>
                  <Badge tone={r.unsubscribedAt ? "gray" : r.confirmedAt ? "green" : "amber"}>{r.unsubscribedAt ? "unsubscribed" : r.confirmedAt ? "confirmed" : "not confirmed"}</Badge>
                  {r.notifiedAt && <Badge tone="blue">emailed</Badge>}
                  <span className="text-ink-soft">{r.source}{r.product ? ` · ${r.product}` : ""}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 border-t border-line pt-4">
            <p className="mb-2 text-sm">Sends one email to every <b>confirmed</b>, still-subscribed address that hasn&apos;t had it yet. Only works while online ordering is open. Nothing is ever sent automatically.</p>
            <ActionForm action={sendLaunchEmailAction} submitLabel="Send launch email" variant="primary">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="confirm" className="h-4 w-4" /> Yes, ordering is open: email the {signups.counts.toNotify} waiting address(es) now</label>
            </ActionForm>
          </div>
        </Card>
      )}
    </>
  );
}

function CheckList({ checks, gating = false }: { checks: LaunchCheck[]; gating?: boolean }) {
  return (
    <ul className="divide-y divide-line">
      {checks.map((c) => (
        <li key={c.id} data-check={c.id} data-status={c.status} className="flex gap-3 py-3">
          {ICON[c.status]}
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 font-medium">
              {c.label}
              <Badge tone={c.status === "pass" ? "green" : c.status === "warn" ? "amber" : "red"}>{WORD[c.status]}</Badge>
              {gating && <Badge tone="gray">gates checkout</Badge>}
            </p>
            <p className="mt-0.5 text-sm text-ink-soft"><BrandText>{c.detail}</BrandText></p>
            {c.fix && (
              <p className="mt-1 text-sm">
                <b>Fix:</b> <BrandText>{c.fix}</BrandText> {c.href && <Link href={c.href} className="underline">Open</Link>}
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
