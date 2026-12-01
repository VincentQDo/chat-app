import { test, expect } from "@playwright/test";
import { apiUrl, appOrigin, joinGuest, sameOrigin, sendMessage, sessionCookie } from "./guest.mjs";

test("guests exchange messages and receipts over the UI origin, then revoke the session", async ({ browser, page: alex, request }) => {
  const secondContext = await browser.newContext();
  const maya = await secondContext.newPage();
  const unexpectedOrigins = new Set();
  for (const page of [alex, maya]) {
    page.on("request", req => {
      const url = new URL(req.url());
      if (["http:", "https:"].includes(url.protocol) && url.origin !== appOrigin) unexpectedOrigins.add(url.origin);
    });
    page.on("websocket", ws => {
      const url = new URL(ws.url().replace(/^ws/, "http"));
      if (url.origin !== appOrigin) unexpectedOrigins.add(url.origin);
    });
  }
  try {
    const [first, second] = await Promise.all([joinGuest(alex, "Alex Rivera"), joinGuest(maya, "Maya Chen")]);
    expect(first.user.id).not.toBe(second.user.id);
    const publicId = await request.get("/api/session", { headers: { Cookie: `chat_session=${first.user.id}` } });
    expect(publicId.status()).toBe(401);
    const blankName = await request.post("/api/session/guest", { headers: sameOrigin, data: { username: "   " } });
    expect(blankName.status()).toBe(400);
    const message = "Hello Maya from the chat smoke test";
    await sendMessage(alex, message);
    await expect(maya.getByText(message, { exact: true })).toBeVisible();
    await maya.getByPlaceholder("Type your message here...").focus();
    await expect(alex.getByText("Read", { exact: true }).last()).toBeVisible();
    await sendMessage(maya, "Hi Alex, I got your message");
    await expect(alex.getByText("Hi Alex, I got your message", { exact: true })).toBeVisible();

    await maya.reload();
    await expect(maya.getByText(message, { exact: true })).toBeVisible();
    const session = await (await maya.request.get("/api/session")).json();
    expect(session.user.id).toBe(second.user.id);
    const history = await (await maya.request.get("/api/rooms/global/messages")).json();
    expect(history).toEqual(expect.arrayContaining([expect.objectContaining({
      content: message, userId: first.user.id,
      statuses: expect.arrayContaining([expect.objectContaining({ userId: second.user.id, status: "read" })]),
    })]));

    const cookie = await sessionCookie(maya.context());
    const exposed = await maya.evaluate(value => [document.cookie, document.documentElement.outerHTML,
      JSON.stringify(localStorage), JSON.stringify(sessionStorage)].some(text => text.includes(value)), cookie.value);
    expect(exposed).toBe(false);
    const otherTab = await maya.context().newPage();
    await otherTab.goto("/chat/global");
    await expect(otherTab.getByRole("heading", { name: "Global Chat" })).toBeVisible();
    await maya.getByRole("button", { name: /Maya Chen/ }).click();
    await maya.getByRole("menuitem", { name: "Log out" }).click();
    await expect(maya).toHaveURL(/\/signin(?:\?.*)?$/);
    await expect(otherTab).toHaveURL(/\/signin(?:\?.*)?$/);
    // Replaying the old browser cookie after logout must also fail at the server.
    const revoked = await request.get("/api/session", { headers: { Cookie: `chat_session=${cookie.value}` } });
    expect(revoked.status()).toBe(401);
    expect([...unexpectedOrigins]).toEqual([]);
  } finally {
    await secondContext.close();
  }
});

test("legacy guests retain their identity and DMs after an interrupted cookie migration", async ({ browser, request }) => {
  const oldGuest = async username => {
    const response = await request.post(`${apiUrl}/auth/guest`, { data: { username } });
    expect(response.status()).toBe(201);
    return response.json();
  };
  const [guest, peer] = await Promise.all([oldGuest("Returning guest"), oldGuest("Old friend")]);
  const created = await request.post(`${apiUrl}/conversations`, {
    headers: { Authorization: `Bearer ${guest.token}` }, data: { recipientId: peer.user.id },
  });
  expect(created.ok()).toBe(true);
  const { roomId } = await created.json();

  const page = await browser.newPage({
    storageState: {
      cookies: [],
      origins: [{ origin: appOrigin, localStorage: [
        { name: "chat.guest", value: JSON.stringify({ id: guest.user.id, token: guest.token }) }
      ] }]
    }
  });
  try {
    await page.route("**/api/session/exchange", route => route.fulfill({ status: 503 }));
    await page.goto(`/chat/dm/${roomId}`);
    await expect(page.getByText("Could not check your session.", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Join chat" })).toHaveCount(0);
    expect(await page.evaluate(() => Boolean(localStorage.getItem("chat.guest")))).toBe(true);
    await page.unroute("**/api/session/exchange");
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { name: "Old friend" })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("chat.guest"))).toBeNull();
    await sessionCookie(page.context());
    await page.reload();
    await expect(page.getByRole("heading", { name: "Old friend" })).toBeVisible();
    expect((await (await page.request.get("/api/session")).json()).user.id).toBe(guest.user.id);
  } finally {
    await page.close();
  }
});

test("a new guest can join with storage writes blocked and cross-origin logout is rejected", async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new DOMException("Storage unavailable", "QuotaExceededError"); };
  });
  const guest = await joinGuest(page, "Cookie guest");
  const denied = await page.request.post("/api/session/logout", {
    headers: { Origin: "https://another.example" }, data: {},
  });
  expect(denied.status()).toBe(403);
  await page.reload();
  expect((await (await page.request.get("/api/session")).json()).user.id).toBe(guest.user.id);
  const loggedOut = await page.request.post("/api/session/logout", { headers: sameOrigin, data: {} });
  expect(loggedOut.status()).toBe(204);
});

test("a guest reconnects, reads messages sent during the interruption, and can reply", async ({ browser, page }) => {
  let interrupted = true;
  await page.route("**/api/rooms/global/events", route => {
    return interrupted ? route.fulfill({ status: 503, body: "Temporarily unavailable" }) : route.continue();
  });
  const peer = await browser.newPage();
  try {
    await Promise.all([joinGuest(page, "Reconnecting guest"), joinGuest(peer, "Still online")]);
    await expect(page.getByText("Reconnecting…", { exact: true })).toBeVisible();
    const missed = "This message arrived during reconnect";
    await sendMessage(peer, missed);
    await expect(peer.getByText(missed, { exact: true })).toBeVisible();
    interrupted = false;
    await expect(page.getByText(missed, { exact: true })).toBeVisible({ timeout: 15000 });
    await sendMessage(page, "Back online");
    await expect(peer.getByText("Back online", { exact: true })).toBeVisible();
  } finally {
    await peer.close();
  }
});

test("the sign-in form is visible before hydration checks the previous guest session", async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false });
  try {
    await page.goto("/signin");
    await expect(page.getByRole("heading", { name: "Join the chat" })).toBeVisible();
    await expect(page.getByLabel("Username")).toBeVisible();
    await expect(page.getByRole("button", { name: "Join chat" })).toBeDisabled();
  } finally {
    await page.close();
  }
});
