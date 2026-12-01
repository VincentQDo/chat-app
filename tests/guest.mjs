import { expect } from "@playwright/test";

export const apiUrl = `http://127.0.0.1:${process.env.TEST_API_PORT || 8320}`;
export const appOrigin = `http://127.0.0.1:${process.env.TEST_CLIENT_PORT || 3320}`;
export const sameOrigin = { Origin: appOrigin };

export async function joinGuest(page, username) {
  await page.goto("/chat/global");
  await expect(page).toHaveURL(/\/signin(?:\?.*)?$/);
  await page.getByLabel("Username").fill(username);
  await page.getByRole("button", { name: "Join chat" }).click();
  await expect(page).toHaveURL(/\/chat\/global$/);
  await expect(page.getByRole("heading", { name: "Global Chat" })).toBeVisible();
  const response = await page.request.get("/api/session");
  expect(response.status()).toBe(200);
  const session = await response.json();
  expect(session.user.displayName).toBe(username);
  expect(Object.hasOwn(session, "token")).toBe(false);
  return session;
}

export async function sendMessage(page, text) {
  await page.getByPlaceholder("Type your message here...").fill(text);
  await page.getByRole("button", { name: "Send message" }).click();
}

export async function sessionCookie(context) {
  const cookie = (await context.cookies()).find(cookie => cookie.name === "chat_session");
  expect(Boolean(cookie?.httpOnly)).toBe(true);
  expect(cookie?.sameSite).toBe("Lax");
  return cookie;
}
