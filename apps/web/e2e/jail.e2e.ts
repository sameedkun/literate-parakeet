import { expect, test } from "@playwright/test";
import { log, logged, newGame, playUntil, press } from "./play";

// Seeds where Player 1 (Setup's default seats: Player 1, Sara and Bilal as bots) goes to jail early.

test("leaves jail by paying the fine", async ({ page }) => {
  await newGame(page, { seed: "pt-40" });
  await playUntil(page, (names) => names.some((n) => /^Pay the \$\d+ fine$/.test(n)));
  await expect(page.locator(".actions-info").filter({ visible: true })).toContainText("try 1 of 3");
  await press(page, /^Pay the \$\d+ fine$/);
  await expect(log(page)).toContainText("Player 1 paid the fine and left jail.");
});

test("leaves jail with a jail card", async ({ page }) => {
  await newGame(page, { seed: "pt-49" });
  await playUntil(page, (names) => names.some((n) => /jail card$/.test(n)));
  await press(page, /jail card$/);
  await expect(log(page)).toContainText("Player 1 used a jail card to leave jail.");
});

test("leaves jail by rolling doubles", async ({ page }) => {
  await newGame(page, { seed: "pt-140" });
  await playUntil(page, () => logged(page, "Player 1 rolled doubles and left jail."));
});

test("pays the fine after the last failed roll", async ({ page }) => {
  await newGame(page, { seed: "pt-40" });
  await playUntil(page, (names) => names.includes("Roll for doubles"));
  for (const attempt of [1, 2, 3]) {
    await playUntil(page, (names) => names.includes("Roll for doubles"));
    await expect(page.locator(".actions-info").filter({ visible: true })).toContainText(
      `try ${attempt} of 3`,
    );
    await press(page, "Roll for doubles");
  }
  await expect(log(page)).toContainText(
    "Player 1 paid the fine after the last attempt and left jail.",
  );
});
