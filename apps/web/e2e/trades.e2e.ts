import { expect, test } from "@playwright/test";
import { log, newGame, playUntil, press } from "./play";

test("proposing a trade: the dialog checks the offer, the bot answers", async ({ page }) => {
  await newGame(page, { seed: "pt-trade" });
  await playUntil(page, (names) => names.includes("Trade"));
  await press(page, "Trade");
  const sheet = page.locator(".sheet.trade");
  await expect(sheet).toBeVisible();
  // Nothing chosen yet: Send waits, and says why.
  await expect(sheet.getByRole("button", { name: "Send offer" })).toBeDisabled();
  await expect(sheet.getByText("Choose what to give or get.")).toBeVisible();
  // $10 for nothing: the bot takes it.
  await sheet.locator(".trade-side").first().getByRole("button", { name: "10 more" }).click();
  await sheet.getByRole("button", { name: "Send offer" }).click();
  await expect(sheet).toBeHidden();
  await expect(log(page)).toContainText(/accepted Player 1's trade/);
});

test("countering a bot's offer opens the dialog with their terms", async ({ page }) => {
  await newGame(page, { seed: "pt-2" });
  await playUntil(page, (names) => names.includes("Accept"));
  await press(page, "Counter");
  const sheet = page.locator(".sheet.trade");
  await expect(sheet.getByRole("heading", { name: /^Counter .*'s offer$/ })).toBeVisible();
  await expect(sheet.locator(".trade-item input:checked")).toHaveCount(1);
  await sheet.getByRole("button", { name: "Send counter-offer" }).click();
  await expect(sheet).toBeHidden();
  await expect(log(page)).toContainText("Player 1 offered");
});
