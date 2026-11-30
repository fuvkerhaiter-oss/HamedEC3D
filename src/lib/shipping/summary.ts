/**
 * Product-page delivery line from the REAL shipping settings (Admin → Shipping prices). Pure, unit tested.
 * Only active, priced methods in the market's currency count, and only when they have delivery days entered.
 * No days entered → null, and the page shows no delivery-time claim at all.
 */
import type { CurrencyCode } from "../money";
import type { ShippingZoneConfig } from "./quote";

export interface DeliveryRange {
  minDays: number;
  maxDays: number;
}

export function deliveryRange(zones: readonly ShippingZoneConfig[], currency: CurrencyCode): DeliveryRange | null {
  let min = Infinity;
  let max = -Infinity;
  for (const z of zones) {
    if (!z.isActive) continue;
    for (const m of z.methods) {
      if (!m.isActive || m.currency !== currency) continue;
      const priced = m.rateType === "fixed" ? m.fixedAmount !== null : m.rates.length > 0;
      if (!priced || m.minDays === null || m.maxDays === null) continue;
      min = Math.min(min, m.minDays);
      max = Math.max(max, m.maxDays);
    }
  }
  return Number.isFinite(min) && Number.isFinite(max) ? { minDays: min, maxDays: max } : null;
}

export function formatDeliveryRange(r: DeliveryRange): string {
  return r.minDays === r.maxDays ? `${r.minDays} day${r.minDays === 1 ? "" : "s"}` : `${r.minDays}–${r.maxDays} days`;
}
