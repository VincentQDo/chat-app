import { createRequire } from "node:module";
import { test, expect } from "@playwright/test";

const { io } = createRequire(new URL("../client/package.json", import.meta.url))("socket.io-client");
const apiUrl = `http://127.0.0.1:${process.env.TEST_API_PORT || 8320}`;

async function joinGuest(page, username) {
  await page.goto("/chat/global");
  await expect(page).toHaveURL(/\/signin$/);
  await page.getByLabel("Username").fill(username);
  const session = page.waitForResponse((response) => response.url() === `${apiUrl}/auth/guest`);
  const history = page.waitForResponse((response) => response.url() === `${apiUrl}/globalmessages`);
  await page.getByRole("button", { name: "Join chat" }).click();
  await expect(page).toHaveURL(/\/chat\/global$/);
  expect((await history).ok()).toBe(true);
  return (await session).json();
}

async function checkRejectedSocket(token) {
  const socket = io(apiUrl, { auth: { token }, reconnection: false, autoConnect: false, timeout: 5000 });
  try {
    const error = await new Promise((resolve, reject) => {
      socket.once("connect_error", resolve);
      socket.once("connect", () => reject(new Error("Unexpected socket connection")));
      socket.connect();
    });
    expect(error.data?.code).toBe("UNAUTHENTICATED");
  } finally {
    socket.disconnect();
  }
}

test("two guests join, exchange a message and a receipt, and reload history", async ({ browser, request }) => {
  const alexContext = await browser.newContext();
  const mayaContext = await browser.newContext();
  try {
    const alex = await alexContext.newPage();
    const maya = await mayaContext.newPage();
    const [alexSession, mayaSession] = await Promise.all([
      joinGuest(alex, "Alex Rivera"),
      joinGuest(maya, "Maya Chen"),
    ]);

    expect(alexSession.user.id).not.toBe(mayaSession.user.id);
    await checkRejectedSocket(alexSession.user.id);
    const idOnly = await request.get(`${apiUrl}/auth/session`, {
      headers: { Authorization: `Bearer ${alexSession.user.id}` },
    });
    expect(idOnly.status()).toBe(401);
    expect((await request.post(`${apiUrl}/auth/guest`, { data: { username: "   " } })).status()).toBe(400);
    const message = "Hello Maya from the local chat smoke test";
    await alex.getByPlaceholder("Type your message here...").fill(message);
    await alex.getByRole("button", { name: "Send message" }).click();
    await expect(maya.getByText(message, { exact: true })).toBeVisible();
    await expect(maya.getByText("Alex Rivera", { exact: true }).first()).toBeVisible();

    await maya.getByPlaceholder("Type your message here...").focus();
    await expect(alex.getByText("Read", { exact: true }).last()).toBeVisible();

    const reply = "Hi Alex, I got your message";
    await maya.getByPlaceholder("Type your message here...").fill(reply);
    await maya.getByRole("button", { name: "Send message" }).click();
    await expect(alex.getByText(reply, { exact: true })).toBeVisible();

    const restored = maya.waitForResponse(response => response.url() === `${apiUrl}/auth/session`);
    await maya.reload();
    expect((await (await restored).json()).user.id).toBe(mayaSession.user.id);
    expect(await maya.evaluate(() => JSON.parse(localStorage.getItem("chat.guest"))))
      .toEqual({ id: mayaSession.user.id, token: mayaSession.token });
    await expect(maya.getByText(message, { exact: true })).toBeVisible();
    const mayaAuth = { Authorization: `Bearer ${mayaSession.token}` };
    const history = await request.get(`${apiUrl}/globalmessages`, { headers: mayaAuth });
    expect(await history.json()).toEqual(expect.arrayContaining([
      expect.objectContaining({
        content: message,
        userId: alexSession.user.id,
        statuses: expect.arrayContaining([expect.objectContaining({ userId: mayaSession.user.id, status: "read" })]),
      }),
    ]));

    await maya.getByRole("button", { name: /Maya Chen/ }).click();
    await maya.getByRole("menuitem", { name: "Log out" }).click();
    await expect(maya).toHaveURL(/\/signin$/);
    expect((await request.get(`${apiUrl}/auth/session`, { headers: mayaAuth })).status()).toBe(401);
    expect((await request.get(`${apiUrl}/globalmessages`)).status()).toBe(401);
    await checkRejectedSocket();
    await checkRejectedSocket(mayaSession.token);

    const alexAuth = { Authorization: `Bearer ${alexSession.token}` };
    expect((await request.post(`${apiUrl}/auth/sign-out`, { headers: alexAuth })).status()).toBe(204);
    await expect(alex).toHaveURL(/\/signin$/);
  } finally {
    await Promise.all([alexContext.close(), mayaContext.close()]);
  }
});

test("a temporary session lookup failure keeps the returning guest's identity", async ({ page }) => {
  const original = await joinGuest(page, "Returning guest");
  const sessionUrl = `${apiUrl}/auth/session`;
  await page.route(sessionUrl, route => route.fulfill({ status: 503 }));
  await page.goto("/signin");
  await expect(page.getByText("Could not check your session.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Join chat" })).toHaveCount(0);

  await page.unroute(sessionUrl);
  const restored = page.waitForResponse(sessionUrl);
  await page.getByRole("button", { name: "Try again" }).click();
  expect((await (await restored).json()).user.id).toBe(original.user.id);
  await expect(page).toHaveURL(/\/chat\/global$/);
});

test("a storage failure leaves no active guest session", async ({ page, request }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = function () {
      throw new DOMException("Storage unavailable", "QuotaExceededError");
    };
  });
  await page.goto("/signin");
  await page.getByLabel("Username").fill("Guest");
  const created = page.waitForResponse(`${apiUrl}/auth/guest`);
  await page.getByRole("button", { name: "Join chat" }).click();
  await expect(page.getByText(/Allow site storage/)).toBeVisible();
  const { token } = await (await created).json();
  const restored = await request.get(`${apiUrl}/auth/session`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(restored.status()).toBe(401);
});
