import { expect, test } from "@playwright/test";
import { joinGuest, sameOrigin } from "./guest.mjs";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test("theme preference uses the configured daisyUI theme on first paint and on phones", async ({ page }) => {
  const enabled = process.env.THEME_SWITCHER_ENABLED !== "false";
  const html = page.locator("html");
  await joinGuest(page, "Night owl");
  await expect(html).toHaveAttribute("data-theme", "night");
  await page.getByRole("button", { name: "Toggle Sidebar", exact: false }).click();
  await page.getByRole("button", { name: /Night owl/ }).click();
  const select = page.getByRole("combobox", { name: "Theme", exact: true });
  if (enabled) {
    await select.selectOption("light");
    await expect(html).toHaveAttribute("data-theme", "light");
  } else {
    await expect(select).toHaveCount(0);
    expect((await page.request.post("/api/theme", { headers: sameOrigin, data: { theme: "light" } })).status()).toBe(403);
    // A preference saved on a previous deployment must also respect the switch at render time.
    await page.context().addCookies([{ name: "chat_theme", value: "light", url: page.url() }]);
  }

  const expectedTheme = enabled ? "light" : "night";
  const response = await page.reload();
  expect(response.ok()).toBe(true);
  const openingHtml = (await response.text()).match(/<html\b[^>]*>/i)?.[0] ?? "";
  expect(openingHtml).toContain(`data-theme="${expectedTheme}"`);
  await expect(html).toHaveAttribute("data-theme", expectedTheme);
});
