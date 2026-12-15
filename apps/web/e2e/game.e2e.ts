import { expect, test } from "@playwright/test";
import { button, logged, newGame, playUntil, press } from "./play";

test("resigning in a two-player game: the confirmation, Game over and Rematch", async ({
  page,
}) => {
  await newGame(page, { seed: "pt-r", twoPlayers: true });
  await playUntil(page, (names) => names.includes("Roll"));
  await page.getByRole("button", { name: "Menu", exact: true }).filter({ visible: true }).click();
  await press(page, "Player 1");
  const confirm = page.locator(".menu-confirm");
  await expect(confirm).toContainText(
    "Their buildings go back to the bank and their properties are auctioned.",
  );
  await press(page, "Resign Player 1");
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

test("leaving an unsaved game asks first: Back shows a dialog, reload the browser's prompt", async ({
  page,
}) => {
  await newGame(page, { seed: "pt-r" });
  await press(page, "Roll"); // a real interaction, which the browser needs before it may ask

  await page.goBack();
  const dialog = page.getByRole("dialog", { name: "Leave game?" });
  await expect(dialog).toContainText("It isn't saved yet");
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
