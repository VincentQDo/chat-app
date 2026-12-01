import { expect, test } from "@playwright/test";
import { joinGuest } from "./guest.mjs";

test("the room count follows distinct guests across tabs", async ({ page, browser }) => {
  await joinGuest(page, "Roster observer");
  const summary = page.locator("summary").filter({ hasText: /in room/ });
  await expect(summary).toHaveText("1 in room");
  const peer = await browser.newContext();
  try {
    const first = await peer.newPage();
    await joinGuest(first, "Roster peer");
    await expect(summary).toHaveText("2 in room");
    await summary.click();
    await expect(page.getByText("Roster peer · Online", { exact: true }).first()).toBeVisible();
    const second = await peer.newPage();
    await second.goto("/chat/global");
    await expect(second.locator("summary").filter({ hasText: /in room/ })).toHaveText("2 in room");
    await first.close();
    await expect(summary).toHaveText("2 in room");
  } finally { await peer.close(); }
  await expect(summary).toHaveText("1 in room");
});
