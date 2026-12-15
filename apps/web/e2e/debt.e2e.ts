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

test("a debt paid by selling houses first", async ({ page }) => {
  // Quick deals Player 1 the Old Town set (seed pt-43). With $300 they build all they can, so the
  // first tax or rent is a debt.
  await newGame(page, { seed: "pt-43", preset: "quick", startingCash: 300 });
  await playUntil(page, (names) => names.includes("Roll"));
  await press(page, "Manage");
  const sheet = page.locator(".sheet.manage");
  const build = sheet.getByRole("button", { name: /^Build/ }).and(sheet.locator(":enabled"));
  for (let i = 0; i < 10 && (await build.count()) > 0; i++) await build.first().click();
  await sheet.getByRole("button", { name: "Done", exact: true }).click();
  await playUntil(page, inDebt);
  const raised = await raiseCash(page);
  expect(raised[0]).toMatch(/^Sell one/);
  await press(page, /^Pay \$/);
  await expect(log(page)).toContainText("Player 1 sold a house on");
  await expect(log(page)).toContainText("Player 1 paid off the debt.");
});

test("a debt to the bank ends in bankruptcy", async ({ page }) => {
  // The first debt is paid by mortgaging Corn Exchange; the next one (a jail fine) ends it.
  await newGame(page, { seed: "pt-114", startingCash: 300 });
  await playUntil(page, inDebt);
  await raiseCash(page);
  await press(page, /^Pay \$/);
  await playUntil(page, inDebt);
  await expect(page.locator(".actions-alarm").filter({ visible: true })).toContainText(
    "to the bank",
  );
  await setSpeed(page, "normal"); // so the bots don't play on before the log is checked
  await press(page, "Declare bankruptcy");
  await press(page, "Yes, declare bankruptcy");
  // To the bank: no player takes over, and the mortgaged lot goes back unmortgaged.
  await expect(log(page).getByText("Player 1 went bankrupt.", { exact: true })).toBeVisible();
  await expect(log(page)).toContainText("Corn Exchange went back to the bank (unmortgaged).");
  await expect(log(page)).not.toContainText("paid off the mortgage");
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
