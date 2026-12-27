/** Charts in the chat. Numbers come from our tools; one the assistant draws itself may only use numbers it has seen. */
import { cents } from "./review";

export type ChartUnit = "count" | "percent" | "EUR" | "USD";
export interface Chart {
  title: string;
  /** bar: names side by side · line: over time · columns: hours, days, sizes in their order. */
  type: "bar" | "line" | "columns";
  unit: ChartUnit;
  /** Money in cents. */
  points: { label: string; value: number }[];
  /** Where the numbers come from. */
  source: string;
}

/** Null when there is nothing to see: fewer than two points, or only zeros. */
export function chartOf(c: Chart): Chart | null {
  const points = c.points.filter((p) => Number.isFinite(p.value) && p.value >= 0).slice(0, c.type === "bar" ? 12 : 90);
  return points.length >= 2 && points.some((p) => p.value > 0) ? { ...c, points } : null;
}

/** The numbers among `values` that stand nowhere in what the assistant had in front of it. */
export function unknownNumbers(values: readonly number[], sources: readonly string[]): number[] {
  const known = new Set<number>();
  for (const s of sources) for (const m of s.matchAll(/\d[\d.,\u202f\u00a0]*\d|\d/g)) known.add(cents(m[0]));
  return values.filter((v) => !known.has(Math.round(v * 100)));
}
