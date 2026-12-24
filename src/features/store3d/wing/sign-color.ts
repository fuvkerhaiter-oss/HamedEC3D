/** Shops with no colour of their own (or a near-black one) get this cheerful house colour on the sign + awning. */
export const HOUSE_SIGN = "#ff5b2e";

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/** Relative luminance (0–1) of #rrggbb. */
export function luminance(hex: string): number {
  const n = /^#([0-9a-f]{6})$/i.exec(hex)?.[1];
  if (!n) return 0;
  const c = (i: number) => linear(parseInt(n.slice(i, i + 2), 16) / 255);
  return 0.2126 * c(0) + 0.7152 * c(2) + 0.0722 * c(4);
}

/** A shop's colour, or the house colour when it is too dark to show on a sign. */
export const signColor = (hex: string): string => (luminance(hex) < 0.06 ? HOUSE_SIGN : hex);
