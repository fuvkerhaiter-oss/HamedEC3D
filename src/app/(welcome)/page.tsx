import type { Metadata } from "next";
import { JsonLd } from "@/components/JsonLd";
import { TwoDoors } from "@/features/home/TwoDoors";
import { loadPublicShops } from "@/lib/rentals/public";
import { TRIAL_DAYS } from "@/lib/rentals/trial";
import { organizationLd, siteUrl, socialUrls, websiteLd } from "@/lib/seo/site";

export const metadata: Metadata = {
  title: { absolute: "WEGO SHIIIP · The 3D mall for pets · Shop or open your own shop" },
  description: "WEGO SHIIIP is a 3D mall in your browser. Shop toys, beds and bowls for dogs and cats, or rent one of 40 shops for your own brand and try it free for 7 days.",
  alternates: { canonical: "/" },
};

export const revalidate = 3600;

/** Every visit to the website's front door starts with one question. The answers have their own pages: /shop and /sell. */
export default async function WelcomePage() {
  const shops = await loadPublicShops();
  const site = siteUrl();
  return (
    <>
      <JsonLd data={[organizationLd(site, socialUrls()), websiteLd(site)]} />
      <main>
        <TwoDoors
          question="Are you here to shop or to sell?"
          shop={{ text: "Toys, beds and bowls for dogs and cats, in a mall you can walk through.", action: "Start shopping" }}
          sell={{ text: `Rent one of ${shops.length} shops and put your brand above the door. ${TRIAL_DAYS} days free.`, action: "Open my shop" }}
        />
      </main>
    </>
  );
}
