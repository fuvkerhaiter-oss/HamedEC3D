"use client";

import Image, { type ImageLoaderProps, type ImageProps } from "next/image";
import { canOptimize, resizedImageUrl } from "@/lib/catalog/image";

const loader = ({ src, width }: ImageLoaderProps) => resizedImageUrl(src, width);

/**
 * <Image> for uploaded photos. Sizes come from our own /media address instead of the hosting's picture resizer,
 * whose free plan stops at 5,000 pictures a month.
 */
export function MediaImage({ alt, ...props }: Omit<ImageProps, "src" | "loader" | "unoptimized"> & { src: string }) {
  return canOptimize(props.src) ? <Image {...props} alt={alt} loader={loader} /> : <Image {...props} alt={alt} unoptimized />;
}
