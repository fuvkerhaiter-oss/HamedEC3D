/** Where the shopper's body is. The camera is there too, except while they dance: then it looks at them from the front. */
export const self = {
  x: 0,
  /** Eye height (m). */
  y: 1.6,
  z: 0,
  /** What the shopper stands on (m). */
  floor: 0,
  /** Where their trolley points. */
  yaw: 0,
  /** Where the dancing character looks. */
  face: 0,
  /** Where they are seen dancing: where they stand, or a few steps ahead if there is no room for the camera. */
  danceX: 0,
  danceZ: 0,
  /** 0 = seen through their own eyes, 1 = seen from the front. */
  shown: 0,
};
