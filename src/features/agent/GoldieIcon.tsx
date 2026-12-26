import type { StaticImageData } from "next/image";
import goldie from "@/assets/agent/goldie.svg";

/** Goldie's app icon (docs/brand/goldie, made in Figma). Decoration: the name always stands beside it. */
export function GoldieIcon({ size, className = "" }: { size: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- a 5 KB vector file, nothing to optimise
  return <img src={(goldie as StaticImageData).src} alt="" width={size} height={size} className={`shrink-0 ${className}`} />;
}
