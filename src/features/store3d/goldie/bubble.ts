/** Where Goldie's speech bubble goes on the screen: over his head, inside the picture, clear of the map. Pure (tested). */
export interface BubbleSpot {
  left: number;
  top: number;
  /** Where the little point sits, measured along the side it is on. */
  tail: number;
  side: "down" | "left" | "right";
}
export interface Screen {
  w: number;
  h: number;
  /** Kept free at the top and at the bottom (buttons, joystick). */
  top: number;
  bottom: number;
  /** The round map: [left, top, right, bottom]. */
  map: readonly [number, number, number, number];
}
const EDGE = 12;
const GAP = 16; // from the point to his ears
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(Math.max(lo, hi), v));

/** `head`: his ears on the screen; null = out of the picture, then `toRight` says on which side he is. */
export function placeBubble(head: { x: number; y: number } | null, toRight: boolean, w: number, h: number, s: Screen): BubbleSpot {
  const lowest = s.h - s.bottom - h;
  const off = !head || head.x < 0 || head.x > s.w || head.y > s.h + 40;
  let left: number, top: number, side: BubbleSpot["side"], tail: number;
  if (off) {
    const right = head ? head.x > s.w / 2 : toRight;
    left = right ? s.w - w - EDGE - GAP : EDGE + GAP;
    top = clamp(s.h * 0.45 - h / 2, s.top, lowest);
    side = right ? "right" : "left";
    tail = h / 2;
  } else if (head.y - GAP - h >= s.top) {
    left = clamp(head.x - w * 0.42, EDGE, s.w - w - EDGE);
    top = Math.min(head.y - GAP - h, lowest);
    side = "down";
    tail = clamp(head.x - left, 26, w - 26);
  } else {
    // He is close and there is no room above his ears: beside his head, on the wider side.
    const right = head.x < s.w / 2;
    left = right ? head.x + 56 : head.x - 56 - w;
    left = clamp(left, EDGE, s.w - w - EDGE);
    top = clamp(head.y - h * 0.4, s.top, lowest);
    side = right ? "left" : "right";
    tail = clamp(head.y - top, 26, h - 26);
  }
  // Not over the map: to its side, or under it when there is no room.
  const [ml, mt, mr, mb] = s.map;
  if (left < mr && left + w > ml && top < mb && top + h > mt) {
    const beside = ml > s.w / 2 ? ml - w - EDGE : mr + EDGE;
    if (beside >= EDGE && beside + w <= s.w - EDGE) left = beside;
    else top = clamp(mb + EDGE, s.top, Math.max(lowest, mb + EDGE));
    if (side === "down" && head) tail = clamp(head.x - left, 26, w - 26);
  }
  return { left, top, tail, side };
}

/** The bubble on the page (GoldieSays) and its size; Goldie.tsx moves it with every picture. */
export const bubble: { el: HTMLDivElement | null; w: number; h: number; fresh: boolean } = { el: null, w: 0, h: 0, fresh: true };
