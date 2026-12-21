/**
 * Online play through the UI against a real game server (started by playwright.config.ts with a
 * short seat hold). Two browser contexts are two different guests.
 */
import { expect, test, type Browser, type Page } from "@playwright/test";

async function guest(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  return context.newPage();
}

/** Play online → name → Create a room; returns the room code. */
async function createRoom(page: Page, name: string): Promise<string> {
  await page.goto("/online");
  await page.getByRole("textbox", { name: "Your name" }).fill(name);
  await page.getByRole("button", { name: "Create a room" }).click();
  await expect(page).toHaveURL(/\/r\/[A-Z0-9]{6}$/);
  await expect(page.getByText("Open seat").first()).toBeVisible();
  return page.url().split("/r/")[1] as string;
}

const cash = (page: Page) => page.locator(".rail-players .player-cash").allInnerTexts();

/** Clicks the primary move, if this player has one. */
const playPrimary = (page: Page) =>
  page.evaluate(() => {
    const b = document.querySelector<HTMLButtonElement>(".board-col .actions .button.primary");
    if (!b || b.disabled) return false;
    b.click();
    return true;
  });

test("friends play online: lobby, chat, a game, a reload, mute, and a dropped player", async ({
  page: host,
  browser,
}) => {
  const code = await createRoom(host, "Hana");
  await host.getByText("Anyone can join").click();

  // The guest finds the public room in Open rooms.
  const gus = await guest(browser);
  await gus.goto("/online");
  await gus.getByRole("textbox", { name: "Your name" }).fill("Gus");
  const listed = gus.locator(".room-row", { hasText: "Hana's room" });
  await expect(listed).toContainText("1 of 4 seats");
  await listed.getByRole("button", { name: /Join/ }).click();
  await expect(gus).toHaveURL(new RegExp(`/r/${code}$`));

  // Lobby: the host adds a bot and changes the rules, which asks the guest to be ready again.
  await gus.getByRole("button", { name: "I'm ready" }).click();
  await expect(host.locator(".seat-row", { hasText: "Gus" })).toContainText("Ready");
  await host.getByRole("button", { name: "Add a bot" }).first().click();
  await host.getByText("Quick", { exact: true }).click();
  await expect(gus.getByRole("button", { name: "I'm ready" })).toBeVisible();
  await expect(gus.locator(".room-summary")).toContainText("Quick rules");
  await expect(host.getByRole("button", { name: "Start game" })).toBeDisabled();

  // Chat.
  await gus.getByRole("textbox", { name: "Message" }).fill("hello from Gus");
  await gus.getByRole("button", { name: "Send" }).click();
  await expect(host.locator(".chat-list")).toContainText("hello from Gus");

  await gus.getByRole("button", { name: "I'm ready" }).click();
  await host.getByRole("button", { name: "Start game" }).click();
  for (const p of [host, gus]) {
    await expect(p.locator(".board")).toBeVisible();
    await expect(p.locator(".topbar-info")).toContainText(`Room ${code}`);
    await p.locator(".rail-controls").getByText("Instant").click();
  }

  // Play a while: both screens follow the server.
  let moves = 0;
  for (let i = 0; i < 400 && moves < 25; i++) {
    if (await playPrimary(host)) moves++;
    if (await playPrimary(gus)) moves++;
    await host.waitForTimeout(100);
  }
  expect(moves).toBeGreaterThanOrEqual(10);
  await expect(async () => expect(await cash(gus)).toEqual(await cash(host))).toPass();

  // A reload rejoins the same seat with the same game.
  await gus.reload();
  await expect(gus.locator(".board")).toBeVisible();
  await expect(async () => expect(await cash(gus)).toEqual(await cash(host))).toPass();

  // Mute: the host stops seeing Gus's messages.
  await host.locator(".rail-controls").getByRole("button", { name: "Menu" }).click();
  await host.getByRole("button", { name: "Mute Gus" }).click();
  await host.getByRole("button", { name: "Back to the game" }).click();
  await gus.getByRole("tab", { name: /Chat/ }).click();
  await gus.getByRole("textbox", { name: "Message" }).fill("you can't see this");
  await gus.getByRole("button", { name: "Send" }).click();
  await expect(gus.locator(".chat-list")).toContainText("you can't see this");
  await host.getByRole("tab", { name: /Chat/ }).click();
  await expect(host.locator(".side-chat")).not.toContainText("you can't see this");

  // Gus drops: the seat is held, then the server's bot plays it.
  await gus.context().close();
  const gusRow = host.locator(".rail-players .player", { hasText: "Gus" });
  await expect(gusRow).toContainText("Reconnecting");
  await expect(gusRow).toContainText("Bot playing", { timeout: 15_000 });
});

test("lobby names and pieces; the host ends the game, goes back to the lobby, and a guest leaves", async ({
  page: host,
  browser,
}) => {
  // No invite key on this server: the field isn't shown.
  await host.goto("/online");
  await expect(host.getByRole("button", { name: "Create a room" })).toBeVisible();
  await expect(host.getByLabel("Invite key")).toHaveCount(0);
  const code = await createRoom(host, "Hana");
  const gus = await guest(browser);
  await gus.goto("/online");
  await gus.getByRole("textbox", { name: "Your name" }).fill("Gus");
  await gus.getByLabel("Room code or link").fill(code);
  await gus.getByRole("button", { name: "Join", exact: true }).click();

  // Gus renames himself and picks a free piece; the host's piece is taken.
  await gus.getByRole("button", { name: "Change name" }).click();
  await gus.getByRole("textbox", { name: "Your name" }).fill("Gustav");
  await gus.getByRole("button", { name: "Save" }).click();
  await expect(host.locator(".seat-row", { hasText: "Gustav" })).toBeVisible();
  await gus.locator(".seat-row .token-picker summary").click();
  await expect(gus.getByRole("button", { name: "kite, Hana has it" })).toBeDisabled();
  await gus.getByRole("button", { name: "rocket", exact: true }).click();
  await expect(gus.locator(".seat-row .token-picker summary")).toHaveAttribute(
    "aria-label",
    "Token: rocket",
  );

  await gus.getByRole("button", { name: "I'm ready" }).click();
  await host.getByRole("button", { name: "Add a bot" }).first().click();
  await host.getByRole("button", { name: "Start game" }).click();
  await expect(gus.locator(".board")).toBeVisible();

  // The host ends the game for everyone: both see the standings.
  await host.locator(".rail-controls").getByRole("button", { name: "Menu" }).click();
  await host.getByRole("button", { name: "End the game for everyone" }).click();
  await host.getByRole("button", { name: "End the game", exact: true }).click();
  for (const p of [host, gus]) {
    await p.locator(".board-col").getByRole("button", { name: "See results" }).click();
    await expect(p.locator(".gameover")).toContainText("The host ended the game");
  }
  await expect(gus.locator(".gameover")).toContainText("Waiting for Hana");

  // Back to the lobby: same players, ready to change settings and start again.
  await host.getByRole("button", { name: "Back to the lobby" }).click();
  for (const p of [host, gus]) {
    await expect(p.getByRole("heading", { name: `Room ${code}` })).toBeVisible();
    await expect(p.locator(".seat-row", { hasText: "Gustav" })).toBeVisible();
  }
  await gus.getByRole("button", { name: "I'm ready" }).click();
  await host.getByRole("button", { name: "Start game" }).click();
  await expect(gus.locator(".board")).toBeVisible();

  // Gus leaves on purpose (not quitting): a bot plays his seat.
  await gus.locator(".topbar").getByRole("button", { name: "Leave" }).click();
  const dialog = gus.getByRole("dialog", { name: "Leave the game?" });
  await expect(dialog.getByRole("button", { name: "Quit" })).toBeVisible();
  await dialog.getByRole("button", { name: "Leave game" }).click();
  await expect(gus).toHaveURL(/\/online$/);
  await expect(host.locator(".rail-players .player", { hasText: "Gustav" })).toContainText(
    "Bot playing",
  );
});

test("the host removes a guest, who can't come back; a bad code is explained", async ({
  page: host,
  browser,
}) => {
  const code = await createRoom(host, "Hana");
  const kim = await guest(browser);
  await kim.goto("/online");
  await kim.getByRole("textbox", { name: "Your name" }).fill("Kim");
  await kim.getByLabel("Room code or link").fill(code.toLowerCase());
  await kim.getByRole("button", { name: "Join", exact: true }).click();
  await expect(kim.getByRole("button", { name: "I'm ready" })).toBeVisible();

  await host.getByRole("button", { name: "Remove Kim" }).click();
  await host.getByRole("button", { name: "Remove Kim from the room" }).click();
  await expect(kim.getByText("You were removed from this room")).toBeVisible();
  await expect(host.locator(".seat-row", { hasText: "Kim" })).toHaveCount(0);
  await kim.reload();
  await expect(kim.getByText("Can't join this room")).toBeVisible();

  await kim.goto("/r/ZZZZZZ");
  await expect(kim.getByText(/no room with the code ZZZZZZ/)).toBeVisible();
});

test("on a laptop screen the in-game chat and log fit on screen", async ({ browser }) => {
  // 1200–1399 px wide: board and one side column. Chat used to be missing here (it only opened as
  // a sheet, whose button is hidden at this width) and the side column ran below the screen.
  for (const [width, height] of [
    [1366, 768],
    [1366, 650],
  ] as const) {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    await createRoom(page, "Hana");
    for (let i = 0; i < 3; i++) {
      await page.getByRole("button", { name: "Add a bot" }).first().click();
      await expect(page.getByText("Open seat")).toHaveCount(2 - i);
    }
    await page.getByRole("button", { name: "Start game" }).click();
    await expect(page.locator(".board")).toBeVisible();
    // The box's top and bottom, and the window height, so a failure says by how much.
    const where = (selector: string) =>
      page.locator(selector).evaluate((e) => {
        const r = e.getBoundingClientRect();
        return { top: Math.round(r.top), bottom: Math.round(r.bottom), window: innerHeight };
      });
    const inView = (selector: string) =>
      expect(async () => {
        const box = await where(selector);
        expect(
          box.bottom > box.top && box.top >= 0 && box.bottom <= box.window,
          `${selector} at ${width}×${height}: ${JSON.stringify(box)}`,
        ).toBe(true);
      }).toPass({ timeout: 10_000 });
    await inView(".rail-side .log-scroll");
    await page.getByRole("tab", { name: /Chat/ }).click();
    const message = page.getByRole("textbox", { name: "Message" });
    await expect(message).toBeVisible();
    await inView(".rail-side .side-chat");
    await message.fill(`hello at ${width}×${height}`);
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.locator(".side-chat .chat-list")).toContainText(
      `hello at ${width}×${height}`,
    );
    // The page itself doesn't scroll: the log and chat scroll inside the side column.
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(
      height,
    );
    await context.close();
  }
});
