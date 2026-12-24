/** Walls and fixtures the shopper and trolley collide with (flat floor; see ./collision). */
import { rectsFromBoxes, type Rect } from "./collision";
import { MALL_UNITS, mallColliders, mallShopWalls } from "./env/mall";
import { shopColliders, wallsWithDoorGaps } from "./env/shop-interior";
import { STORE_ENV } from "./env/hall";

/** The entrance hall. */
export const hallObstacles = (): Rect[] => rectsFromBoxes([...STORE_ENV.walls, ...STORE_ENV.fixtures]);

/** The mall. Its empty shops are walk-in show rooms: only a shop its tenant is still setting up is shut. */
export function mallObstaclesFor(shutIds: readonly string[]): Rect[] {
  const open = MALL_UNITS.filter((u) => !shutIds.includes(u.id));
  return rectsFromBoxes([...wallsWithDoorGaps(mallShopWalls(), open), ...mallColliders(), ...open.flatMap(shopColliders)]);
}
