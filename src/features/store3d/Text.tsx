"use client";

/**
 * Text in the 3D store, in the site's own typeface from our own server (public/fonts, SIL OFL). Letters the files don't
 * have (other alphabets in a supporter's name, say) still come from troika's fallback font service.
 */
import type { ComponentProps } from "react";
import { Text as DreiText } from "@react-three/drei";

const REGULAR = "/fonts/bricolage-600.woff";
const BOLD = "/fonts/bricolage-800.woff";

export function Text({ fontWeight, ...props }: ComponentProps<typeof DreiText>) {
  return <DreiText font={Number(fontWeight) >= 700 ? BOLD : REGULAR} {...props} />;
}
