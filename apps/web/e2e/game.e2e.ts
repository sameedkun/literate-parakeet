import { expect, test } from "@playwright/test";
import { button, log, logged, newGame, playUntil, press, setSpeed } from "./play";

test("resigning in a two-player game: the confirmation, Game over and Rematch", async ({
  page,
}) => {
  await newGame(page, { seed: "pt-r", twoPlayers: true });
  await playUntil(page, (names) => names.includes("Roll"));
  await page.getByRole("button", { name: "Menu", exact: true }).filter({ visible: true }).click();
  await press(page, "Resign Player 1");
  const confirm = page.locator(".menu-confirm");
  await expect(confirm).toContainText(
    "Their buildings go back to the bank and their properties are auctioned.",
  );
  await press(page, "Yes, resign Player 1");
  await expect(log(page)).toContainText("Player 1 resigned.");
  await expect(log(page)).not.toContainText("Player 1 went bankrupt");
  await press(page, "See results");
  const results = page.locator(".gameover");
  await expect(results).toContainText("Sara won");
  await expect(results).toContainText("Last player standing, in round 1.");
  await press(page, "Rematch");
  await expect(results).toHaveCount(0);
  // A new game with a new seed: back to round 1, whatever Player 1's first move is.
  await expect(page.locator(".turn-sign").filter({ visible: true })).toContainText(/Round 1(?!\d)/);
  await expect(
    page.locator(".actions, .handover-card").filter({ visible: true }).getByRole("button").first(),
  ).toBeVisible();
});

test("the menu pauses the bots; Resume continues", async ({ page }) => {
  await newGame(page, { seed: "pt-a" });
  await setSpeed(page, "normal");
  await press(page, "Roll");
  await press(page, "Buy Ferry Road for $80");
  await press(page, "End turn");
  await page.getByRole("button", { name: "Menu", exact: true }).filter({ visible: true }).click();
  const before = await log(page).innerText();
  await page.waitForTimeout(2500);
  expect(await log(page).innerText()).toBe(before);
  await page.locator(".sheet").getByRole("button", { name: "Resume", exact: true }).click();
  await expect(async () => expect(await log(page).innerText()).not.toBe(before)).toPass();
});

test("ending early shows the standings, without the playback controls", async ({ page }) => {
  await newGame(page, { seed: "pt-a" });
  await press(page, "Roll");
  await page.getByRole("button", { name: "Menu", exact: true }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "End game", exact: true }).click();
  await page.getByRole("button", { name: "End the game", exact: true }).click();
  const results = page.locator(".gameover");
  await expect(results).toContainText("Game ended early");
  await expect(results).toContainText("Standings by net worth in round 1");
  await expect(results.locator(".ranking tbody tr")).toHaveCount(3);
  await expect(page.getByRole("button", { name: /^Pause$|^Resume$/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Skip animation" })).toHaveCount(0);
  await expect(page.locator("label:has(input[value=instant])")).toHaveCount(0);
});

test("bidding above the list price is flagged", async ({ page }) => {
  await newGame(page, { seed: "pt-a" });
  await press(page, "Roll");
  await press(page, "Auction it");
  const hint = page.locator(".bid-hint").filter({ visible: true });
  for (let i = 0; i < 6 && (await hint.count()) === 0; i++) {
    const bids = page
      .locator(".actions")
      .filter({ visible: true })
      .getByRole("button", { name: /^Bid \$/ });
    await expect(bids.first()).toBeVisible();
    await bids.first().click(); // the next minimum: the bots raise by $10
  }
  await expect(hint).toHaveText("Above list price ($80)");
});

test("Setup names the map's corner and offers a way back from Custom", async ({ page }) => {
  await page.goto("/new");
  await page.getByText("Customise rules").click();
  await expect(page.getByText("Jackpot on Town Square")).toBeVisible();
  await page.getByText("Pakistan", { exact: true }).click();
  await expect(page.getByText("Jackpot on Chai Dhaba")).toBeVisible();
  await page.getByLabel("Starting cash").fill("900");
  await expect(page.getByText("Custom (changed from Classic)")).toBeVisible();
  await page.getByRole("button", { name: "Reset to Classic" }).click();
  await expect(page.getByText(/^Custom \(/)).toHaveCount(0);
  await expect(page.getByLabel("Starting cash")).toHaveValue("1500");
});

test("with storage blocked, leaving asks first: Back shows a dialog, reload the browser's prompt", async ({
  page,
}) => {
  // As in private browsing with storage blocked: the game can't be saved.
  await page.addInitScript(() => Object.defineProperty(window, "indexedDB", { value: undefined }));
  await newGame(page, { seed: "pt-r" });
  await expect(
    page.getByText("This game won't be saved: your browser is blocking storage."),
  ).toBeVisible();
  await press(page, "Roll"); // a real interaction, which the browser needs before it may ask

  await page.goBack();
  const dialog = page.getByRole("dialog", { name: "Leave game?" });
  await expect(dialog).toContainText("this game can't be saved");
  await expect(page).toHaveURL(/\/game$/);
  await dialog.getByRole("button", { name: "Keep playing" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".board")).toBeVisible();

  const prompt = page.waitForEvent("dialog");
  void page.evaluate(() => window.location.reload());
  const unload = await prompt;
  expect(unload.type()).toBe("beforeunload");
  await unload.dismiss(); // stay
  await expect(page).toHaveURL(/\/game$/);
  await expect(page.locator(".board")).toBeVisible();

  await page.goBack();
  await dialog.getByRole("button", { name: "Leave game" }).click();
  await expect(page).toHaveURL(/\/new$/);
  // The game is gone: Forward doesn't bring it back.
  await page.goForward();
  await expect(page).toHaveURL(/\/$/);
});

test("the current piece's hop stays inside a top-row tile", async ({ page }) => {
  // Player 1 is sent to Lighthouse Point (top row) by a card, then rolls again.
  await newGame(page, { seed: "pt-151" });
  await playUntil(page, () => logged(page, "Player 1 moved to Lighthouse Point."));
  await expect(button(page, "Roll again")).toBeVisible();
  const overflow = await page.locator(".side-top .token.current").evaluate((token) => {
    const hop = token.getAnimations()[0];
    if (hop) {
      hop.pause();
      hop.currentTime = 0.27 * 1200; // the top of the hop
    }
    const tile = token.closest(".tile")?.getBoundingClientRect();
    if (!tile) throw new Error("the piece is not on a tile");
    const piece = token.getBoundingClientRect();
    return { above: tile.top - piece.top, below: piece.bottom - tile.bottom, animated: !!hop };
  });
  expect(overflow.animated).toBe(true);
  expect(overflow.above).toBeLessThanOrEqual(0.5);
  expect(overflow.below).toBeLessThanOrEqual(0.5);
});

test("shortcuts still work after clicking a speed button (a focused radio)", async ({ page }) => {
  // newGame clicks Instant last, so the speed radio has the focus.
  await newGame(page, { seed: "pt-a" });
  await expect(page.locator("input[value=instant]")).toBeFocused();
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog", { name: "Help" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("r");
  await expect(log(page)).toContainText("Player 1 rolled");
});
