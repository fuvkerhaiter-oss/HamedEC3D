/** "38 of 40 shops are free": live numbers from the bookings table (never invented scarcity). */
export function shopsFreeText(free: number, total: number): string {
  if (free === 0) return "Every shop is taken right now";
  if (free === total) return `All ${total} shops are free`;
  return `${free} of ${total} shops ${free === 1 ? "is" : "are"} free`;
}
