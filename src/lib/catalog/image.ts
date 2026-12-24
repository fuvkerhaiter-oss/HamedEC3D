import { MEDIA_WIDTHS } from "../media/url";

/** Photos we can make smaller copies of (our own /media address). External and local development images are used as they are. */
export function canOptimize(url: string): boolean {
  return /^\/media\/(products|product-images)\//.test(url);
}

/** Address of a smaller copy: the next width we make that is at least `width`. Other images are returned unchanged. */
export function resizedImageUrl(url: string, width: number): string {
  if (!canOptimize(url)) return url;
  return url.replace("/media/", `/media/w${MEDIA_WIDTHS.find((w) => w >= width) ?? MEDIA_WIDTHS.at(-1)}/`);
}
