/**
 * Free-trial rules for shop rentals. Pure (shared by the booking form, the server and tests).
 *
 * A card's balance can't be read by anyone but its bank, so the card is checked with a temporary authorisation of
 * TRIAL_HOLD: the bank refuses it when the card can't cover that amount, and then no trial starts. An accepted
 * authorisation is released at once and is never captured. The amounts must be shown to the customer before they pay.
 */
import type { RentalPlanId } from "./pricing";

export const TRIAL_DAYS = 7;
/** Days a shop stays open after a renewal is due, so a slow or retried payment never closes it at once. */
export const RENEWAL_GRACE_DAYS = 3;

/** Card check per plan, minor units, same number in EUR and USD. Plans without an entry have no trial. */
export const TRIAL_HOLD: Partial<Record<RentalPlanId, number>> = { monthly: 5000, yearly: 25000 };

export const trialHold = (plan: RentalPlanId): number | null => TRIAL_HOLD[plan] ?? null;

const DAY = 86_400_000;
export const addDays = (d: Date, days: number) => new Date(d.getTime() + days * DAY);
export const trialEnd = (start: Date) => addDays(start, TRIAL_DAYS);
/** "month" / "year": how often a trial plan is charged. */
export const billingInterval = (plan: RentalPlanId): "month" | "year" => (plan === "yearly" ? "year" : "month");
