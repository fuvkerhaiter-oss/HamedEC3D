import { PageLink } from "./PageLink";

/** The few signs the assistant may use: **bold**, lists and links to our own pages. Everything else stays plain text. */
export function RichText({ text, onNavigate }: { text: string; onNavigate?: () => void }) {
  const blocks: { list: boolean; numbered?: boolean; lines: string[] }[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const item = /^(?:[-•*]|(\d+)[.)])\s+(.*)$/.exec(line);
    const last = blocks.at(-1);
    if (item) {
      if (last?.list) last.lines.push(item[2]!);
      else blocks.push({ list: true, numbered: !!item[1], lines: [item[2]!] });
    } else if (!line) blocks.push({ list: false, lines: [] });
    else if (last && !last.list && last.lines.length) last.lines.push(line);
    else blocks.push({ list: false, lines: [line] });
  }
  return (
    <div className="space-y-2.5">
      {blocks.filter((b) => b.lines.length).map((b, i) => {
        if (!b.list) return <p key={i} dir="auto" className="whitespace-pre-line">{inline(b.lines.join("\n"), onNavigate)}</p>;
        const Tag = b.numbered ? "ol" : "ul";
        return <Tag key={i} className={`space-y-1 ps-5 ${b.numbered ? "list-decimal" : "list-disc"}`}>{b.lines.map((l, j) => <li key={j} dir="auto">{inline(l, onNavigate)}</li>)}</Tag>;
      })}
    </div>
  );
}

function inline(s: string, onNavigate?: () => void): React.ReactNode[] {
  return s.split(/(\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\s]+\))/).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return <b key={i}>{part.slice(2, -2)}</b>;
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (!link) return part;
    // Only our own pages: anything else is shown as words.
    return /^\/(?![/\\])/.test(link[2]!) ? <PageLink key={i} href={link[2]!} onClick={onNavigate} className="font-semibold underline decoration-amber decoration-2 underline-offset-2">{link[1]}</PageLink> : link[1];
  });
}
