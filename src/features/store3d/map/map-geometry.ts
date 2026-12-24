/**
 * Pure geometry for the maps: headings, and shelf labels from the layout's signs. Maps are true top-down views
 * (seen from above, not mirrored): +x to the right (entrance → gate → avenues), +z downwards.
 */
import type { Sign } from "../layout";

/** Heading of the player on the map: angle (radians, canvas convention, 0 = right, +y down) of forward. */
export function mapHeading(yaw: number): number {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  return Math.atan2(fz, fx); // world +z is map down (+y)
}

/** Rotation that turns the map so the player's heading points up (heading-up minimap). */
export const headingUpRotation = (heading: number) => -Math.PI / 2 - heading;

export interface ShelfLabel {
  text: string;
  /** Where to stand in front of the shelf, and the yaw to look at it. */
  x: number;
  z: number;
  yaw: number;
}

/** One label per shelf sign. A sign looks along (sin r, cos r); the shopper stands there and looks back at it. */
export function shelfLabels(signs: Sign[]): ShelfLabel[] {
  return signs.map((s) => ({
    text: s.text,
    x: s.position[0] + Math.sin(s.rotationY) * 1.7,
    z: s.position[2] + Math.cos(s.rotationY) * 1.7,
    yaw: s.rotationY,
  }));
}
