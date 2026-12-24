/**
 * Dances and gestures of the shoppers. What opens each one is in lib/club/wardrobe.ts, how it moves in avatar/dances.ts.
 * Pure data + validation (safe to share between UI, networking, and 3D avatar animation).
 */
import { findPiece, piecesOf, type DanceId, type Need } from "@/lib/club/wardrobe";
import { danceLength } from "../avatar/dances";

export type EmoteId = DanceId;

export interface EmoteDef {
  id: EmoteId;
  /** Number key ("" = only in the tray) and its KeyboardEvent.code, which is the same place on every keyboard. */
  key: string;
  code: string;
  label: string;
  /** Short label above other shoppers' heads. */
  badge: string;
  need: Need;
}

const KEYS = "1234567890";

export const EMOTES: readonly EmoteDef[] = piecesOf("dance").map((p, i) => ({
  id: p.id as EmoteId,
  key: KEYS[i] ?? "",
  code: KEYS[i] ? `Digit${KEYS[i]}` : "",
  label: p.name,
  badge: `${p.name.toUpperCase()}!`,
  need: p.need,
}));

const LEAST_MS = 4600;
/** Whole rounds of the dance, for about five seconds or longer. */
export const emoteMs = (id: EmoteId): number => {
  const round = danceLength(id) * 1000;
  return Math.ceil(LEAST_MS / round) * round;
};

export function cleanEmote(raw: unknown): EmoteId | null {
  return (findPiece("dance", raw)?.id as EmoteId | undefined) ?? null;
}

export function emoteDef(id: EmoteId): EmoteDef {
  return EMOTES.find((e) => e.id === id) ?? EMOTES[0]!;
}
