/**
 * The mall's floor plan as SVG shapes, in metres. No state and no browser code, so it renders on the server too.
 * Everything someone can pick carries `data-place` (ids from store3d/map/places).
 */
import { memo } from "react";
import {
  BEDS, brandLines, CHECKOUT, ENTRANCE, FIXTURES, FLOORS, KIOSKS, NAMES, RUNS, SEATS, SIGHTS, TREES, type PlanRect, type Tile,
} from "./plan-data";

export const PLAN = {
  ground: "#e7e4d8",
  shadow: "#cfcab9",
  wall: "#2b332f",
  hall: "#fdf3d9",
  golden: "#fbeecb",
  garden: "#e0edd8",
  court: "#f3ecdc",
  lawn: "#9fcb82",
  shelf: "#c9c2b0",
  ink: "#0d0f0e",
  soft: "#5b615d",
  leaf: "#4f9a56",
  leafLight: "#7dbf72",
  water: "#6cc3e6",
  amber: "#f7c416",
  brand: "#12392b",
  red: "#e4342b",
} as const;

const FONT = "var(--font-bricolage), system-ui, sans-serif";
const R = (r: PlanRect) => ({ x: r.x, y: r.y, width: r.w, height: r.h });
const grow = (r: PlanRect, d: number): PlanRect => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d });
const n = (v: number) => Math.round(v * 100) / 100;

function ShopTile({ t }: { t: Tile }) {
  const cx = t.x + t.w / 2;
  const cy = t.y + t.h / 2;
  const big = t.w > 12;
  const text = t.free ? t.color : "#ffffff";
  // Striped awning over the door, on the floor side of the tile.
  const y = t.door.dir > 0 ? t.y + t.h - 1.5 : t.y;
  const stripes = 6;
  const aw = big ? 6 : t.w - 1.6;
  const ax = t.door.x - aw / 2;
  const lines = t.brand ? brandLines(t.brand, big ? 12 : 9) : ["For rent"];
  const size = t.brand ? (Math.max(...lines.map((l) => l.length)) > 8 ? 1.65 : 1.95) : 1.35;
  const away = -t.door.dir * 0.8; // text sits a little away from the awning
  return (
    <g data-place={t.unit.id} className="plan-shop" style={{ cursor: "pointer" }}>
      <rect {...R(t)} rx={1.1} fill={t.free ? "#ffffff" : t.color} stroke={t.color} strokeWidth={t.free ? 0.32 : 0.2} />
      {t.free && <rect {...R(t)} rx={1.1} fill={t.color} opacity={0.13} />}
      {Array.from({ length: stripes }, (_, i) => (
        <rect key={i} x={n(ax + (i * aw) / stripes)} y={y} width={n(aw / stripes + 0.02)} height={1.5} fill={i % 2 ? "#ffffff" : t.free ? t.color : PLAN.amber} />
      ))}
      <text x={cx} y={cy + away - (t.brand ? 2.2 : 0.55)} textAnchor="middle" fontFamily={FONT} fontWeight={800} fontSize={t.brand ? 2.1 : big ? 5 : 4} fill={text} opacity={t.brand ? 0.75 : 1}>
        {t.num}
      </text>
      {lines.map((l, i) => (
        <text key={i} x={cx} y={cy + away + (t.brand ? 0.7 : 1.9) + i * size * 1.1} textAnchor="middle" fontFamily={FONT} fontWeight={t.brand ? 800 : 700} fontSize={size} fill={text}>
          {l}
        </text>
      ))}
    </g>
  );
}

function Tree({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g>
      <circle cx={x + 0.25} cy={y + 0.35} r={r} fill="#000" opacity={0.12} />
      <circle cx={x} cy={y} r={r} fill={PLAN.leaf} />
      <circle cx={n(x - r * 0.28)} cy={n(y - r * 0.3)} r={n(r * 0.56)} fill={PLAN.leafLight} />
    </g>
  );
}

/** Round badge with a small picture, for things that are not shops. */
function Badge({ place, x, y, fill, children }: { place: string; x: number; y: number; fill: string; children: React.ReactNode }) {
  return (
    <g data-place={place} transform={`translate(${n(x)} ${n(y)})`} style={{ cursor: "pointer" }}>
      <circle r={1.5} cx={0.15} cy={0.25} fill="#000" opacity={0.14} />
      <circle r={1.5} fill={fill} stroke="#fff" strokeWidth={0.28} />
      <g fill="none" stroke="#fff" strokeWidth={0.26} strokeLinecap="round" strokeLinejoin="round">{children}</g>
    </g>
  );
}

/** Floors, shelves, plants and names: never changes. */
const Building = memo(function Building() {
  const rooms = [FLOORS.hall, FLOORS.gate, FLOORS.golden, FLOORS.garden, ...FLOORS.courts];
  const { dog, duck, champions, fountain, gifts, paw, bone, wheel, supporters, updates, tree } = SIGHTS;
  return (
    <>
      {/* Outer walls: every room a little larger in the wall colour, then the floors on top. */}
      <g fill={PLAN.wall}>{rooms.map((r, i) => <rect key={i} {...R(grow(r, 0.45))} rx={0.4} />)}</g>
      <rect {...R(FLOORS.hall)} fill={PLAN.hall} />
      <rect {...R(FLOORS.golden)} fill={PLAN.golden} />
      <rect {...R(FLOORS.garden)} fill={PLAN.garden} />
      {FLOORS.courts.map((r, i) => <rect key={i} {...R(r)} fill={PLAN.court} />)}
      <rect {...R(FLOORS.gate)} fill={PLAN.amber} />
      {/* Inlaid borders of the avenues and courts. */}
      <g fill="none" strokeWidth={0.22}>
        <rect {...R(grow(FLOORS.hall, -1.1))} rx={0.8} stroke="#e2c472" />
        <circle cx={dog.x} cy={dog.y} r={6.1} stroke="#e2c472" />
        <rect {...R(grow(FLOORS.golden, -1.5))} rx={0.8} stroke="#e2c472" />
        <rect {...R(grow(FLOORS.garden, -1.5))} rx={0.8} stroke="#b3d1a3" />
        {FLOORS.courts.map((r, i) => <rect key={i} {...R(grow(r, -1.3))} rx={0.8} stroke="#ddd0b2" />)}
      </g>

      {/* Entrance hall: shelves, till, doors, the golden dog and the duck on their stages. */}
      <g fill={PLAN.shelf}>
        {FIXTURES.map((r, i) => <rect key={i} {...R(r)} opacity={0.6} />)}
        {RUNS.map((r, i) => <rect key={i} {...R(r)} rx={0.25} stroke="#a59d88" strokeWidth={0.12} />)}
      </g>
      {CHECKOUT && <rect {...R(CHECKOUT)} rx={0.3} fill="#2f8f5b" data-place="checkout" />}
      <rect x={ENTRANCE.x - 0.5} y={ENTRANCE.z0} width={0.9} height={ENTRANCE.z1 - ENTRANCE.z0} fill="#2f8f5b" data-place="entrance" />
      <circle cx={duck.x} cy={duck.y} r={duck.r} fill="#fff" stroke="#cdbf9c" strokeWidth={0.25} />
      <g transform={`translate(${duck.x} ${duck.y})`}>
        <ellipse cx={0.1} cy={0.3} rx={0.85} ry={0.55} fill={PLAN.amber} />
        <circle cx={-0.45} cy={-0.35} r={0.42} fill={PLAN.amber} />
        <path d="M-.82 -.42L-1.2 -.25L-.8 -.12Z" fill="#f07a1a" />
      </g>
      <g data-place="champions" style={{ cursor: "pointer" }} transform={`translate(${champions.x} ${champions.y})`}>
        <circle r={1.5} fill={PLAN.brand} stroke="#e2c472" strokeWidth={0.25} />
        <path d="M-.85 .5L-1 -.45L-.45 -.05L0 -.75L.45 -.05L1 -.45L.85 .5Z" fill={PLAN.amber} />
      </g>
      <g data-place="dog" style={{ cursor: "pointer" }}>
        <circle cx={dog.x + 0.2} cy={dog.y + 0.3} r={dog.r + 0.5} fill="#000" opacity={0.12} />
        <circle cx={dog.x} cy={dog.y} r={dog.r + 0.5} fill={PLAN.brand} stroke="#e2c472" strokeWidth={0.4} />
        <g transform={`translate(${dog.x - 0.1} ${dog.y + 0.15}) scale(1.02)`} stroke={PLAN.amber} strokeLinecap="round" fill="none">
          <path d="M-.95 .1H.55" strokeWidth={0.85} />
          <path d="M-1.05 .45V1.45M.6 .45V1.45M.7 -.1L.95 -.95M-1.2 -.2L-1.55 -1" strokeWidth={0.55} />
          <path d="M1 -1.05H1.75M.9 -1.35L.6 -1.95" strokeWidth={0.62} />
        </g>
      </g>

      {/* Pet park. */}
      <g data-place="park" style={{ cursor: "pointer" }}>
        <rect {...R(FLOORS.lawn)} rx={1.2} fill={PLAN.lawn} stroke="#fff" strokeWidth={0.3} strokeDasharray="0.9 0.45" />
        <path d={`M ${FLOORS.lawn.x + FLOORS.lawn.w / 2} ${FLOORS.lawn.y} q 2.4 6.5 0 13 t 0 13`} fill="none" stroke="#e9dcb8" strokeWidth={1.5} strokeLinecap="round" />
      </g>

      {BEDS.map((r, i) => (
        <g key={i}>
          <rect {...R(r)} rx={0.9} fill={PLAN.leaf} stroke="#fff" strokeWidth={0.25} />
          {[0.22, 0.5, 0.78].map((k) => <circle key={k} cx={n(r.x + r.w * k)} cy={n(r.y + r.h / 2)} r={0.75} fill={k === 0.5 ? "#f2a7b8" : PLAN.leafLight} />)}
        </g>
      ))}
      <g fill="#a9773f">{SEATS.map((r, i) => <rect key={i} {...R(r)} rx={0.2} />)}</g>
      {TREES.map((t, i) => <Tree key={i} {...t} />)}

      <g data-place="fountain" style={{ cursor: "pointer" }}>
        <circle cx={fountain.x} cy={fountain.y} r={fountain.r} fill="#ffffff" stroke="#cdbf9c" strokeWidth={0.35} />
        <circle cx={fountain.x} cy={fountain.y} r={fountain.r - 0.7} fill={PLAN.water} />
        <circle cx={fountain.x} cy={fountain.y} r={fountain.r - 2} fill="none" stroke="#fff" strokeWidth={0.22} opacity={0.8} />
        <circle cx={fountain.x} cy={fountain.y} r={0.9} fill="#fff" />
      </g>
      <g data-place="welcome" style={{ cursor: "pointer" }}>
        <circle cx={gifts.x} cy={gifts.y} r={gifts.r + 0.5} fill="#fff" stroke="#cdbf9c" strokeWidth={0.3} />
        <rect x={gifts.x - 1.5} y={gifts.y - 1.5} width={3} height={3} rx={0.3} fill={PLAN.red} />
        <path d={`M ${gifts.x} ${gifts.y - 1.5} v 3 M ${gifts.x - 1.5} ${gifts.y} h 3`} stroke={PLAN.amber} strokeWidth={0.55} />
      </g>
      <g data-place="golden" style={{ cursor: "pointer" }} fill="#c98b22">
        <circle cx={paw.x} cy={paw.y} r={2.3} fill="#fff" stroke="#cdbf9c" strokeWidth={0.3} />
        <ellipse cx={paw.x} cy={paw.y + 0.55} rx={0.95} ry={0.75} />
        {[[-1.05, -0.15], [-0.4, -0.85], [0.4, -0.85], [1.05, -0.15]].map(([dx, dy], i) => <circle key={i} cx={paw.x + dx!} cy={paw.y + dy!} r={0.38} />)}
      </g>
      <g data-place="garden" style={{ cursor: "pointer" }} fill="#c98b22">
        <circle cx={bone.x} cy={bone.y} r={2.3} fill="#fff" stroke="#cdbf9c" strokeWidth={0.3} />
        <rect x={bone.x - 1} y={bone.y - 0.28} width={2} height={0.56} />
        {[[-1, -0.35], [-1, 0.35], [1, -0.35], [1, 0.35]].map(([dx, dy], i) => <circle key={i} cx={bone.x + dx!} cy={bone.y + dy!} r={0.42} />)}
      </g>

      <Badge place="wheel" x={wheel.x} y={wheel.y - 0.6} fill="#c98b22"><circle r={0.8} /><path d="M0 -.8V.8M-.8 0H.8M-.56 -.56L.56 .56M.56 -.56L-.56 .56" /></Badge>
      <Badge place="supporters" x={supporters.x + 0.6} y={supporters.y} fill="#a04a5e"><path d="M0 .75C-1.5 -.2 -.7 -1 0 -.3C.7 -1 1.5 -.2 0 .75Z" fill="#fff" stroke="none" /></Badge>
      <Badge place="updates" x={updates.x} y={updates.y - 0.9} fill="#27456f"><path d="M-.8 -.3V.35H-.4L.5 .8V-.75L-.4 -.3Z" fill="#fff" stroke="none" /></Badge>
      {tree && <Badge place="tree" x={tree.x} y={tree.y} fill="#1f5a45"><path d="M0 -.95L.75 .1H.35L.85 .8H-.85L-.35 .1H-.75Z" fill="#fff" stroke="none" /></Badge>}
      {KIOSKS.map((k, i) => (
        <g key={i} transform={`translate(${k.x} ${k.y})`}>
          <rect x={-0.95} y={-0.95} width={1.9} height={1.9} rx={0.45} fill={PLAN.brand} />
          <text y={0.62} textAnchor="middle" fontFamily={FONT} fontWeight={800} fontSize={1.7} fill={PLAN.amber}>i</text>
        </g>
      ))}

      <g fontFamily={FONT} fontWeight={800} textAnchor="middle" fill={PLAN.ink}>
        {NAMES.map((t, i) => (
          <text key={i} data-place={t.place} fontSize={t.size} fill={t.place === "garden" || t.place === "park" ? "#2c6a3e" : t.place === "golden" ? "#8a6414" : PLAN.soft} transform={`translate(${t.x} ${t.y})`} dy="0.35em" letterSpacing={0.12} style={{ cursor: "pointer" }}>
            {t.text}
          </text>
        ))}
      </g>
      <g fontFamily={FONT} fontWeight={800} textAnchor="middle" pointerEvents="none">
        <text transform={`translate(${ENTRANCE.x - 2.2} ${(ENTRANCE.z0 + ENTRANCE.z1) / 2}) rotate(-90)`} fontSize={1.9} fill="#24734a">Entrance</text>
        <path d={`M ${ENTRANCE.x - 0.9} ${(ENTRANCE.z0 + ENTRANCE.z1) / 2} l -.9 -.8 v 1.6 z`} fill="#24734a" />
      </g>
    </>
  );
});

export function PlanArt({ tiles }: { tiles: Tile[] }) {
  return (
    <>
      {/* Soft shadow of the whole building. */}
      <g fill={PLAN.shadow} transform="translate(0.9 1.4)">
        {[FLOORS.hall, FLOORS.gate].map((r, i) => <rect key={i} {...R(grow(r, 0.45))} rx={0.6} />)}
        <rect x={FLOORS.golden.x - 0.45} y={FLOORS.golden.y - 0.45} width={FLOORS.golden.w + 0.9} height={FLOORS.garden.y + FLOORS.garden.h - FLOORS.golden.y + 0.9} rx={0.6} />
        {tiles.map((t) => <rect key={t.unit.id} {...R(t)} rx={1.1} />)}
      </g>
      {/* Service area between the two avenues' back-to-back shops. */}
      <g fill="#d9d4c5">
        <rect x={34.2} y={10.7} width={3.3} height={32} />
        <rect x={51.5} y={9.7} width={40} height={33} />
        <rect x={107.5} y={9.7} width={40} height={33} />
      </g>
      {tiles.map((t) => <ShopTile key={t.unit.id} t={t} />)}
      <Building />
    </>
  );
}
