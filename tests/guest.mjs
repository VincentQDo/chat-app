import { createRequire } from "node:module";
import { expect } from "@playwright/test";

export const { io } = createRequire(new URL("../client/package.json", import.meta.url))("socket.io-client");
export const apiUrl = `http://127.0.0.1:${process.env.TEST_API_PORT || 8320}`;

export async function joinGuest(page, username) {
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
