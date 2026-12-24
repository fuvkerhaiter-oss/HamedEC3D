/** Files the entrance loads on a first visit (more keep arriving while the visitor walks). Only sets the pace of the counter. */
export const FIRST_FILES = 20;

/**
 * How far the doors are open, 0–100, from what is really done: files that arrived (`loaded` counts every one since the
 * page opened) make the first half, building the hall (`built`, 0–1, see SceneReady) the second. Stays below 100
 * until the first room can be shown, and `before` keeps it from running backwards when another batch starts.
 */
export function doorProgress(before: number, loaded: number, built: number, open: boolean): number {
  if (open) return 100;
  return Math.max(before, Math.round(4 + 46 * Math.min(1, loaded / FIRST_FILES) + 48 * Math.min(1, built)));
}
