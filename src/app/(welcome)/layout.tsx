import { SiteFooter } from "@/components/SiteFooter";

/** The front door has no menu: one question fills the screen, the legal links and pages follow below it. */
export default function WelcomeLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <SiteFooter />
    </>
  );
}
