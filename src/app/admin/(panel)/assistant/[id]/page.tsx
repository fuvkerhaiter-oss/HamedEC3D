import { notFound } from "next/navigation";
import Link from "@/components/SmartLink";
import { Card, fmtDate, PageHeader } from "@/features/admin/ui";
import { readChat } from "@/lib/agent/admin";
import { fmtUsd, modelName } from "@/lib/agent/config";
import { requirePage } from "@/lib/admin/guard";
import { getSql } from "@/lib/db/client";

export const metadata = { title: "Chat with the assistant" };

const LOOK = {
  person: ["They wrote", "bg-ink text-white"],
  assistant: ["Goldie", "bg-white ring-1 ring-line"],
  tool: ["Looked up or did", "bg-sand/70 font-mono text-xs text-ink-soft"],
  app: ["Note from the app", "bg-amber/15 text-sm"],
} as const;

export default async function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePage("settings.manage");
  const r = await readChat(getSql(), (await params).id);
  if (!r) notFound();
  return (
    <>
      <PageHeader
        eyebrow={r.chat.audience === "owner" ? "Admin area" : r.chat.audience === "renter" ? "Shop renter" : "Shopper"}
        title="Chat"
        description={`${fmtDate(r.chat.updated_at)} · ${modelName(r.chat.model)} · ${fmtUsd(Number(r.chat.cost_micros))}`}
        actions={<Link href="/admin/assistant" className="btn-ghost">Back</Link>}
      />
      <Card>
        <ol className="space-y-3">
          {r.lines.map((l, i) => (
            <li key={i}>
              <p className="mb-1 text-xs font-semibold text-ink-soft">{LOOK[l.who][0]}</p>
              <p dir="auto" className={`whitespace-pre-wrap break-words rounded-xl px-4 py-2.5 ${LOOK[l.who][1]}`}>{l.text}</p>
            </li>
          ))}
        </ol>
      </Card>
    </>
  );
}
