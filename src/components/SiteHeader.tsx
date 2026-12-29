"use client";

import { BadgeEuro, Box, CircleHelp, Gift, KeyRound, LayoutDashboard, LayoutGrid, Map as MapIcon, ShoppingBasket, Store, type LucideIcon } from "lucide-react";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import brandLogo from "@/assets/hero/wego-shiiip-logo.webp";
import { CartButton } from "@/components/CartButton";
import { MarketSwitch } from "@/components/MarketSwitch";
import Link from "@/components/SmartLink";
import { AccountNavButton } from "@/features/auth/AccountNavButton";
import { rememberSide, sideOf, type Side } from "@/features/home/side";

interface Item {
  href: string;
  label: string;
  icon: LucideIcon;
}

/** Two menus, one for each kind of visitor. Nobody sees the other side's links, only one way across. */
const MENU: Record<Side, Item[]> = {
  shop: [
    { href: "/store", label: "3D store", icon: Box },
    { href: "/catalog", label: "Catalog", icon: LayoutGrid },
    { href: "/club", label: "Rewards", icon: Gift },
    { href: "/contact", label: "Help", icon: CircleHelp },
  ],
  sell: [
    { href: "/sell#shops", label: "Free shops", icon: MapIcon },
    { href: "/sell#prices", label: "Prices", icon: BadgeEuro },
    { href: "/rent-a-shop", label: "Book a shop", icon: KeyRound },
    { href: "/contact", label: "Help", icon: CircleHelp },
  ],
};
const ACROSS: Record<Side, Item> = {
  shop: { href: "/sell", label: "Sell here", icon: Store },
  sell: { href: "/shop", label: "Go shopping", icon: ShoppingBasket },
};

/** Floating golden-edged banner (public/brand/navbar-banner.webp, 9-slice in globals.css .vsw-nav-banner). */
export function SiteHeader() {
  const path = usePathname() ?? "/";
  const side = sideOf(path);
  const items = MENU[side];
  const across = ACROSS[side];
  const active = (href: string) => !href.includes("#") && (path === href || path.startsWith(`${href}/`) || (href === "/catalog" && path.startsWith("/category/")));

  // Coming straight to one of the two landing pages counts as an answer, too.
  useEffect(() => {
    if (path === "/shop" || path === "/sell") rememberSide(path === "/shop" ? "shop" : "sell");
  }, [path]);

  return (
    <header className="sticky top-0 z-40 px-2 pt-2 sm:px-4">
      <nav className="vsw-nav-banner mx-auto flex max-w-6xl items-center justify-between gap-3 py-2 pl-7 pr-7 sm:gap-4 sm:pl-9 sm:pr-8" aria-label="Main">
        <Link href={`/${side}`} className="group inline-flex shrink-0 items-center" aria-label="WEGO SHIIIP. home">
          <Image src={brandLogo} alt="" priority sizes="96px" className="h-10 w-auto drop-shadow-[0_2px_4px_rgb(0_0_0/0.18)] transition group-hover:rotate-[-3deg] group-hover:scale-105" />
        </Link>
        <div className="hidden items-center gap-0.5 text-sm lg:flex">
          {items.map((n) => (
            <Link key={n.href} href={n.href} aria-current={active(n.href) ? "page" : undefined} className="group/link relative inline-flex items-center gap-1.5 whitespace-nowrap px-3 py-2 font-semibold text-ink/80 transition hover:text-ink after:absolute after:inset-x-3 after:bottom-0.5 after:h-[3px] after:origin-left after:scale-x-0 after:rounded-full after:bg-amber after:transition-transform after:duration-200 hover:after:scale-x-100 aria-[current]:after:scale-x-100">
              <n.icon aria-hidden className="size-4 text-brand-light" strokeWidth={2.2} />
              {n.label}
            </Link>
          ))}
        </div>
        <div className="flex items-center gap-2 sm:gap-2.5">
          <Link href={across.href} className="hidden min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-amber px-3.5 text-sm font-bold text-ink transition hover:bg-ink hover:text-amber lg:inline-flex">
            <across.icon aria-hidden className="size-4" strokeWidth={2.2} />
            {across.label}
          </Link>
          <MarketSwitch />
          {side === "shop" ? (
            <>
              <AccountNavButton />
              <CartButton />
            </>
          ) : (
            <Link href="/seller" className="inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-ink px-3.5 text-sm font-semibold text-white transition hover:bg-brand">
              <LayoutDashboard aria-hidden className="size-4" />
              <span className="max-[360px]:sr-only">My shop</span>
            </Link>
          )}
        </div>
      </nav>
      {/* Phones: the links in a row under the banner (the banner has no room for them). */}
      <nav aria-label="Sections" className="mx-auto mt-1.5 max-w-6xl lg:hidden">
        <ul className="flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
          {[...items, across].map((n) => (
            <li key={n.href} className="shrink-0">
              <Link
                href={n.href}
                aria-current={active(n.href) ? "page" : undefined}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold shadow-sm ring-1 transition active:scale-95 ${active(n.href) ? "bg-ink text-amber ring-ink" : n === across ? "bg-amber text-ink ring-ink/10" : "bg-white/95 text-ink ring-ink/10"}`}
              >
                <n.icon aria-hidden className="size-3.5" strokeWidth={2.4} />
                {n.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
