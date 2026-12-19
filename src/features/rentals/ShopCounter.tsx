import type { PublicShop } from "./format";

/** "3 of 4 shops are free": live numbers from the bookings table (never invented scarcity). */
export function shopsFreeText(free: number, total: number): string {
  if (free === 0) return "Every shop is taken right now";
  if (free === total) return `All ${total} shops are free`;
  return `${free} of ${total} shops ${free === 1 ? "is" : "are"} free`;
}

/** One small shop front per unit: lit and open = free, shutter down = taken. For dark backgrounds. */
export function ShopCounter({ shops, className = "" }: { shops: Pick<PublicShop, "id" | "label" | "state">[]; className?: string }) {
  const free = shops.filter((s) => s.state === "available").length;
  return (
    <div className={className}>
      <ul className="flex gap-2.5 sm:gap-3" aria-label="Shops">
        {shops.map((s) => {
          const open = s.state === "available";
          return (
            <li key={s.id} className="w-16 sm:w-20">
              <svg viewBox="0 0 80 72" aria-hidden className="block w-full">
                <rect x="7" y="24" width="66" height="46" rx="3" className={open ? "fill-amber/25" : "fill-white/10"} />
                {open ? (
                  <>
                    <rect x="14" y="34" width="24" height="36" rx="2" className="fill-amber" />
                    <rect x="43" y="34" width="23" height="22" rx="2" className="fill-amber/70" />
                    <circle cx="33" cy="53" r="2" className="fill-ink" />
                  </>
                ) : (
                  [34, 41, 48, 55, 62].map((y) => <rect key={y} x="14" y={y} width="52" height="4" rx="1" className="fill-white/25" />)
                )}
                {[0, 1, 2, 3, 4].map((i) => (
                  <path key={i} d={`M${4 + i * 14.4} 6h14.4v16a7.2 7.2 0 0 1-14.4 0z`} className={open ? (i % 2 ? "fill-white" : "fill-amber") : i % 2 ? "fill-white/35" : "fill-white/20"} />
                ))}
              </svg>
              <span className="mt-1.5 block text-center text-xs leading-tight text-white/85">
                <span className="block font-semibold">{s.label.replace("SHOP ", "Shop ")}</span>
                {open ? "Free" : s.state === "held" ? "Being booked" : "Taken"}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 font-semibold">{shopsFreeText(free, shops.length)}</p>
    </div>
  );
}
