import { expect, test } from "@playwright/test";

/** Home page hook → booking form with the 7-day free trial. Every condition must be visible before the card page. */
test("type a brand on the home page sign → it fills in the booking form, with the trial terms spelled out", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /7 days free/ })).toBeVisible();
  // How many shops are free is written beside the view from above, at the end of the walk through the mall.
  await page.locator(".walk").evaluate((walk) => window.scrollTo(0, walk.getBoundingClientRect().bottom + window.scrollY - window.innerHeight));
  await expect(page.getByText(/(All 40 shops are free|\d+ of 40 shops (is|are) free)/).first()).toBeVisible();
  await page.getByLabel("Type your brand name").fill("Pawsome Paris");
  await expect(page.getByText("Preview of a shop front with the sign “Pawsome Paris”")).toBeAttached();
  await page.getByRole("button", { name: "Start my free trial" }).click();

  await page.waitForURL(/\/rent-a-shop/);
  await expect(page.getByLabel(/^Brand name/)).toHaveValue("Pawsome Paris");
  const booking = page.locator("aside");
  await booking.getByLabel("Plan").selectOption("monthly");
  await expect(booking).toContainText("€0");
  await expect(booking).toContainText("we charge €20, then €20 every month until you cancel");
  await expect(booking).toContainText("your bank sets aside €50 for a moment, and we release it right away");
  await booking.getByLabel("Plan").selectOption("yearly");
  await expect(booking).toContainText("we charge €150, then €150 every year until you cancel");
  await expect(booking).toContainText("sets aside €250");

  // Paying now, and the 3-month plan, never mention a hold or a renewal.
  await booking.getByText("Pay now", { exact: true }).click();
  await expect(booking).toContainText("One payment, no automatic renewal.");
  await expect(booking).not.toContainText("sets aside");
  await booking.getByLabel("Plan").selectOption("quarterly");
  await expect(booking.getByText("Pay now", { exact: true })).toHaveCount(0);
});
