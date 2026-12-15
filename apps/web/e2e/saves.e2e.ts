import { expect, test, type Page } from "@playwright/test";
import { button, log, newGame, playUntil, press } from "./play";

const menu = (page: Page) =>
  page.getByRole("button", { name: "Menu", exact: true }).filter({ visible: true }).click();

test("undo takes back a mortgage; the game is saved after every move and continues", async ({
  page,
}) => {
  await newGame(page, { seed: "pt-a" });
  await press(page, "Roll");
  await press(page, "Buy Ferry Road for $80");

  // Undo: only for builds, sales and mortgages, and only the player's latest.
  await expect(button(page, "Undo")).toHaveCount(0);
  await press(page, "Manage");
  const sheet = page.locator(".sheet.manage");
  await sheet.getByRole("button", { name: /^Mortgage/ }).click();
  await expect(sheet).toContainText("Mortgaged");
  await sheet.getByRole("button", { name: /^Undo/ }).click();
  await expect(sheet).toContainText("No buildings");
  await expect(sheet.getByRole("button", { name: /^Undo/ })).toHaveCount(0);
  await sheet.getByRole("button", { name: "Done", exact: true }).click();

  await press(page, "End turn");
  await playUntil(page, (names) => names.includes("Roll"));
  const round = await page.locator(".turn-sign").filter({ visible: true }).innerText();
  const history = await log(page).innerText();

  // A reload continues the game where it was, with its log.
  await page.reload();
  await expect(button(page, "Roll")).toBeVisible();
  expect(await page.locator(".turn-sign").filter({ visible: true }).innerText()).toBe(round);
  expect(await log(page).innerText()).toBe(history);

  // Save and exit; Home offers to continue it.
  await menu(page);
  await page.getByRole("button", { name: "Save and exit", exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  const resume = page.getByRole("button", { name: "Continue game" });
  await expect(resume).toBeVisible();
  await expect(page.locator(".home-saved")).toContainText(
    /^Classic board, round \d+\. Player 1 and 2 bots\. Saved just now\.$/,
  );
  await expect(page.getByRole("button", { name: "New game" })).not.toHaveClass(/primary/);
  await resume.click();
  await expect(page).toHaveURL(/\/game$/);
  await expect(button(page, "Roll")).toBeVisible();

  // Ending the game deletes the save.
  await menu(page);
  await page.getByRole("button", { name: "End game", exact: true }).click();
  await page.getByRole("button", { name: "End the game", exact: true }).click();
  await press(page, "Home");
  await expect(page.getByRole("button", { name: "New game" })).toHaveClass(/primary/);
  await expect(page.getByRole("button", { name: "Continue game" })).toHaveCount(0);
});

test("Back then Forward continues the game", async ({ page }) => {
  await newGame(page, { seed: "pt-a" });
  await press(page, "Roll");
  await press(page, "Buy Ferry Road for $80");
  await page.goBack();
  await expect(page).toHaveURL(/\/new$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/game$/);
  await expect(log(page)).toContainText("Ferry Road");
  await expect(button(page, "End turn")).toBeVisible();
});
