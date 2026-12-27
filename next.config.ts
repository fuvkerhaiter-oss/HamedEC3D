import type { NextConfig } from "next";
import { baseSecurityHeaders, privateHeaders, sellerSecurityHeaders } from "./src/lib/security/headers";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Pin the workspace root: a stray lockfile in the user's home directory otherwise confuses Turbopack.
  turbopack: { root: process.cwd() },
  poweredByHeader: false, // don't advertise the framework
  // Security headers (CSP, clickjacking, HSTS, …): src/lib/security/headers.ts. Order/account pages carry signed
  // tokens in the URL: no Referer is sent from them (e.g. when the customer opens a carrier tracking link).
  async headers() {
    const base = baseSecurityHeaders();
    const noReferrer = [{ key: "Referrer-Policy", value: "no-referrer" }, { key: "Cache-Control", value: "private, no-store" }];
    // Big public 3D/audio files (not hashed by the bundler; Next serves /public with max-age=0 by default →
    // a revalidation round-trip on every visit). Browsers keep them for a year, so a returning visitor downloads none
    // of them again. To change one of these files, give it a NEW name (e.g. trolley.v2.glb) and update the code that
    // loads it; tests/unit/public-assets.test.ts fails when a file changes under its old name.
    const publicAsset = [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }];
    return [
      { source: "/:path*", headers: base },
      { source: "/seller/:path*", headers: sellerSecurityHeaders() },
      { source: "/models/:path*", headers: publicAsset },
      { source: "/audio/:path*", headers: publicAsset },
      { source: "/video/:path*", headers: publicAsset },
      { source: "/voice/:path*", headers: publicAsset },
      { source: "/images/:path*", headers: publicAsset },
      { source: "/fonts/:path*", headers: publicAsset },
      { source: "/brand/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
      { source: "/order", headers: noReferrer },
      { source: "/shop-order", headers: noReferrer },
      // Token in the URL, but the page has a plain form: "no-referrer" would send "Origin: null" and the CSRF guard
      // would refuse the button. "same-origin" still never leaks the URL to other sites.
      { source: "/notify", headers: [{ key: "Referrer-Policy", value: "same-origin" }, { key: "Cache-Control", value: "private, no-store" }] },
      { source: "/account/:path*", headers: noReferrer },
      { source: "/admin", headers: privateHeaders },
      { source: "/admin/:path*", headers: privateHeaders },
      { source: "/seller", headers: privateHeaders },
      { source: "/seller/:path*", headers: privateHeaders },
      { source: "/api/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
    ];
  },
  // Privacy-friendly analytics (features/analytics/track.ts): events go to our own /stats path and are forwarded to
  // Plausible, so no third-party script or cookie is used and the CSP stays 'self'. Only when configured.
  async rewrites() {
    if (!process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN) return [];
    const host = (process.env.PLAUSIBLE_HOST ?? "https://plausible.io").replace(/\/+$/, "");
    return [{ source: "/stats/api/event", destination: `${host}/api/event` }];
  },
  images: {
    // The hosting's picture resizer has a monthly allowance (5,000 on the free plan). Only the pictures built into the
    // site use it. Uploaded photos get their sizes from /media (lib/media/url.ts), and nobody else can use it.
    remotePatterns: [],
    localPatterns: [], // Next adds the built-in pictures itself
    minimumCacheTTL: 31536000, // built-in pictures have a new address whenever they change
    // Widths used by our `sizes`; fewer distinct widths = fewer transformations and fewer original fetches.
    deviceSizes: [640, 828, 1080, 1200, 1920],
    imageSizes: [64, 96, 128, 256, 384],
  },
};

export default nextConfig;
