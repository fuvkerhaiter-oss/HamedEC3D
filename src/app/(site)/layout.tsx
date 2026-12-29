import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { AgentLauncher } from "@/features/agent/AgentLauncher";
import { getAgentAvailability } from "@/lib/agent/public";
import { getStorefrontSettings } from "@/lib/storefront/settings";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [{ home }, assistant] = await Promise.all([getStorefrontSettings(), getAgentAvailability()]);
  return (
    <div className="flex min-h-dvh flex-col">
      {home.announcement && <p className="bg-ink px-5 py-2 text-center text-[13px] font-medium tracking-wide text-white"><span aria-hidden className="mr-2 inline-block h-1.5 w-1.5 -translate-y-px rounded-full bg-amber align-middle" />{home.announcement}</p>}
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter />
      {assistant.shoppers && <AgentLauncher audience="shopper" />}
    </div>
  );
}
