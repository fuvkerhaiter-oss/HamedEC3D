"use client";

/**
 * A chart in Goldie's chat. Names side by side are bars with their number written at the end; time and hours are drawn,
 * with the numbers under the finger or mouse. Every number is also in a table below.
 */
import { useId, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { Chart, ChartUnit } from "@/lib/agent/chart";
import { formatMoney } from "@/lib/money";

/** One series, one colour: checked against white for contrast and colour-blindness. */
const GREEN = "#0a7d4c";
const [W, H] = [336, 150];
const [LEFT, TOP, BOTTOM] = [40, 14, 20];

const say = (v: number, unit: ChartUnit) => (unit === "count" ? v.toLocaleString("en") : unit === "percent" ? `${v.toLocaleString("en")}%` : formatMoney({ amount: v, currency: unit }));
/** On the axis: round and short. */
const tick = (v: number, unit: ChartUnit) => {
  const n = unit === "EUR" || unit === "USD" ? v / 100 : v;
  const s = new Intl.NumberFormat("en", { notation: n >= 10_000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(n);
  return unit === "percent" ? `${s}%` : unit === "EUR" ? `€${s}` : unit === "USD" ? `$${s}` : s;
};
/** The next clean number up. Things that are counted get an even one, so the middle of the axis is a whole number too. */
function roof(max: number, unit: ChartUnit): number {
  const p = 10 ** Math.floor(Math.log10(max));
  return (unit === "count" && p <= 1 ? [2, 4, 6, 8, 10] : [1, 2, 4, 6, 8, 10]).map((k) => k * p).find((v) => v >= max)!;
}
/** "2026-12-24" → "24 Dec", "2026-12" → "Dec 2026". */
function day(label: string): string {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(label);
  if (!m) return label;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3] ?? 1)));
  return d.toLocaleDateString("en-GB", { timeZone: "UTC", month: "short", ...(m[3] ? { day: "numeric" } : { year: "numeric" }) });
}

export function ChartCard({ chart }: { chart: Chart }) {
  const { title, type, unit, points, source } = chart;
  return (
    <figure className="rounded-xl bg-white p-4 ring-1 ring-line">
      <figcaption className="font-semibold leading-snug">{title}</figcaption>
      {type === "bar" ? <Bars points={points} unit={unit} /> : <Plot chart={chart} />}
      <p className="mt-3 text-xs text-ink-soft">{source}</p>
      {type !== "bar" && (
        <details className="mt-1 text-sm">
          <summary className="cursor-pointer text-xs font-semibold text-ink-soft underline underline-offset-2">Show the numbers</summary>
          <div className="mt-2 max-h-48 overflow-y-auto">
            <table className="w-full text-left tabular-nums"><tbody>{points.map((p) => <tr key={p.label} className="border-t border-line"><th scope="row" className="py-1 font-normal text-ink-soft">{day(p.label)}</th><td className="py-1 text-right font-semibold">{say(p.value, unit)}</td></tr>)}</tbody></table>
          </div>
        </details>
      )}
    </figure>
  );
}

function Bars({ points, unit }: { points: Chart["points"]; unit: ChartUnit }) {
  const max = Math.max(...points.map((p) => p.value));
  return (
    <ul className="mt-3 space-y-2.5 text-sm">
      {points.map((p, i) => (
        <li key={i}>
          <span className="flex items-baseline justify-between gap-3"><span dir="auto" className="min-w-0 truncate" title={p.label}>{p.label}</span><b className="shrink-0 tabular-nums">{say(p.value, unit)}</b></span>
          <span aria-hidden className="mt-1 block h-2.5 rounded-r bg-sand"><span className="block h-full origin-left rounded-r motion-safe:animate-[vsw-bar_.5s_ease-out]" style={{ width: `${Math.max(p.value ? 1.5 : 0, (p.value / max) * 100)}%`, background: GREEN }} /></span>
        </li>
      ))}
    </ul>
  );
}

function Plot({ chart: { title, type, unit, points } }: { chart: Chart }) {
  const [at, setAt] = useState<number | null>(null);
  const label = useId();
  const top = roof(Math.max(...points.map((p) => p.value)), unit);
  const [w, h] = [W - LEFT - 8, H - TOP - BOTTOM];
  const columns = type === "columns";
  const slot = w / points.length;
  const x = (i: number) => LEFT + (columns ? slot * (i + 0.5) : (w * i) / (points.length - 1));
  const y = (v: number) => TOP + h - (v / top) * h;
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join("");
  const shown = at ?? null;
  const near = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W - LEFT;
    setAt(Math.max(0, Math.min(points.length - 1, columns ? Math.floor(px / slot) : Math.round((px / w) * (points.length - 1)))));
  };
  const onKey = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    setAt((v) => Math.max(0, Math.min(points.length - 1, (v ?? (step > 0 ? -1 : points.length)) + step)));
  };
  const best = points.reduce((a, b, i) => (b.value > points[a]!.value ? i : a), 0);
  const point = points[shown ?? best]!;
  const mark = shown ?? best;
  return (
    <div className="mt-1">
      {/* What is read off the chart: the highest point, or the one under the finger. */}
      <p id={label} aria-live="polite" className="flex items-baseline gap-2 text-sm"><b className="font-display text-xl tabular-nums">{say(point.value, unit)}</b><span className="text-ink-soft">{day(point.label)}{shown === null ? " (highest)" : ""}</span></p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 w-full touch-pan-y select-none" role="img" aria-label={`${title}. Use the arrow keys to read each value.`} aria-describedby={label} tabIndex={0} onPointerMove={near} onPointerDown={near} onPointerLeave={() => setAt(null)} onKeyDown={onKey} onBlur={() => setAt(null)}>
        {[0, 0.5, 1].map((k) => (
          <g key={k}>
            <line x1={LEFT} x2={W - 8} y1={y(top * k)} y2={y(top * k)} stroke="var(--color-line)" />
            <text x={LEFT - 6} y={y(top * k) + 3.5} textAnchor="end" fontSize="10.5" fill="var(--color-ink-soft)">{tick(top * k, unit)}</text>
          </g>
        ))}
        {columns ? points.map((p, i) => {
          const cw = Math.min(24, slot - 2);
          const ch = (p.value / top) * h;
          const r = Math.min(3, cw / 2, ch);
          return ch > 0 && <path key={i} d={`M${x(i) - cw / 2} ${TOP + h}v${-(ch - r)}q0 ${-r} ${r} ${-r}h${cw - 2 * r}q${r} 0 ${r} ${r}v${ch - r}z`} fill={GREEN} opacity={shown === null || shown === i ? 1 : 0.45} />;
        }) : (
          <>
            <path d={`${line}L${x(points.length - 1)} ${TOP + h}L${LEFT} ${TOP + h}z`} fill={GREEN} opacity="0.1" />
            <path d={line} fill="none" stroke={GREEN} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            {shown !== null && <line x1={x(mark)} x2={x(mark)} y1={TOP} y2={TOP + h} stroke="var(--color-ink-soft)" />}
            <circle cx={x(mark)} cy={y(point.value)} r="4.5" fill={GREEN} stroke="#fff" strokeWidth="2" />
          </>
        )}
        {[0, Math.floor((points.length - 1) / 2), points.length - 1].filter((v, i, a) => a.indexOf(v) === i).map((i, n, all) => (
          <text key={i} x={n === 0 ? LEFT : n === all.length - 1 ? W - 8 : x(i)} y={H - 5} textAnchor={n === 0 ? "start" : n === all.length - 1 ? "end" : "middle"} fontSize="10.5" fill="var(--color-ink-soft)">{day(points[i]!.label)}</text>
        ))}
      </svg>
    </div>
  );
}
