import Link from "@/components/SmartLink";

const TABS = [
  { href: "/account", label: "Overview" },
  { href: "/account/orders", label: "Orders" },
  { href: "/account/rewards", label: "Rewards" },
  { href: "/account/addresses", label: "Addresses" },
  { href: "/account/security", label: "Security & privacy" },
] as const;

/** The tabs on every account page. */
export function AccountNav({ current, counts = {} }: { current: (typeof TABS)[number]["href"]; counts?: Partial<Record<(typeof TABS)[number]["href"], number>> }) {
  return (
    <nav aria-label="Account" className="mt-6 flex gap-2 overflow-x-auto border-b border-line pb-3 text-sm font-medium">
      {TABS.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.href === current ? "page" : undefined}
          className={`shrink-0 rounded-full px-4 py-2 ${t.href === current ? "bg-ink text-white" : "text-ink-soft transition hover:bg-sand hover:text-ink"}`}
        >
          {t.label}{counts[t.href] !== undefined ? ` (${counts[t.href]})` : ""}
        </Link>
      ))}
    </nav>
  );
}
