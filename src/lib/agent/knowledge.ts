/** Finds the right passage in what the shop has published (policies, guides), so answers come from the real text. Pure. */
export interface HelpDoc {
  title: string;
  href: string;
  /** Blank line = paragraph, "# " = heading (same as the shop's pages). */
  body: string;
}
export interface HelpPassage {
  page: string;
  href: string;
  text: string;
}

const STOP = new Set("a an and are as at be by can do does for from have how i if in is it me my of on or our that the this to we what when where which who will with you your".split(" "));
const words = (s: string): string[] =>
  s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1 && !STOP.has(w)).map((w) => (w.length > 4 ? w.replace(/(ings?|ed|es|s)$/, "") : w));

function passages(d: HelpDoc): HelpPassage[] {
  const out: HelpPassage[] = [];
  let heading = "";
  let text = "";
  const push = () => {
    if (text.trim()) out.push({ page: d.title, href: d.href, text: `${heading ? `${heading}\n` : ""}${text.trim()}` });
    text = "";
  };
  for (const block of d.body.split(/\n\s*\n|\n(?=# )/)) {
    const [first = "", ...rest] = block.trim().split("\n");
    if (first.startsWith("# ")) {
      push();
      heading = first.slice(2).trim();
      text = rest.join("\n");
    } else {
      if (text.length + block.length > 1200) push();
      text += `\n${block.trim()}`;
    }
  }
  push();
  return out;
}

/** Best passages first; a rare word counts more than a common one. */
export function searchHelp(docs: readonly HelpDoc[], query: string, limit = 5): HelpPassage[] {
  const terms = [...new Set(words(query))];
  const all = docs.flatMap(passages).map((p) => ({ p, w: words(`${p.page} ${p.text}`), head: new Set(words(`${p.page} ${p.text.split("\n")[0]}`)) }));
  const weight = new Map(terms.map((t) => [t, Math.log(1 + all.length / (1 + all.filter((x) => x.w.includes(t)).length))]));
  return all
    .map((x) => ({ p: x.p, score: terms.reduce((s, t) => s + (x.w.includes(t) ? weight.get(t)! * (x.head.has(t) ? 2 : 1) : 0), 0) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.p);
}
