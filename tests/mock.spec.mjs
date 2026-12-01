import { test, expect } from "@playwright/test";
import { sendMessage } from "./guest.mjs";

test("mock chat renders history, switches layout, and sends without connecting a room stream", async ({ page }) => {
  const roomCalls = [];
  page.on("request", request => {
    if (new URL(request.url()).pathname.startsWith("/api/rooms/")) roomCalls.push(request.method());
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Global Chat" })).toBeVisible();
  await expect(page.getByRole("log", { name: "Message history" }).getByRole("article").first()).toBeVisible();
  await page.getByRole("button", { name: "Alex Rivera" }).click();
  const compact = page.getByRole("checkbox", { name: "Compact Mode" });
  await compact.uncheck();
  await expect(compact).not.toBeChecked();
  await page.getByRole("button", { name: "Alex Rivera" }).click();

  const message = "Only in this local mock session";
  await sendMessage(page, message);
  await expect(page.getByText(message, { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Global Chat" })).toBeVisible();
  await expect(page.getByText(message, { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Alex Rivera" }).click();
  await expect(compact).not.toBeChecked();
  expect(roomCalls).toEqual([]);
});
