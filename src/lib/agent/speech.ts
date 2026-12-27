/**
 * Now and then a model writes a tool command into its answer ("show_products{slugs:[…]}") instead of calling the tool.
 * People must never see that: the words before it go on screen, the command is held back and, when it can be read,
 * carried out like a real call. Pure, unit-tested.
 */
const signs = (names: readonly string[]) => new RegExp(["<\\|", "<<<", "</?(?:tool_call|function|think)\\b", "\\{\\s*\"\\w+\"\\s*:", ...(names.length ? [`(?:call:)?\\b(?:${names.join("|")})\\b`] : [])].join("|"));

export class Speech {
  /** What went on screen. */
  said = "";
  /** A command began: nothing after it is shown. */
  stuck = false;
  private held = "";
  private readonly sign: RegExp;
  /** `names`: tools whose name is no ordinary word (show_products). */
  constructor(names: readonly string[], private readonly show: (text: string) => void) {
    this.sign = signs(names);
  }

  add(piece: string): void {
    if (this.stuck) return;
    this.held += piece;
    const at = this.held.search(this.sign);
    if (at >= 0) {
      this.out(this.held.slice(0, at));
      this.stuck = true;
      return;
    }
    // A word that is still being written, or a bracket just opened, could become a command: wait for a few letters more.
    const open = /[<{][\s\S]{0,24}$|[a-z_:]*$/.exec(this.held)!.index;
    this.out(this.held.slice(0, open));
    this.held = this.held.slice(open);
  }

  end(): void {
    if (!this.stuck) this.out(this.held);
    this.held = "";
  }

  private out(text: string): void {
    if (!text) return;
    this.said += text;
    this.show(text);
  }
}

/** The commands in a text that can be read without doubt. */
export function readCommands(text: string, names: readonly string[]): { name: string; args: string }[] {
  const out: { name: string; args: string }[] = [];
  const find = new RegExp(`\\b(${names.join("|")})\\s*(?=\\{)`, "g");
  for (let m = find.exec(text); m; m = find.exec(text)) {
    const body = balanced(text.slice(find.lastIndex).replaceAll("<|\"|>", "\""));
    const args = body && [body, body.replace(/([{,]\s*)([A-Za-z_]\w*)\s*:/g, "$1\"$2\":")].find((s) => isObject(s));
    if (args) out.push({ name: m[1]!, args });
  }
  return out;
}

function balanced(s: string): string | null {
  let [depth, quoted] = [0, false];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\"" && s[i - 1] !== "\\") quoted = !quoted;
    else if (!quoted && s[i] === "{") depth++;
    else if (!quoted && s[i] === "}" && --depth === 0) return s.slice(0, i + 1);
  }
  return null;
}
function isObject(s: string): boolean {
  try {
    const v: unknown = JSON.parse(s);
    return typeof v === "object" && v !== null && !Array.isArray(v);
  } catch {
    return false;
  }
}
