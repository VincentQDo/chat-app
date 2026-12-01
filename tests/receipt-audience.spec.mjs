import { expect, test } from "@playwright/test";
import { joinGuest, sendMessage } from "./guest.mjs";

test("a third guest cannot see another guest's receipts in history or events", async ({ page: author, browser }) => {
  const reader = await browser.newPage();
  const observer = await browser.newPage();
  try {
    await observer.addInitScript(() => {
      const Native = EventSource;
      window.readEvents = [];
      window.EventSource = class extends Native {
        constructor(...args) {
          super(...args);
          this.addEventListener("read", e => window.readEvents.push(...JSON.parse(e.data).success.statuses));
        }
      };
    });
    await joinGuest(author, "Receipt author");
    await joinGuest(observer, "Receipt observer");
    const { user } = await joinGuest(reader, "Receipt reader");
    await expect(observer.getByRole("checkbox", { name: "Send read receipts" })).toBeEnabled();
    const content = "Receipt audience " + Date.now();
    await sendMessage(author, content);
    await reader.bringToFront();
    await reader.getByPlaceholder("Type your message here...").focus();
    const history = async page => {
      const response = await page.request.get("/api/rooms/global/messages");
      return (await response.json()).find(message => message.content === content);
    };
    await expect.poll(async () => (await history(author))?.statuses.some(s => s.userId === user.id && s.status === "read")).toBe(true);
    const message = await history(observer);
    expect(message.statuses.some(s => s.userId === user.id)).toBe(false);
    // A later message on the same stream is a delivery barrier for prior events.
    const barrier = content + " done";
    await sendMessage(author, barrier);
    await expect(observer.getByText(barrier, { exact: true })).toBeVisible();
    expect(await observer.evaluate(({ id, messageId }) =>
      window.readEvents.some(s => s.messageId === messageId && s.userId === id), { id: user.id, messageId: message.messageId })).toBe(false);
  } finally {
    await reader.close();
    await observer.close();
  }
});
