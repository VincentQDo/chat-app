import { expect, test } from "@playwright/test";
import { apiUrl, io, joinGuest } from "./guest.mjs";

async function sendMessage(page, text) {
  await page.getByPlaceholder("Type your message here...").fill(text);
  await page.getByRole("button", { name: "Send message" }).click();
}

test("guests start a private conversation by shared ID and return to its history", async ({ browser, page: sender, request }) => {
  const recipient = await browser.newPage();
  try {
    const [, recipientSession] = await Promise.all([
      joinGuest(sender, "Morgan"),
      joinGuest(recipient, "Riley"),
    ]);

    await recipient.getByRole("button", { name: /Riley/ }).click();
    await recipient.getByRole("menuitem", { name: "Share guest ID" }).click();
    const sharedId = await recipient.getByLabel("Your guest ID").inputValue();
    expect(sharedId).toBe(recipientSession.user.id);
    await recipient.keyboard.press("Escape");

    await sender.getByRole("button", { name: "New Chat" }).click();
    await sender.getByLabel("Recipient guest ID").fill(sharedId);
    const created = sender.waitForResponse(response =>
      response.url() === `${apiUrl}/conversations` && response.request().method() === "POST"
    );
    await sender.getByRole("button", { name: "Start chat" }).click();
    const creation = await created;
    expect(creation.ok()).toBe(true);
    const conversation = await creation.json();
    expect(conversation.peer).toMatchObject({ id: sharedId, displayName: "Riley" });
    const roomPath = `/chat/dm/${encodeURIComponent(conversation.roomId)}`;
    const historyUrl = `${apiUrl}/conversations/${encodeURIComponent(conversation.roomId)}/messages`;
    await expect(sender).toHaveURL(url => url.pathname === roomPath);

    const recipientLink = recipient.getByRole("link", { name: "Morgan", exact: true });
    const joined = recipient.waitForResponse(historyUrl);
    await recipientLink.click();
    expect((await joined).ok()).toBe(true);
    await expect(recipient).toHaveURL(url => url.pathname === roomPath);

    const message = "Are you around for a private chat?";
    const reply = "Yes, I am here.";
    await sendMessage(sender, message);
    await expect(recipient.getByText(message, { exact: true })).toBeVisible();
    await sendMessage(recipient, reply);
    await expect(sender.getByText(reply, { exact: true })).toBeVisible();

    await recipient.reload();
    await expect(recipient.getByText(message, { exact: true })).toBeVisible();
    await expect(recipient.getByText(reply, { exact: true })).toBeVisible();

    const globalHistory = await request.get(`${apiUrl}/globalmessages`, {
      headers: { Authorization: `Bearer ${recipientSession.token}` },
    });
    expect(globalHistory.ok()).toBe(true);
    expect((await globalHistory.json()).map(row => row.roomId)).not.toContain(conversation.roomId);
  } finally {
    await recipient.close();
  }
});

async function createGuest(request, username) {
  const response = await request.post(`${apiUrl}/auth/guest`, { data: { username } });
  expect(response.ok()).toBe(true);
  const { user, token } = await response.json();
  return { id: user.id, token, headers: { Authorization: `Bearer ${token}` } };
}

test("a pair of guests shares one conversation and only members can read it", async ({ request }) => {
  const [first, second, third] = await Promise.all([
    createGuest(request, "Taylor"),
    createGuest(request, "Avery"),
    createGuest(request, "Quinn"),
  ]);
  const url = `${apiUrl}/conversations`;
  const [forward, reverse] = await Promise.all([
    request.post(url, { headers: first.headers, data: { recipientId: second.id } }),
    request.post(url, { headers: second.headers, data: { recipientId: first.id } }),
  ]);
  expect(forward.ok()).toBe(true);
  expect(reverse.ok()).toBe(true);
  const { roomId } = await forward.json();
  expect((await reverse.json()).roomId).toBe(roomId);

  const listed = await request.get(url, { headers: second.headers });
  expect(await listed.json()).toEqual([
    expect.objectContaining({ roomId, peer: expect.objectContaining({ id: first.id }) }),
  ]);

  const historyUrl = `${url}/${encodeURIComponent(roomId)}/messages`;
  expect((await request.get(historyUrl, { headers: first.headers })).status()).toBe(200);
  expect((await request.get(historyUrl, { headers: third.headers })).status()).toBe(404);
  const outsiderSocket = io(apiUrl, { auth: { token: third.token }, reconnection: false });
  try {
    const result = await outsiderSocket.timeout(5000).emitWithAck("join:room", { roomId });
    expect(result.error).toBe("Chat room unavailable");
  } finally {
    outsiderSocket.disconnect();
  }
  const outsiderRooms = await request.get(url, { headers: third.headers });
  expect(await outsiderRooms.json()).toEqual([]);
});
