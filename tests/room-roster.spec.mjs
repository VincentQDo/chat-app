import { expect, test } from "@playwright/test";
import { apiUrl, joinGuest, sessionCookie } from "./guest.mjs";

test("the room count follows distinct guests across tabs", async ({ page, browser }) => {
  await joinGuest(page, "Roster observer");
  const summary = page.locator("summary").filter({ hasText: /in room/ });
  await expect(summary).toHaveText("1 in room");
  const peer = await browser.newContext();
  try {
    const first = await peer.newPage();
    await joinGuest(first, "Roster peer");
    await expect(summary).toHaveText("2 in room");
    await summary.click();
    await expect(page.getByText("Roster peer · Online", { exact: true }).first()).toBeVisible();
    const second = await peer.newPage();
    await second.goto("/chat/global");
    await expect(second.locator("summary").filter({ hasText: /in room/ })).toHaveText("2 in room");
    const cookie = await sessionCookie(peer);
    const snapshot = await page.request.get(apiUrl + "/rooms/global/users", {
      headers: { Authorization: "Bearer " + cookie.value }
    });
    expect((await snapshot.json()).members.map(member => member.displayName).sort())
      .toEqual(["Roster observer", "Roster peer"]);
    await first.close();
    await expect(summary).toHaveText("2 in room");
  } finally { await peer.close(); }
  await expect(summary).toHaveText("1 in room");
});

test("the roster endpoint respects room access and matches the live snapshot", async ({ page, request }) => {
  async function createGuest(username) {
    const response = await request.post(apiUrl + "/auth/guest", { data: { username } });
    expect(response.status()).toBe(201);
    return response.json();
  }
  function roster(room, token) {
    const headers = token ? { Authorization: "Bearer " + token } : {};
    return request.get(apiUrl + "/rooms/" + room + "/users", { headers });
  }
  const peer = await createGuest("Offline peer");
  expect((await roster("global")).status()).toBe(401);
  const empty = await roster("global", peer.token);
  expect(empty.headers()["cache-control"]).toBe("private, no-store");
  expect(await empty.json()).toEqual({ members: [] });

  await joinGuest(page, "Room owner");
  const ownerToken = (await sessionCookie(page.context())).value;
  const conversation = await request.post(apiUrl + "/conversations", {
    headers: { Authorization: "Bearer " + ownerToken }, data: { recipientId: peer.user.id }
  });
  expect(conversation.status()).toBe(201);
  const { roomId } = await conversation.json();
  const outsider = await createGuest("Other guest");
  const denied = await roster(roomId, outsider.token);
  const missing = await roster(crypto.randomUUID(), outsider.token);
  expect([denied.status(), missing.status()]).toEqual([404, 404]);
  expect(await denied.text()).toBe(await missing.text());

  await page.addInitScript(() => {
    window.EventSource = class extends EventSource {
      constructor(...args) {
        super(...args);
        this.addEventListener("ready", event => { window.joinMembers = JSON.parse(event.data).members; });
      }
    };
  });
  await page.goto("/chat/dm/" + roomId);
  await expect.poll(() => page.evaluate(() => window.joinMembers?.length)).toBe(2);
  const snapshot = await roster(roomId, ownerToken);
  const { members } = await snapshot.json();
  expect(members).toEqual(await page.evaluate(() => window.joinMembers));
  expect(members).toEqual([
    { id: expect.any(String), displayName: "Room owner", online: true, present: true },
    { id: expect.any(String), displayName: "Offline peer", online: false, present: false }
  ]);
  expect(members[1].id).not.toBe(peer.user.id);
  const asPeer = await roster(roomId, peer.token);
  expect((await asPeer.json()).members).toContainEqual(members[1]);
  expect((await (await roster(roomId, ownerToken)).json()).members).toEqual(members);
});

test("phone roster opens, follows a departure, and closes", async ({ page, browser }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await joinGuest(page, "Phone observer");
  const peer = await browser.newPage();
  try {
    await joinGuest(peer, "Phone peer");
    await page.getByRole("button", { name: "2 in room" }).click();
    const drawer = page.getByRole("dialog", { name: "Room members" });
    await expect(drawer.getByText("Phone peer · Online")).toBeVisible();
    await peer.close();
    await expect(drawer.getByText("Phone peer · Online")).toHaveCount(0);
    await drawer.getByRole("button", { name: "Close" }).click();
    await expect(drawer).toBeHidden();
    await expect(page.getByRole("button", { name: "1 in room" })).toBeVisible();
  } finally {
    if (!peer.isClosed()) await peer.close();
  }
});
