import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2, CircleAlert, CircleX } from "lucide-react";
import { Badge, Card, Notice, PageHeader } from "@/features/admin/ui";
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
  try {
    checks = buildLaunchChecks(await gatherLaunchFacts(getSql()));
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
      <Card title="Launch hygiene"><CheckList checks={others} /></Card>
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
            <p className="mt-0.5 text-sm text-ink-soft">{c.detail}</p>
            {c.fix && (
              <p className="mt-1 text-sm">
                <b>Fix:</b> {c.fix} {c.href && <Link href={c.href} className="underline">Open</Link>}
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
