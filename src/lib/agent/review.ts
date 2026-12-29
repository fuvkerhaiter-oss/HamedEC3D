/**
 * The reviewer: reads every answer before it counts as given. Amounts of money must come from something that was looked up
 * (or said by the person), and links must lead to pages that exist. Plain code, so it can't be talked out of it.
 */
const MONEY = /(?:[€$£]\s?(\d[\d.,\u202f\u00a0]*\d|\d))|(?:(\d[\d.,\u202f\u00a0]*\d|\d)\s?(?:€|\$|£|eur(?:os?)?\b|usd\b|dollars?\b))/gi;
const NUMBER = /\d[\d.,\u202f\u00a0]*\d|\d/g;

/** "1.299,00", "12.9", "20" → cents. */
export function cents(raw: string): number {
  const s = raw.replace(/[\u202f\u00a0]/g, "");
  const m = /^(.*?)(?:[.,](\d{1,2}))?$/.exec(s)!;
  return Number(m[1]!.replace(/[.,]/g, "") || "0") * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

const PAGES = /^\/(?:[?#]|$)|^\/(store|catalog|club|shop|sell|rent-a-shop|contact|withdraw|account|guides|about|order|checkout|notify|seller)(?:[/?#]|$)|^\/(catalog|category|buy|guides|pages|account|seller|rent-a-shop)\/[A-Za-z0-9/_-]+(?:[?#]|$)/;

/** What is wrong with the answer, in words for the assistant; null = fine. `sources`: everything it had in front of it. */
export function reviewAnswer(answer: string, sources: readonly string[], owner = false): string | null {
  const numbers = new Set<number>();
  const money = new Set<number>();
  for (const s of sources) {
    for (const m of s.matchAll(NUMBER)) numbers.add(cents(m[0]));
    for (const m of s.matchAll(MONEY)) money.add(cents((m[1] ?? m[2])!));
  }
  // Simple sums on known amounts are fine: three of one thing, two things together, what is left of a budget.
  const explained = (n: number) => numbers.has(n) || [...money].some((k) => k > 0 && ((n % k === 0 && n / k <= 10) || money.has(n - k) || money.has(n + k)));
  const amounts = [...new Set([...answer.matchAll(MONEY)].filter((m) => !explained(cents((m[1] ?? m[2])!))).map((m) => m[0].trim()))];
  const links = [...answer.matchAll(/\]\(([^)\s]*)\)/g)].map((m) => m[1]!).filter((l) => !PAGES.test(l) && !(owner && /^\/admin(?:[/?#]|$)/.test(l)));
  const problems = [
    amounts.length && `the amount${amounts.length > 1 ? "s" : ""} ${amounts.slice(0, 4).join(", ")} ${amounts.length > 1 ? "are" : "is"} in nothing you looked up`,
    links.length && `the link${links.length > 1 ? "s" : ""} ${links.slice(0, 3).join(", ")} ${links.length > 1 ? "don't" : "doesn't"} lead to a page of this site`,
    /^\s*(?:[-*]\s*)?\[[ xX]\]/m.test(answer) && "it contains a checklist with boxes, which looks as if things were done; the plan is on screen already",
    /<\/?[a-z][a-z0-9]*(?:\s[^<>]*)?>/i.test(answer) && "it contains HTML code, and people see that as gibberish; write plain sentences",
  ].filter(Boolean);
  return problems.length ? problems.join("; ") : null;
}
