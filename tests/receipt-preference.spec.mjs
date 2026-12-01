import { expect, test } from "@playwright/test";
import { joinGuest, sendMessage } from "./guest.mjs";

test("a guest can disable future read receipts across tabs", async ({ page, browser }) => {
  const peer = await browser.newPage();
  try {
    const guest = await joinGuest(page, "Private reader");
    await joinGuest(peer, "Sender");
    const setting = page.getByRole("checkbox", { name: "Send read receipts" });
    await expect(setting).toBeChecked();
    await setting.uncheck();
    const tab = await page.context().newPage();
    await tab.goto("/chat/global");
    const secondSetting = tab.getByRole("checkbox", { name: "Send read receipts" });
    await expect(secondSetting).toBeEnabled();
    await expect(secondSetting).not.toBeChecked();
    const content = "Receipt preference " + Date.now();
    await sendMessage(peer, content);
    await tab.bringToFront();
    await expect(tab.getByText(content, { exact: true })).toBeVisible();
    const readByGuest = async () => {
      const response = await peer.request.get("/api/rooms/global/messages");
      const message = (await response.json()).find(row => row.content === content);
      return message.statuses.some(status => status.userId === guest.user.id && status.status === "read");
    };
    expect(await readByGuest()).toBe(false);
    await secondSetting.check();
    await expect(setting).toBeChecked();
    await expect.poll(readByGuest).toBe(true);
  } finally { await peer.close(); }
});
