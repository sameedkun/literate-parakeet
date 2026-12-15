import { expect, test } from "@playwright/test";
import { button, log, newGame, playUntil, press, raiseCash, setSpeed } from "./play";

// Custom games with $300 starting cash, so Player 1 runs out of money early.
const inDebt = (names: string[]) => names.includes("Declare bankruptcy");

test("a debt: raise cash in Manage, then pay", async ({ page }) => {
  await newGame(page, { seed: "pt-114", startingCash: 300 });
  await playUntil(page, inDebt);
  await expect(page.locator(".actions-alarm").filter({ visible: true })).toContainText("You owe");
  await expect(button(page, /^Pay \$/)).toBeDisabled();
  const raised = await raiseCash(page);
  expect(raised.length).toBeGreaterThan(0);
  await expect(button(page, /^Pay \$/)).toBeEnabled();
  await press(page, /^Pay \$/);
  await expect(log(page)).toContainText("Player 1 paid off the debt.");
});

test("a debt to the bank ends in bankruptcy", async ({ page }) => {
  await newGame(page, { seed: "pt-114", startingCash: 300 });
  await playUntil(page, inDebt);
  await expect(page.locator(".actions-alarm").filter({ visible: true })).toContainText(
    "You owe $60 to the bank",
  );
  await setSpeed(page, "normal"); // so the bots don't play on before the log is checked
  await press(page, "Declare bankruptcy");
  await press(page, "Yes, declare bankruptcy");
  // To the bank: no player takes over.
  await expect(log(page).getByText("Player 1 went bankrupt.", { exact: true })).toBeVisible();
});

test("a debt to a player ends in bankruptcy, and they take everything", async ({ page }) => {
  await newGame(page, { seed: "pt-293", startingCash: 300 });
  await playUntil(page, inDebt);
  await expect(page.locator(".actions-alarm").filter({ visible: true })).toContainText(
    "You owe $20 to Bilal",
  );
  await setSpeed(page, "normal"); // so the bots don't play on before the log is checked
  await press(page, "Declare bankruptcy");
  await press(page, "Yes, declare bankruptcy");
  await expect(log(page)).toContainText("Player 1 went bankrupt. Bilal takes everything.");
});
