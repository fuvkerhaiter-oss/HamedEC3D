/**
 * Image imports (`import logo from "@/assets/x.webp"`) without relying on next-env.d.ts, which is git-ignored and
 * missing in a fresh clone (CI). Same shape as Next's own declarations.
 */
type NextStaticImage = import("next/image").StaticImageData;
declare module "*.webp" { const content: NextStaticImage; export default content; }
declare module "*.png" { const content: NextStaticImage; export default content; }
declare module "*.jpg" { const content: NextStaticImage; export default content; }
declare module "*.jpeg" { const content: NextStaticImage; export default content; }
declare module "*.avif" { const content: NextStaticImage; export default content; }
declare module "*.svg" { const content: NextStaticImage; export default content; }
