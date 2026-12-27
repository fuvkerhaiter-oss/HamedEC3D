import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/** Rooms of the 3D store in a real browser, with the real relay code on this computer (tools/db/e2e-server.ts). */
const PORT = Number(process.env.E2E_PORT ?? 3100);

async function guest(name: string): Promise<WebSocket> {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT + 30}/join`, { headers: { origin: `http://localhost:${PORT}` } } as unknown as string[]);
  await new Promise((done, no) => { ws.onopen = done; ws.onerror = no; });
  ws.send(JSON.stringify({ t: "hi", name, look: { avatar: "woman" }, basket: [], mic: true }));
  return ws;
}

test("people meet in a room: who is here, mute, the notice before talking, leave", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/store");
  const room = page.getByRole("button", { name: "Room 1 · 1/20 people. Show them" });
  await expect(room).toBeVisible({ timeout: 120_000 });
  const [anna, ben] = [await guest("Anna <b>"), await guest("Ben")];
  await page.getByRole("button", { name: "Room 1 · 3/20 people. Show them" }).click();
  const people = page.getByRole("region", { name: "People in this room" });
  await expect(people.getByText("3 of 20 people are here")).toBeVisible();
  await expect(people.getByText("Microphone on")).toHaveCount(2);
  await people.getByRole("button", { name: "Mute Anna b" }).click();
  await expect(people.getByText("Muted by you")).toBeVisible();
  await people.getByRole("button", { name: "Mute everyone" }).click();
  await expect(people.getByRole("button", { name: "All voices off" })).toHaveAttribute("aria-pressed", "true");
  const serious = (await new AxeBuilder({ page }).include("section[aria-label='People in this room']").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);

  anna.close();
  await expect(people.getByText("2 of 20 people are here")).toBeVisible();
  await people.getByRole("button", { name: "Off", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Before you talk" })).toContainText("16 years");
  await page.getByRole("button", { name: "Not now" }).click();
  await people.getByRole("button", { name: "Leave" }).click();
  await expect(people).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Room 1/ })).toHaveCount(0);
  ben.close();
});
