/** Types for the layout of the store's own room: walls, fixtures and the shelves products stand on. */
export type Vec3 = [number, number, number];

export interface Box {
  min: Vec3;
  max: Vec3;
}

/** One side of a gondola run: products stand on `boards` between `frontEdge` and `backEdge`, facing `normal`. */
export interface ShelfFace {
  id: string;
  run: string;
  normal: Vec3; // unit vector the product fronts face (into the aisle)
  frontEdge: number; // coordinate along the normal axis of the shelf lip
  backEdge: number; // coordinate of the center divider
  bays: [number, number][]; // usable spans along the face (between uprights)
  boards: number[]; // board top-surface heights (m)
  clearance: number; // vertical space per board
  /** Where the shelf's department name hangs (wall shelves; facing aisles get their signs at both ends). */
  sign?: Vec3;
}

export interface EnvLayout {
  source: string;
  interior: Box;
  ceilingY: number;
  walls: Box[];
  fixtures: Box[];
  runs: { id: string; box: Box }[];
  faces: ShelfFace[];
  checkout: Box | null;
}
