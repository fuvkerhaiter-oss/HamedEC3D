/** The floor plan as a picture (landing page) or as a shop picker (booking page): same drawing as the map in the store. */
import type { PublicShop } from "@/features/rentals/format";
import { PLAN, PlanArt } from "./PlanArt";
import { planTiles, SITE, SITE_H, SITE_W, type Tile } from "./plan-data";

const byId = (shops: readonly PublicShop[]) => new Map(shops.map((s) => [s.id, s]));

export function MallPlan({ shops, label, selected, onPick, className = "" }: {
  shops: readonly PublicShop[];
  /** Text alternative of the picture. */
  label: string;
  selected?: string | null;
  onPick?: (shopId: string) => void;
  className?: string;
}) {
  const tiles = planTiles(byId(shops));
  const on = tiles.find((t) => t.unit.id === selected);
  return (
    <svg
      viewBox={`${SITE.minX} ${SITE.minZ} ${SITE_W} ${SITE_H}`}
      role="img"
      aria-label={label}
      className={`block h-auto w-full ${onPick ? "mall-plan-pick" : "pointer-events-none"} ${className}`}
      onClick={onPick && ((e) => {
        const id = (e.target as Element).closest("[data-place]")?.getAttribute("data-place");
        if (id && tiles.some((t) => t.unit.id === id && t.free)) onPick(id);
      })}
    >
      <PlanArt tiles={tiles} />
      {on && <Chosen t={on} />}
    </svg>
  );
}

function Chosen({ t }: { t: Tile }) {
  const x = t.x + t.w / 2;
  const y = t.y + t.h * (t.door.dir > 0 ? 0.24 : 0.34);
  return (
    <g pointerEvents="none">
      <rect x={t.x - 0.6} y={t.y - 0.6} width={t.w + 1.2} height={t.h + 1.2} rx={1.6} fill="none" stroke={PLAN.ink} strokeWidth={2.2} />
      <rect x={t.x - 0.6} y={t.y - 0.6} width={t.w + 1.2} height={t.h + 1.2} rx={1.6} fill="none" stroke={PLAN.amber} strokeWidth={1.3} />
      <path transform={`translate(${x} ${y})`} d="M0 0C-1 -2.4 -2.7 -3.6 -2.7 -5.6A2.7 2.7 0 0 1 2.7 -5.6C2.7 -3.6 1 -2.4 0 0Z" fill={PLAN.red} stroke="#fff" strokeWidth={0.4} />
      <circle cx={x} cy={y - 5.5} r={1.05} fill="#fff" />
    </g>
  );
}
