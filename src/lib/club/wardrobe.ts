/**
 * The wardrobe of the rewards club: what a shopper's character can wear and dance, and what opens each piece. A piece is
 * free, opens at a level, or opens at a number of points. Only points EARNED count (like the level), so spending points on
 * vouchers never takes clothes away. Pure (no database, no three.js): the server checks with the same rules the 3D store
 * shows. How the pieces look is in features/store3d/avatar.
 */
import type { ClubProgram } from "./program";

export type Slot = "outfit" | "hat" | "back" | "dance";
export const SLOTS: readonly Slot[] = ["outfit", "hat", "back", "dance"];

/** What opens a piece: nothing (free for everyone), a level of the club (1 = the first), or points earned. */
export type Need = null | { level: number } | { points: number };

export interface Piece {
  id: string;
  slot: Slot;
  name: string;
  note: string;
  need: Need;
  /** Takes the shopper's own colour. */
  tint?: boolean;
  /** Pro piece: shown in gold. */
  pro?: boolean;
}

const outfit = (id: string, name: string, note: string, need: Need, more: Partial<Piece> = {}): Piece => ({ id, slot: "outfit", name, note, need, ...more });
const hat = (id: string, name: string, note: string, need: Need, more: Partial<Piece> = {}): Piece => ({ id, slot: "hat", name, note, need, ...more });
const back = (id: string, name: string, note: string, need: Need, more: Partial<Piece> = {}): Piece => ({ id, slot: "back", name, note, need, ...more });
export type DanceId = "dance" | "wave" | "spin" | "cheer" | "dab" | "laugh" | "robot" | "moonwalk" | "shuffle" | "breakdance" | "royal" | "champion";
const dance = (id: DanceId, name: string, note: string, need: Need, more: Partial<Piece> = {}): Piece => ({ id, slot: "dance", name, note, need, ...more });

/** The first piece of every slot is free: it is what someone wears when nothing else is chosen or allowed. */
export const PIECES: readonly Piece[] = [
  outfit("classic", "City Classic", "A neat jacket for every day", null, { tint: true }),
  outfit("hoodie", "Weekend Hoodie", "Soft hoodie, jeans and sneakers", null, { tint: true }),
  outfit("sport", "Track Team", "Tracksuit with racing stripes", null, { tint: true }),
  outfit("summer", "Summer Day", "Light, bright and ready for the park", null, { tint: true }),
  outfit("rain", "Rainy Walk", "The yellow coat every dog knows", { points: 60 }),
  outfit("explorer", "Explorer", "Pockets for everything, boots for anywhere", { level: 2 }),
  outfit("astronaut", "Moon Walker", "A space suit with working lights", { level: 3 }, { tint: true }),
  outfit("rock", "Rock Star", "Black leather, studs and a chain", { points: 500 }, { tint: true }),
  outfit("gala", "Gala Night", "Dressed for the red carpet", { level: 4 }, { tint: true, pro: true }),
  outfit("royal", "Royal Court", "Velvet, gold braid and a sash", { points: 1000 }, { tint: true, pro: true }),
  outfit("hero", "Paw Hero", "The hero every animal calls for", { points: 1500 }, { tint: true, pro: true }),
  outfit("legend", "Golden Legend", "Gold from head to toe", { level: 5 }, { pro: true }),

  hat("none", "No hat", "Just your hair", null),
  hat("cap", "Cap", "With our paw on the front", null, { tint: true }),
  hat("ears", "Puppy Ears", "Two soft ears on a band", { points: 30 }),
  hat("shades", "Star Shades", "Sunglasses for sunny people", { points: 150 }),
  hat("explorer", "Explorer Hat", "Wide brim, long walks", { level: 2 }),
  hat("headphones", "Headphones", "Your own music, all day", { points: 200 }, { tint: true }),
  hat("topper", "Top Hat", "Tall, black and very polite", { level: 4 }, { pro: true }),
  hat("crown", "Royal Crown", "Gold, pearls and red velvet", { points: 1000 }, { pro: true }),
  hat("laurel", "Golden Laurel", "For winners", { points: 1500 }, { pro: true }),
  hat("diamond", "Diamond Crown", "The rarest thing in the mall", { level: 5 }, { pro: true }),

  back("none", "Nothing", "Hands and back free", null),
  back("pack", "Backpack", "Room for treats", { points: 200 }, { tint: true }),
  back("jetpack", "Jetpack", "Ready for take-off", { level: 3 }),
  back("guitar", "Guitar", "For the encore", { points: 500 }, { tint: true }),
  back("cape", "Cape", "It moves when you move", { level: 4 }, { tint: true, pro: true }),
  back("mantle", "Royal Mantle", "Velvet with an ermine collar", { points: 1000 }, { tint: true, pro: true }),
  back("wings", "Golden Wings", "Only for legends", { level: 5 }, { pro: true }),

  dance("dance", "Disco", "Point to the ceiling", null),
  dance("wave", "Big Wave", "Say hello to everyone", null),
  dance("spin", "Spin", "Round and round", null),
  dance("cheer", "Cheer", "Jump for joy", null),
  dance("dab", "Dab", "Short and cool", null),
  dance("laugh", "Laugh", "Until it hurts", null),
  dance("robot", "Robot", "Every move with a click", { level: 2 }, { pro: true }),
  dance("moonwalk", "Moonwalk", "Forwards while going back", { level: 3 }, { pro: true }),
  dance("shuffle", "Shuffle", "Fast feet, cool face", { points: 500 }, { pro: true }),
  dance("breakdance", "Breakdance", "Windmill and freeze", { level: 4 }, { pro: true }),
  dance("royal", "Royal Bow", "A bow, a wave and a turn", { points: 1000 }, { pro: true }),
  dance("champion", "Champion", "With gold confetti", { level: 5 }, { pro: true }),
];

export const piecesOf = (slot: Slot): Piece[] => PIECES.filter((p) => p.slot === slot);
export const findPiece = (slot: Slot, id: unknown): Piece | null => PIECES.find((p) => p.slot === slot && p.id === id) ?? null;

export type AvatarKind = "woman" | "man";
export const SKINS = ["#fbdcc4", "#f1c9a5", "#dca87c", "#b97f56", "#8a5638", "#5c3826"] as const;
export const HAIRS = ["#231b16", "#3d2317", "#6b3f22", "#a8672f", "#d9a65a", "#b5452c", "#b9b4ac", "#7a4bb0"] as const;
/** Haircuts; the first two are what a man and a woman start with. */
export const CUTS = ["quiff", "bun", "long", "curls"] as const;
export const COLORS = ["#e4572e", "#2e86ab", "#f2a541", "#3bb273", "#7768ae", "#e15fa1", "#17bebb", "#c97b2a", "#5c80bc", "#9bc53d", "#8c1c34", "#16344f", "#23262b", "#ece5d8"] as const;

/** Everything that says what a character looks like. */
export interface Look {
  avatar: AvatarKind;
  outfit: string;
  hat: string;
  back: string;
  /** The dance this shopper does on the champions' stage. */
  dance: string;
  /** Places in SKINS, HAIRS and CUTS. */
  skin: number;
  hair: number;
  cut: number;
  color: string;
}

export const DEFAULT_LOOK: Look = { avatar: "man", outfit: "classic", hat: "none", back: "none", dance: "dance", skin: 1, hair: 0, cut: 0, color: COLORS[1] };

const place = (raw: unknown, list: readonly unknown[], fallback: number): number => (typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw < list.length ? raw : fallback);

/** Anything (another shopper's message, the browser's storage, the database) → a look made of known parts only. */
export function cleanLook(raw: unknown): Look {
  const o = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const avatar: AvatarKind = o.avatar === "woman" ? "woman" : "man";
  const id = (slot: Slot) => findPiece(slot, o[slot])?.id ?? piecesOf(slot)[0]!.id;
  return {
    avatar,
    outfit: id("outfit"),
    hat: id("hat"),
    back: id("back"),
    dance: id("dance"),
    skin: place(o.skin, SKINS, DEFAULT_LOOK.skin),
    hair: place(o.hair, HAIRS, avatar === "woman" ? 1 : 0),
    cut: place(o.cut, CUTS, avatar === "woman" ? 1 : 0),
    color: typeof o.color === "string" && /^#[0-9a-f]{6}$/i.test(o.color) ? o.color.toLowerCase() : DEFAULT_LOOK.color,
  };
}

type Levels = Pick<ClubProgram, "levels">;

/** Points earned that open a piece. A level the owner has removed counts as the highest one there is. */
export function pointsFor(p: Pick<Piece, "need">, program: Levels): number {
  if (!p.need) return 0;
  if ("points" in p.need) return p.need.points;
  return program.levels[Math.min(p.need.level, program.levels.length) - 1]?.from ?? 0;
}
export const isOpen = (p: Pick<Piece, "need">, earned: number, program: Levels): boolean => earned >= pointsFor(p, program);

/** "Explorer · 100 points", "1,000 points" */
export function needText(p: Pick<Piece, "need">, program: Levels): string {
  if (!p.need) return "Free";
  const points = `${pointsFor(p, program).toLocaleString("en")} points`;
  if ("points" in p.need) return points;
  const level = program.levels[Math.min(p.need.level, program.levels.length) - 1];
  return level ? `${level.name} · ${points}` : points;
}

/** The same look with every piece that isn't open yet swapped for the free one. */
export function fitLook(look: Look, earned: number, program: Levels): Look {
  const out = { ...look };
  for (const slot of SLOTS) {
    const p = findPiece(slot, out[slot]);
    if (!p || !isOpen(p, earned, program)) out[slot] = piecesOf(slot)[0]!.id;
  }
  return out;
}

/** The first piece of a look that isn't open yet. */
export function tooEarly(look: Look, earned: number, program: Levels): Piece | null {
  for (const slot of SLOTS) {
    const p = findPiece(slot, look[slot]);
    if (p && !isOpen(p, earned, program)) return p;
  }
  return null;
}

/** What opens next, and how many points are missing. null = everything is open. */
export function nextPieces(earned: number, program: Levels): { points: number; missing: number; pieces: Piece[] } | null {
  const later = PIECES.map((p) => ({ p: p as Piece, points: pointsFor(p, program) })).filter((x) => x.points > earned);
  if (!later.length) return null;
  const points = Math.min(...later.map((x) => x.points));
  return { points, missing: points - earned, pieces: later.filter((x) => x.points === points).map((x) => x.p) };
}

/** Pieces that opened between two totals. */
export const openedBetween = (before: number, after: number, program: Levels): Piece[] =>
  PIECES.filter((p) => !isOpen(p, before, program) && isOpen(p, after, program));

// ───────────────────────── The champions' stage ─────────────────────────

/** Places on the stage and on the board behind it; the first three stand there as characters. */
export const CHAMPION_PLACES = 10;
export const PODIUM = 3;

export interface Champion {
  name: string;
  level: number;
  levelName: string;
  points: number;
  look: Look;
}

export const STAGE_NAME_MIN = 2;
export const STAGE_NAME_MAX = 20;

// Everyone who walks in reads these names. Not a complete list: the shop can also take a name down (Admin → Rewards club).
const REFUSED = ["fuck", "shit", "bitch", "cunt", "nigg", "fagg", "whore", "slut", "rape", "nazi", "hitler", "porn", "penis", "vagin", "dick", "cock", "puta", "puto", "salope", "putain", "merde", "encul", "connard", "connasse", "batard", "nique", "troia", "cazzo", "stronz", "vaffan", "mignott", "frocio", "negro", "negre"];
const RESERVED = ["wego", "admin", "moderator", "support", "official", "staff", "owner"];

/** A name for the stage, or why it can't be used. */
export function checkStageName(raw: unknown): { name: string } | { problem: string } {
  const name = (typeof raw === "string" ? raw : "").normalize("NFC").replace(/\s+/g, " ").trim();
  const letters = [...name];
  if (letters.length < STAGE_NAME_MIN || letters.length > STAGE_NAME_MAX) return { problem: `Choose a name with ${STAGE_NAME_MIN} to ${STAGE_NAME_MAX} letters.` };
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .'’-]*$/u.test(name) || !/\p{L}/u.test(name)) return { problem: "Use letters, numbers and spaces only." };
  if (/\d{5,}/.test(name) || /\.(com|net|org|fr|it|io|shop|store)\b/i.test(name)) return { problem: "Please don't use a phone number or a web address." };
  // "F_u.c k", "sh1t": the same word with other signs in it.
  const plain = name.normalize("NFD").toLowerCase().replace(/[013457]/g, (d) => ({ 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t" })[d] ?? d).replace(/[^\p{L}]/gu, "");
  if (REFUSED.some((w) => plain.includes(w)) || RESERVED.some((w) => plain.includes(w))) return { problem: "Please choose another name." };
  return { name };
}
