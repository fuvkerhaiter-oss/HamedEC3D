/** What is left of a renter's price after paying their supplier (before payment fees, tax and ads). Minor units. */
export interface Profit {
  amount: number;
  /** Whole percent of the price; null when the price is 0. */
  percent: number | null;
}

export function profitOf(price: number, cost: number | null | undefined): Profit | null {
  if (cost === null || cost === undefined) return null;
  const amount = price - cost;
  return { amount, percent: price > 0 ? Math.round((amount * 100) / price) : null };
}
