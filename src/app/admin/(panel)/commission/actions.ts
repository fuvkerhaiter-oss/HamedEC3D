"use server";
import { revalidateLanding } from "@/lib/cache/landing";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { bool } from "@/lib/admin/form";
import { adminAction } from "@/lib/admin/guard";
import { setSetting } from "@/lib/admin/services/settings";
import { expirePublicData, SHOPS_TAG } from "@/lib/cache/public-data";
import { flushEmailOutbox } from "@/lib/email/outbox";
import { logError } from "@/lib/log";
import { formatMoney } from "@/lib/money";
import { emailFeeChange } from "@/lib/tenants/checkout/emails";
import { changeFees, FEES_SETTING, percentText, ratesAt, type Rates } from "@/lib/tenants/checkout/fees";
import { loadFees } from "@/lib/tenants/checkout/wallet";
import { parsePrice } from "@/lib/tenants/import/item";

/** "12.5" → 1250: hundredths, which are cents for money and basis points for percentages. */
const hundredths = (max: number, what: string) =>
  z.string().transform((v, ctx) => {
    const n = parsePrice(v);
    if (n !== null && n <= max) return n;
    ctx.addIssue({ code: "custom", message: what });
    return z.NEVER;
  });

const say = (r: Rates) => `${percentText(r.percentBps)} commission + ${percentText(r.processingBps)} and ${formatMoney({ amount: r.processingFixed.EUR, currency: "EUR" })} (${formatMoney({ amount: r.processingFixed.USD, currency: "USD" })}) per order for card costs`;

export const saveFeesAction = adminAction(
  "settings.manage",
  z.object({
    percent: hundredths(5000, "Commission: a number from 0 to 50"), processing: hundredths(2000, "Card costs: a number from 0 to 20"),
    fixedEur: hundredths(1000, "Card costs per order: 0 to 10"), fixedUsd: hundredths(1000, "Card costs per order: 0 to 10"),
    holdDays: z.coerce.number().int("Whole days").min(0).max(60, "60 days at most"), minEur: hundredths(100_000, "Smallest withdrawal: 0 to 1000"), minUsd: hundredths(100_000, "Smallest withdrawal: 0 to 1000"),
    instant: bool, onlyCheckout: bool,
  }),
  async (i, { sql, actor }) => {
    const current = await loadFees(sql);
    const [t] = await sql<{ ok: boolean }[]>`select to_regclass('public.tenant_withdrawals') is not null as ok`;
    const selling = t?.ok ? (await sql`select 1 from public.tenant_checkout where accepted_fees_at is not null limit 1`).length > 0 : false;
    const next = changeFees(current, {
      percentBps: i.percent, processingBps: i.processing, processingFixed: { EUR: i.fixedEur, USD: i.fixedUsd }, holdDays: i.holdDays, minWithdrawal: { EUR: i.minEur, USD: i.minUsd }, instant: i.instant, onlyCheckout: i.onlyCheckout,
    }, selling);
    await setSetting(sql, actor, FEES_SETTING, next);
    let told = 0;
    if (next.next && next.next.from !== current?.next?.from) {
      told = await emailFeeChange(sql, new Date(next.next.from), say(ratesAt(next)), say(next.next));
      after(() => flushEmailOutbox(sql).catch((e) => logError("email flush failed", e)));
    }
    expirePublicData(SHOPS_TAG);
    revalidatePath("/store");
    revalidatePath("/rent-a-shop");
    revalidateLanding();
    revalidatePath("/admin/commission");
    revalidatePath("/seller", "layout");
    return { ok: true, message: next.next ? `Saved. The higher rates start on ${new Date(next.next.from).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}: renters must know 15 days before.${told ? ` We emailed ${told} renter${told === 1 ? "" : "s"}.` : ""}` : "Saved. It counts for new orders from now on." };
  },
);
