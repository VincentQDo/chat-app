import { expect, test } from "@playwright/test";
import { joinGuest, sameOrigin } from "./guest.mjs";

for (const kind of ["global", "private"]) {
  test(`the ${kind} transcript pages across its memory limit in both directions`, async ({ page, request, browser }) => {
    test.setTimeout(120000);
    await page.addInitScript(() => {
      const Native = EventSource;
      window.EventSource = class extends Native {
        constructor(...args) {
          super(...args);
          this.addEventListener("ready", event => {
            window.roomStream = { path: new URL(this.url).pathname, id: JSON.parse(event.data).streamId };
          });
        }
      };
    });
    await joinGuest(page, "History reader");
    const peer = await request.post("/api/session/guest", { headers: sameOrigin, data: { username: "History peer" } });
    const { user } = await peer.json();
    let roomId = "global";
    let route = "/chat/global";
    if (kind === "private") {
      const conversation = await page.request.post("/api/conversations", { headers: sameOrigin, data: { recipientId: user.id } });
      ({ roomId } = await conversation.json());
      route = "/chat/dm/" + roomId;
    }
    await page.goto(route);
    const path = "/api/rooms/" + roomId;
    await expect.poll(() => page.evaluate(() => window.roomStream?.path)).toBe(path + "/events");
    const streamId = await page.evaluate(() => window.roomStream.id);
    for (let start = 0; start < 210; start += 10) {
      await Promise.all(Array.from({ length: 10 }, async (_, index) => {
        const sent = await page.request.post(path + "/commands", {
          headers: sameOrigin, data: { streamId, type: "message", content: "history-" + (start + index) }
        });
        expect(sent.ok()).toBe(true);
      }));
    }
    await page.reload();
    const rows = page.locator("[data-message]");
    await expect(rows).toHaveCount(100);
    const latest = await rows.evaluateAll(nodes => nodes.map(node => node.dataset.message));
    await page.getByRole("button", { name: "Load earlier" }).click();
    await expect(rows).toHaveCount(200);
    await page.getByRole("button", { name: "Load earlier" }).click();
    await expect(page.getByText("history-0", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Load newer" }).click();
    await expect.poll(() => rows.evaluateAll(nodes => nodes.slice(-100).map(node => node.dataset.message))).toEqual(latest);
    await expect(rows).toHaveCount(200);
    const reader = await browser.newContext({ storageState: await request.storageState() });
    try {
      const tab = await reader.newPage();
      await tab.goto(route);
      await tab.bringToFront();
      await expect(tab.getByRole("checkbox", { name: "Send read receipts" })).toBeChecked();
      const target = latest[50];
      const row = tab.locator(`[data-message="${target}"]`);
      await expect(row).not.toBeInViewport();
      const isRead = async () => {
        const data = await (await page.request.get(path + "/messages")).json();
        return data.find(message => message.messageId === target).statuses.some(s => s.userId === user.id && s.status === "read");
      };
      expect(await isRead()).toBe(false);
      await row.scrollIntoViewIfNeeded();
      await expect.poll(isRead).toBe(true);
    } finally { await reader.close(); }

  });
}

test("global history validates page sizes and reconciles cursor order", async ({ request }) => {
  const joined = await request.post("/api/session/guest", { headers: sameOrigin, data: { username: "History verifier" } });
  expect(joined.ok()).toBe(true);
  const path = "/api/rooms/global/messages";
  expect((await request.get(path + "?limit=0")).status()).toBe(400);
  expect((await request.get(path + "?cursor=invalid")).status()).toBe(400);
  const page = await (await request.get(path + "?limit=2")).json();
  expect(page.length).toBeLessThanOrEqual(2);
  if (page.length === 2) {
    const cursor = encodeURIComponent(`after:${page[0].createdAt}:${page[0].messageId}`);
    const next = await (await request.get(path + "?limit=1&cursor=" + cursor)).json();
    expect(next[0].messageId).toBe(page[1].messageId);
  }
});
