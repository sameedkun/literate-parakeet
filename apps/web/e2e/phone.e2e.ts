import { expect, test, type Page } from "@playwright/test";
import { button, newGame, playUntil, press } from "./play";

// A 375×812 phone with touch: `press` taps.

/** Every action button is fully on screen without scrolling. */
async function actionsOnScreen(page: Page) {
  await page.evaluate(() => window.scrollTo(0, 0));
  const buttons = page.locator(".phone-actions button").filter({ visible: true });
  expect(await buttons.count()).toBeGreaterThan(0);
  for (const b of await buttons.all()) await expect(b).toBeInViewport({ ratio: 1 });
}

test("Setup: player names have room on a phone", async ({ page }) => {
  await page.goto("/new");
  await expect(page.locator(".player-row")).toHaveCount(3);
  const widths = await page
    .locator(".player-row .name-input")
    .evaluateAll((inputs) => inputs.map((i) => i.getBoundingClientRect().width));
  expect(widths).toHaveLength(3);
  for (const w of widths) expect(w).toBeGreaterThanOrEqual(120);
});

test("two humans and a bot: a turn by touch, handovers, and the bid banner", async ({ page }) => {
  await newGame(page, { seed: "pt-2", humans: [1] });
  await expect(page.getByRole("dialog", { name: "Pass to Player 1" })).toBeVisible();
  await press(page, "I'm Player 1, continue");
  await press(page, "Roll");
  // No deed on a phone's stage: the decision's facts sit with the buttons.
  const facts = page.locator(".phone-actions .buy-facts");
  await expect(facts).toContainText("You own 0 of 3");
  await expect(facts).toContainText("Cash after$1,425");
  await press(page, "Buy Willow Walk for $75");
  await press(page, "End turn");
  // Bilal (a bot) plays, then the phone goes to Sara.
  await expect(page.getByRole("dialog", { name: "Pass to Sara" })).toBeVisible();
  await press(page, "I'm Sara, continue");
  await press(page, "Roll");
  await press(page, /^Auction it$|^Decline$/);
  // Player 1 bids on Sara's turn: no handover, a banner names the bidder instead.
  await expect(page.locator(".phone-actions .bid-bar")).toHaveText(/^Player 1.s bid$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await actionsOnScreen(page);
});

test("the action buttons don't move when the status line wraps", async ({ page }) => {
  await newGame(page, { seed: "pt-a" });
  await press(page, "Roll");
  const buy = button(page, /^Buy /);
  await expect(buy).toBeVisible();
  const before = await buy.boundingBox();
  // A long event (several lines) in the status line above the actions.
  await page.locator(".event-text").evaluate((el) => {
    el.textContent =
      "Player 1 drew Community Fund: a very long card text that wraps onto three lines on a phone.";
  });
  await page.waitForTimeout(100);
  expect(await buy.boundingBox()).toEqual(before);
});

test("an auction's Pass is on screen", async ({ page }) => {
  await newGame(page, { seed: "pt-a" });
  await press(page, "Roll");
  await press(page, "Auction it");
  await expect(button(page, "Pass")).toBeVisible();
  await actionsOnScreen(page);
});

test("a bot's trade offer opens with Accept and Turn it down on screen", async ({ page }) => {
  await newGame(page, { seed: "pt-2" });
  await playUntil(page, (names) => names.includes("Accept"));
  const dialog = page.locator(".offer-dialog");
  await expect(dialog).toBeVisible();
  for (const name of ["Accept", "Turn it down"]) {
    await expect(dialog.getByRole("button", { name, exact: true })).toBeInViewport({ ratio: 1 });
  }
  // Put off: the offer waits in the bottom panel instead.
  await press(page, "Decide later");
  await expect(dialog).toBeHidden();
  await actionsOnScreen(page);
  await press(page, "Turn it down");
});

test("watching bots: no empty action bar", async ({ page }) => {
  await page.goto("/game?seed=w1&players=4&map=classic&preset=classic");
  await expect(page.locator(".board")).toBeVisible();
  await expect(page.locator(".phone-panel")).toBeHidden();
  await expect(page.locator(".phone-more")).toBeVisible();
});

test("a first-game hint shows once on a phone, with the moves", async ({ page }) => {
  // It used to show twice: on the board's stage and again in the bottom panel.
  await newGame(page, { seed: "pt-2", humans: [1] });
  await press(page, "I'm Player 1, continue");
  await expect(page.locator(".hint-banner").filter({ visible: true })).toHaveCount(1);
  await expect(page.locator(".phone-actions .hint-banner")).toBeVisible();
});
