import { expect, test } from "@playwright/test";
import { button, log, newGame, playUntil, press } from "./play";

test("a speed-die shortcut: the dice show their pips, the choice moves the piece", async ({
  page,
}) => {
  await newGame(page, { seed: "pt-q", preset: "quick" });
  await playUntil(page, (names) => names.some((n) => /^Move \d+: /.test(n)));

  // The two dice keep their pips next to the speed die, and the speed die's word fits.
  const dice = await page.locator(".stage .dice").evaluate((row) => ({
    pips: [...row.querySelectorAll(".die.rolled .pip:not(.off)")].map(
      (p) => p.getBoundingClientRect().width,
    ),
    speed: [...row.querySelectorAll<HTMLElement>(".die.speed")].map((d) => ({
      text: d.innerText,
      fits: d.scrollWidth <= d.clientWidth + 1,
    })),
  }));
  expect(dice.pips.length).toBeGreaterThan(1);
  for (const w of dice.pips) expect(w).toBeGreaterThan(3);
  expect(dice.speed).toHaveLength(1);
  expect(dice.speed[0]?.fits).toBe(true);

  const choice = await button(page, /^Move \d+: /).innerText();
  const tile = choice.replace(/^Move \d+: /, "").trim();
  await press(page, choice.trim());
  await expect(log(page)).toContainText(`Player 1 moved to ${tile}`);
});

test("a full Quick game ends at the round limit and the results count the rounds played", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await newGame(page, { seed: "pt-q", preset: "quick" });
  await playUntil(page, (names) => names.includes("See results"), {}, 600);
  await press(page, "See results");
  const results = page.locator(".gameover");
  await expect(results).toContainText("Richest at the round limit, after 30 rounds.");
  await press(page, "Rematch");
  // A new game with a new seed: back to round 1, whatever Player 1's first move is.
  await expect(page.locator(".turn-sign").filter({ visible: true })).toContainText(/Round 1(?!\d)/);
  await expect(
    page.locator(".actions, .handover-card").filter({ visible: true }).getByRole("button").first(),
  ).toBeVisible();
});
