"use client";

import Link from "@/components/SmartLink";
import { useMemo } from "react";
import { MallPlan } from "@/features/mall-plan/MallPlan";
import { fmtDay, type PublicShop } from "./format";
import { shopsFreeText } from "./free-text";

/** Choose one of the 40 shops on the floor plan, or from the list under it (same choice, keyboard friendly). */
export function ShopPicker({ shops, selected, onSelect }: { shops: PublicShop[]; selected: string | null; onSelect: (id: string) => void }) {
  const groups = useMemo(() => {
    const g = new Map<string, PublicShop[]>();
    for (const s of shops) {
      const area = s.where.includes("Golden") ? "Golden Avenue" : "Garden Avenue";
      g.set(area, [...(g.get(area) ?? []), s]);
    }
    return [...g];
  }, [shops]);
  const shop = shops.find((s) => s.id === selected);
  const free = shops.filter((s) => s.state === "available").length;

  return (
    <div className="grid overflow-hidden rounded-[2rem] bg-white ring-1 ring-line lg:grid-cols-[1fr_20rem]">
      <div tabIndex={0} role="region" aria-label="Plan of the mall, scrolls sideways" className="overflow-x-auto overscroll-x-contain bg-[#e7e4d8] p-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink sm:p-5">
        <MallPlan shops={shops} selected={selected} onPick={onSelect} label="Floor plan of the mall with its 40 shops. The same shops are in the list next to it." className="min-w-[46rem] lg:min-w-0" />
      </div>
      <div className="flex flex-col p-6 sm:p-7">
        <label className="block text-sm font-semibold">
          Shop
          <select value={selected ?? ""} onChange={(e) => onSelect(e.target.value)} className="mt-1.5 w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-[15px] outline-none focus:border-transparent focus:ring-2 focus:ring-brand-light">
            <option value="" disabled>Choose a shop</option>
            {groups.map(([area, list]) => (
              <optgroup key={area} label={area}>
                {list.map((s) => (
                  <option key={s.id} value={s.id} disabled={s.state !== "available"}>
                    {s.label.replace("SHOP", "Shop")}{s.state === "available" ? "" : s.state === "held" ? " (being booked)" : " (rented)"}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        {shop ? (
          <div className="mt-6">
            <p className="font-display text-4xl">{shop.label.replace("SHOP", "Shop")}</p>
            <p className="mt-1.5 text-ink-soft">{shop.where}</p>
            <dl className="mt-5 space-y-2 border-t border-line pt-5 text-sm">
              <div className="flex justify-between gap-4"><dt className="text-ink-soft">Size</dt><dd className="font-semibold">{shop.widthM} × {shop.depthM} m</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-ink-soft">Front</dt><dd className="font-semibold">Glass, with an open door</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-ink-soft">Price</dt><dd className="font-semibold">Same for every shop</dd></div>
              {shop.until && <div className="flex justify-between gap-4"><dt className="text-ink-soft">Free again after</dt><dd className="font-semibold">{fmtDay(shop.until)}</dd></div>}
            </dl>
            <Link href={`/store?shop=${shop.id}`} className="btn-outline mt-6 inline-flex w-full items-center justify-center rounded-full px-5 py-3 text-sm font-semibold">Visit this shop in 3D</Link>
          </div>
        ) : (
          <p className="mt-6 text-ink-soft">Click a shop on the plan to see its size and where it is.</p>
        )}
        <p className="mt-auto pt-6 text-sm font-semibold">{shopsFreeText(free, shops.length)}</p>
        <p className="mt-1 text-xs text-ink-soft">Solid colour: a brand is there. Light colour: free.</p>
      </div>
    </div>
  );
}
