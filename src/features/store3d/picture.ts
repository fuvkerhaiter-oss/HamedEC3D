/**
 * How sharp the 3D picture is drawn, and how wide the visitor sees. Pure, tested in tests/unit/picture.test.ts.
 *
 * Sharpness is found by trying: smooth for a while → draw more points; stuttering → draw fewer. A step that didn't help
 * is taken back: when the processor is what is slow, fewer points only blur the picture. (Before, a single stutter while
 * the mall was being built left the picture blurred for the whole visit.)
 */
export interface Screen {
  width: number;
  height: number;
  /** Points of the screen per CSS pixel. */
  density: number;
  kind: "computer" | "phone" | "iphone";
}

export interface Sharpness {
  /** Points drawn per CSS pixel. */
  ratio: number;
  min: number;
  max: number;
  calm: number;
  slow: number;
  /** A step being tried: where it came from, and the time per picture there. */
  trial: { from: number; ms: number } | null;
}

const STEP = 0.25;
const round = (v: number) => Math.round(v * 100) / 100;
/** Most points in one picture (computers: a 4K screen), and how many it starts with. Safari on iPhones gives up earlier. */
const BUDGET = { computer: 8.3e6, phone: 1.6e6, iphone: 1.1e6 } as const;
const FIRST = { computer: 4.2e6, phone: 0.9e6, iphone: 0.8e6 } as const;

export function startSharpness({ width, height, density, kind }: Screen): Sharpness {
  const area = Math.max(1, width * height);
  // On ordinary screens a computer with power to spare draws more points than there are: finer edges, readable signs.
  const wished = kind === "computer" ? Math.min(2, Math.max(density, 1.5)) : Math.min(density, 2);
  const max = Math.max(1, round(Math.min(wished, Math.sqrt(BUDGET[kind] / area))));
  const min = kind === "computer" ? 1 : Math.min(max, 1.25);
  const start = Math.min(kind === "computer" ? density : 2, Math.sqrt(FIRST[kind] / area));
  return { ratio: round(Math.min(max, Math.max(min, start))), min, max, calm: 0, slow: 0, trial: null };
}

/** `ms`: usual time per picture over the last second or so. */
export function nextSharpness(s: Sharpness, ms: number): Sharpness {
  if (s.trial) {
    const { from, ms: before } = s.trial;
    const up = s.ratio > from;
    const rest = { ...s, trial: null, calm: 0, slow: 0 };
    if (up) return ms > Math.max(before * 1.2, 18.5) ? { ...rest, ratio: from, max: from } : rest;
    return ms > before * 0.88 ? { ...rest, ratio: from, min: from } : rest;
  }
  if (ms > 27) {
    const slow = s.slow + 1;
    if (slow < 2 || s.ratio <= s.min) return { ...s, slow, calm: 0 };
    return { ...s, ratio: round(Math.max(s.min, s.ratio - STEP)), trial: { from: s.ratio, ms }, slow: 0, calm: 0 };
  }
  if (ms < 17.6) {
    const calm = s.calm + 1;
    if (calm < 2 || s.ratio >= s.max) return { ...s, calm, slow: 0 };
    return { ...s, ratio: round(Math.min(s.max, s.ratio + STEP)), trial: { from: s.ratio, ms }, slow: 0, calm: 0 };
  }
  return { ...s, calm: 0, slow: 0 };
}

/** The usual time per picture: the middle of the measured ones, so a single hiccup doesn't count. */
export function usualMs(times: readonly number[]): number {
  const t = [...times].sort((a, b) => a - b);
  const cut = Math.floor(t.length / 10);
  const mid = t.slice(cut, t.length - cut);
  return mid.reduce((n, v) => n + v, 0) / Math.max(1, mid.length);
}

/** Widest view to the sides (degrees). Wider looks stretched at the edges and makes everything small. */
const ACROSS = 101;
/** Height of the view (degrees) while walking, for a window's width / height. */
export function playFov(aspect: number): number {
  const deg = (2 * Math.atan(Math.tan((ACROSS * Math.PI) / 360) / Math.max(0.2, aspect)) * 180) / Math.PI;
  return Math.min(74, Math.max(64, deg));
}
