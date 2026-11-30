import { createRequire } from "node:module";
import { test, expect } from "@playwright/test";

const { io } = createRequire(new URL("../client/package.json", import.meta.url))("socket.io-client");
const apiUrl = `http://127.0.0.1:${process.env.TEST_API_PORT || 8320}`;

async function signIn(page, email) {
  await page.goto("/chat/global");
  await expect(page).toHaveURL(/\/signin$/);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("local-chat");
  const session = page.waitForResponse((response) => response.url() === `${apiUrl}/auth/sign-in`);
  const history = page.waitForResponse((response) => response.url() === `${apiUrl}/globalmessages`);
  await page.getByRole("button", { name: "Sign in" }).click();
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

test("two users sign in, exchange a message and a receipt, and reload history", async ({ browser, request }) => {
  const alexContext = await browser.newContext();
  const mayaContext = await browser.newContext();
  try {
    const alex = await alexContext.newPage();
    const maya = await mayaContext.newPage();
    const [alexSession, mayaSession] = await Promise.all([
      signIn(alex, "alex@example.test"),
      signIn(maya, "maya@example.test"),
    ]);

    const message = "Hello Maya from the local chat smoke test";
    await alex.getByPlaceholder("Type your message here...").fill(message);
    await alex.getByRole("button", { name: "Send message" }).click();
    await expect(maya.getByText(message, { exact: true })).toBeVisible();
    await expect(maya.getByText("Alex Rivera", { exact: true }).first()).toBeVisible();

    await maya.getByPlaceholder("Type your message here...").focus();
    await expect(alex.getByText("Read", { exact: true }).last()).toBeVisible();

    await maya.reload();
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
