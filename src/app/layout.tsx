import type { Metadata, Viewport } from "next";
import { signFontVariables } from "./sign-fonts";
import { Bricolage_Grotesque, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { Providers } from "@/components/Providers";
import { SITE_NAME, siteUrl } from "@/lib/seo/site";
import "./globals.css";

// Display: bold, characterful grotesk for headlines. Body: clean professional sans. Mono: labels, prices, indices.
const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage", display: "swap" });
const sans = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap", weight: ["400", "500"] });

// Search-engine ownership checks (Search Console / Bing Webmaster Tools): set the tokens in the environment.
const verification: Metadata["verification"] = {
  ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } : {}),
  ...(process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION ? { other: { "msvalidate.01": process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION } } : {}),
};

// Defaults only. Every indexable page sets its own title, description and canonical (a canonical here would be
// inherited by pages that forget theirs and point them all at the homepage). Share image: app/opengraph-image.jpg.
export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: `${SITE_NAME} · Online Pet Store & 3D Store`, template: `%s · ${SITE_NAME}` },
  description: "WEGO SHIIIP is an online pet store: products for dogs, cats and their families. Shop by list or walk our interactive 3D store in your browser. Prices in EUR and USD, delivered across the EU and the USA.",
  applicationName: SITE_NAME,
  formatDetection: { telephone: false, address: false, email: false },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "en",
    title: `${SITE_NAME} · Happy Family, Happy Animals`,
    description: "Pet products for dogs, cats and their families. Shop online or walk our interactive 3D pet store in your browser. Delivered across the EU and the USA.",
  },
  twitter: { card: "summary_large_image" },
  ...(Object.keys(verification).length ? { verification } : {}),
};

export const viewport: Viewport = { themeColor: "#0d0f0e" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable} ${signFontVariables}`} suppressHydrationWarning>
      {/* Browser extensions inject attributes on <body> (e.g. location="…") before hydration. */}
      <body className="min-h-dvh font-sans antialiased" suppressHydrationWarning>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
