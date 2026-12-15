import { expect, test } from "@playwright/test";
import { button, newGame, playUntil } from "./play";

/**
 * The Phase 2 acceptance test (proposal 0002 §6): after one visit the app works with no network.
 * A whole game is played offline, saved, and continued after a reload, still offline.
 */
test("after one visit, a complete game plays offline", async ({ page, context }) => {
  test.setTimeout(180_000); // a whole game through the UI
  await page.goto("/");
  // The service worker installs and precaches the app; from the next load it serves everything.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  const failed: string[] = [];
  page.on("requestfailed", (r) => failed.push(r.url()));

  // A short two-player game (person against a bot) from Setup, as offline as a plane.
  await newGame(page, { seed: "offline-1", preset: "quick", twoPlayers: true, roundLimit: 6 });
  await playUntil(page, (names) => names.includes("Roll") || names.includes("Roll again"));
  await page.reload();
  await expect(page.locator(".board")).toBeVisible();
  await playUntil(page, (names) => names.includes("See results"));
  await button(page, "See results").click();
  await expect(page.locator(".gameover")).toBeVisible();

  // Every screen, font and script came from the precache: nothing went to the network.
  expect(failed).toEqual([]);
});
