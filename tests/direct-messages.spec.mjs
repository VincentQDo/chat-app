import { expect, test } from "@playwright/test";
import { appOrigin, joinGuest, sameOrigin, sendMessage } from "./guest.mjs";

test("two guests share an ID, receive live DM updates, and reload their history", async ({ browser, page: sender }) => {
  // Count live instances without retaining streams after they close.
  await sender.addInitScript(() => {
    const NativeEventSource = window.EventSource;
    let active = 0;
    window.EventSource = class extends NativeEventSource {
      constructor(...args) {
        super(...args);
        this.counted = true;
        active++;
      }

      close() {
        if (this.counted) active--;
        this.counted = false;
        super.close();
      }
    };
    window.activeChatStreams = () => active;
  });
  const recipient = await browser.newPage();
  try {
    const [, recipientSession] = await Promise.all([joinGuest(sender, "Morgan"), joinGuest(recipient, "Riley")]);
    await recipient.getByRole("button", { name: /Riley/ }).click();
    await recipient.getByRole("menuitem", { name: "Share guest ID" }).click();
    const sharedId = await recipient.getByLabel("Your guest ID").inputValue();
    expect(sharedId).toBe(recipientSession.user.id);
    await recipient.keyboard.press("Escape");

    await sender.getByRole("button", { name: "New Chat" }).click();
    await sender.getByLabel("Recipient guest ID").fill(sharedId);
    await sender.getByRole("button", { name: "Start chat" }).click();
    await expect(sender).toHaveURL(/\/chat\/dm\/[\w-]+$/);
    await expect(sender.getByRole("heading", { name: "Riley" })).toBeVisible();
    const roomPath = new URL(sender.url()).pathname;
    await recipient.getByRole("link", { name: "Morgan", exact: true }).click();
    await expect(recipient).toHaveURL(url => url.pathname === roomPath);

    await sendMessage(sender, "Are you around for a private chat?");
    await expect(recipient.getByText("Are you around for a private chat?", { exact: true })).toBeVisible();
    await sendMessage(recipient, "Yes, I am here.");
    await expect(sender.getByText("Yes, I am here.", { exact: true })).toBeVisible();
    await recipient.reload();
    await expect(recipient.getByText("Are you around for a private chat?", { exact: true })).toBeVisible();
    await expect(recipient.getByText("Yes, I am here.", { exact: true })).toBeVisible();
    for (let visit = 0; visit < 2; visit++) {
      await sender.getByRole("link", { name: "Global Chat", exact: true }).click();
      await expect(sender.getByRole("heading", { name: "Global Chat" })).toBeVisible();
      await expect.poll(() => sender.evaluate(() => window.activeChatStreams())).toBe(1);
      await sender.getByRole("link", { name: "Riley", exact: true }).click();
      await expect(sender.getByText("Yes, I am here.", { exact: true })).toBeVisible();
      await expect.poll(() => sender.evaluate(() => window.activeChatStreams())).toBe(1);
    }
    await sender.getByRole("button", { name: /Morgan/ }).click();
    await sender.getByRole("menuitem", { name: "Log out" }).click();
    await expect(sender).toHaveURL(/\/signin(?:\?.*)?$/);
    await expect.poll(() => sender.evaluate(() => window.activeChatStreams())).toBe(0);

    const history = await recipient.request.get("/api/rooms/global/messages");
    expect(history.ok()).toBe(true);
    expect((await history.json()).map(row => row.roomId)).not.toContain(roomPath.split("/").pop());
  } finally {
    await recipient.close();
  }
});

test("one room per pair; private history and event streams require membership", async ({ playwright }) => {
  const contexts = await Promise.all(["Taylor", "Avery", "Quinn"].map(async username => {
    const context = await playwright.request.newContext({ baseURL: appOrigin, extraHTTPHeaders: sameOrigin });
    const response = await context.post("/api/session/guest", { data: { username } });
    expect(response.status()).toBe(201);
    const { user } = await response.json();
    return { context, id: user.id };
  }));
  try {
    const [first, second, third] = contexts;
    const url = "/api/conversations";
    const [a, b] = await Promise.all([
      first.context.post(url, { data: { recipientId: second.id } }),
      second.context.post(url, { data: { recipientId: first.id } }),
    ]);
    expect(a.ok() && b.ok()).toBe(true);
    const { roomId } = await a.json();
    expect((await b.json()).roomId).toBe(roomId);
    expect(await (await second.context.get(url)).json()).toEqual([
      expect.objectContaining({ roomId, peer: expect.objectContaining({ id: first.id }) }),
    ]);
    const room = `/api/rooms/${encodeURIComponent(roomId)}`;
    expect((await first.context.get(`${room}/messages`)).status()).toBe(200);
    expect((await third.context.get(`${room}/messages`)).status()).toBe(404);
    expect((await third.context.get(`${room}/events`, { timeout: 5000 })).status()).toBe(404);
    expect(await (await third.context.get(url)).json()).toEqual([]);
  } finally {
    await Promise.all(contexts.map(({ context }) => context.dispose()));
  }
});
