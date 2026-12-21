/**
 * Plays WayPlay through the UI the way a person would: Setup's fields, then the visible buttons.
 * With a fixed seed and the same choices every run is the same game.
 *
 * The seeds in the tests were picked by simulating Setup's default seats with this policy (the
 * engine's `setup` + `chooseAction` for the bots) until the wanted moment came early. They depend
 * on the bots: when bot behaviour changes (milestone 5), re-pick them the same way.
 */
import { expect, type Locator, type Page } from "@playwright/test";

export interface GameOptions {
  seed: string;
  preset?: "classic" | "quick";
  /** Setting these customises the rules (the preset becomes "Custom"). */
  startingCash?: number;
  roundLimit?: number;
  /** Setup rows (0-based) to switch to Human; row 0 (Player 1) is human already. */
  humans?: number[];
  /** Remove the last default player (Bilal), for a two-player game. */
  twoPlayers?: boolean;
}

const phone = (page: Page) => (page.viewportSize()?.width ?? 1000) < 600;

/** Sets up a game on the Setup screen and starts it at Instant speed. */
export async function newGame(page: Page, o: GameOptions): Promise<void> {
  await page.goto("/new");
  if (o.preset === "quick") await page.getByText("Quick", { exact: true }).click();
  if (o.startingCash !== undefined || o.roundLimit !== undefined) {
    await page.getByText("Customise rules").click();
    if (o.startingCash !== undefined)
      await page.getByLabel("Starting cash").fill(String(o.startingCash));
    if (o.roundLimit !== undefined) await page.getByLabel("Round limit").fill(String(o.roundLimit));
  }
  for (const row of o.humans ?? []) {
    await page.locator(".player-row").nth(row).getByText("Human", { exact: true }).click();
  }
  if (o.twoPlayers) {
    await page
      .locator(".player-row")
      .last()
      .getByRole("button", { name: /^Remove/ })
      .click();
  }
  await page.getByText("Advanced", { exact: true }).click();
  await page.getByLabel(/^Seed/).fill(o.seed);
  await page.getByRole("button", { name: "Start game" }).click();
  await expect(page).toHaveURL(/\/game$/);
  await expect(page.locator(".board")).toBeVisible();
  // A handover card covers the controls: then the game starts at the default speed.
  if ((await page.locator(".handover").count()) === 0) await setSpeed(page, "instant");
}

interface Shown {
  name: string;
  disabled: boolean;
  primary: boolean;
}

/** The buttons a player can see in the action panel, a handover card or a received offer. */
async function shown(page: Page): Promise<Shown[]> {
  return page.evaluate(() =>
    [
      ...document.querySelectorAll<HTMLButtonElement>(
        ".handover-card button, .actions button, .offer-dialog .trade-foot button",
      ),
    ]
      .filter((b) => b.getClientRects().length > 0 && getComputedStyle(b).visibility !== "hidden")
      .map((b) => ({
        name: b.innerText.replace(/\s+/g, " ").trim(),
        disabled: b.disabled,
        primary: b.classList.contains("primary"),
      })),
  );
}

/** The visible button with exactly this name (or matching this pattern). */
export function button(page: Page, name: string | RegExp): Locator {
  return page
    .locator(".handover-card, .actions, .sheet, .gameover")
    .filter({ visible: true })
    .getByRole("button", { name, exact: typeof name === "string" })
    .filter({ visible: true })
    .first();
}

/** Clicks (or on a phone, taps) a visible button. */
export async function press(page: Page, name: string | RegExp): Promise<void> {
  const b = button(page, name);
  if (phone(page)) await b.tap();
  else await b.click();
}

export interface Policy {
  jail?: "roll" | "fine" | "card";
  trades?: "accept" | "reject";
  /** In debt: raise cash in Manage (sell, then mortgage) and pay, or declare bankruptcy. */
  debt?: "raise" | "bankrupt";
}

/** Raises cash in Manage until the debt's Pay button works (selling buildings before mortgaging). */
export async function raiseCash(page: Page): Promise<string[]> {
  const done: string[] = [];
  await press(page, "Manage");
  const sheet = page.locator(".sheet.manage");
  await expect(sheet).toBeVisible();
  for (let i = 0; i < 30; i++) {
    const pay = button(page, /^Pay \$/);
    if (await pay.isEnabled()) break;
    const sell = sheet.getByRole("button", { name: /^Sell one/ }).and(sheet.locator(":enabled"));
    const mortgage = sheet
      .getByRole("button", { name: /^Mortgage/ })
      .and(sheet.locator(":enabled"));
    const next =
      (await sell.count()) > 0
        ? sell.first()
        : (await mortgage.count()) > 0
          ? mortgage.first()
          : null;
    if (!next) break; // nothing left to raise: the debt can't be paid
    done.push((await next.innerText()).replace(/\s+/g, " ").trim());
    await next.click();
  }
  await sheet.getByRole("button", { name: "Done", exact: true }).click();
  return done;
}

/**
 * Plays the humans' moves by a simple policy until `stop` says so (checked before every move):
 * buy when possible, pass in auctions, roll in jail, turn down trades, take the first destination
 * of a speed-die shortcut, and raise cash for debts.
 */
export async function playUntil(
  page: Page,
  stop: (names: string[]) => boolean | Promise<boolean>,
  policy: Policy = {},
  maxMoves = 400,
): Promise<string[]> {
  const moves: string[] = [];
  for (let i = 0; i < maxMoves; i++) {
    let buttons: Shown[] = [];
    await expect(async () => {
      buttons = await shown(page);
      expect(buttons.some((b) => !b.disabled)).toBe(true);
    }).toPass({ timeout: 30_000 });
    const names = buttons.map((b) => b.name);
    if (await stop(names)) return moves;
    if (names.includes("See results"))
      throw new Error(`The game ended first. Moves: ${moves.join(", ")}`);
    const find = (re: RegExp) => names.find((n) => re.test(n));
    const primary = buttons.find((b) => b.primary);
    const inDebt =
      names.includes("Declare bankruptcy") || names.includes("Yes, declare bankruptcy");
    if (
      inDebt &&
      primary?.disabled &&
      (policy.debt ?? "raise") === "raise" &&
      names.includes("Manage")
    ) {
      const raised = await raiseCash(page);
      moves.push(...raised);
      if (raised.length > 0) continue;
      // Nothing left to sell or mortgage: fall through to bankruptcy.
    }
    const pick =
      find(/^I'm /) ??
      find(/^Continue$/) ??
      (policy.trades === "accept" ? find(/^Accept$/) : find(/^Turn it down$/)) ??
      find(/^Pass$/) ??
      find(/^Move \d/) ??
      (policy.jail === "fine" ? find(/^Pay the .* fine$/) : undefined) ??
      (policy.jail === "card" ? find(/jail card$/) : undefined) ??
      (inDebt && primary?.disabled
        ? (find(/^Yes, declare bankruptcy$/) ?? find(/^Declare bankruptcy$/))
        : undefined) ??
      (primary && !primary.disabled ? primary.name : undefined) ??
      buttons.find(
        (b) =>
          !b.disabled &&
          b.name !== "Manage" &&
          b.name !== "Undo" &&
          b.name !== "Trade" &&
          b.name !== "Decide later",
      )?.name;
    if (!pick) throw new Error(`Nothing to press among: ${names.join(" | ")}`);
    moves.push(pick);
    await press(page, pick);
  }
  throw new Error(`Still playing after ${maxMoves} moves`);
}

/** The game log (desktop rail). */
export function log(page: Page): Locator {
  return page.locator(".rail-side .log");
}

/** True once the log has this exact line. */
export async function logged(page: Page, line: string): Promise<boolean> {
  return (await log(page).getByText(line, { exact: true }).count()) > 0;
}

/** Sets the bot speed (e.g. "normal" so a moment can be checked before the bots play on). */
export async function setSpeed(page: Page, speed: "relaxed" | "normal" | "fast" | "instant") {
  if (phone(page)) {
    // Phones: speed is in the control row's Menu (the game menu, or a sheet when watching).
    await page.locator(".phone-more").getByRole("button", { name: "Menu", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.locator(`label:has(input[value=${speed}])`).click();
    await dialog.getByRole("button", { name: /^(Resume|Close)$/ }).click();
    await expect(dialog).toBeHidden();
    return;
  }
  await page.locator(`label:has(input[value=${speed}])`).filter({ visible: true }).first().click();
}
