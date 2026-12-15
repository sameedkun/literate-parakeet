/**
 * Layout check for the game screen at 1920, 1366, 1024, 900, 768 and 375 px wide, on both maps,
 * at the start of a turn, a buy decision and a crowded tile. Fails if a tile name or route card
 * overflows (a word that doesn't fit, or more than two lines), if a piece covers a name or price, if a name is below the readable
 * minimum, if a board of tablet size or larger hides names, or if the page scrolls sideways.
 * Saves a screenshot of every case.
 *
 *   pnpm --filter @game/web check:layout [outDir]
 *
 * Starts its own Vite dev server. Uses the installed Edge locally and Chrome in CI.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { findPositions } from "./positions";

const out = process.argv[2] ?? "layout-shots";
mkdirSync(out, { recursive: true });
const WIDTHS: [number, number][] = [
  [1920, 1080],
  [1366, 768],
  [1024, 768],
  [900, 1100],
  [768, 1024],
  [375, 812],
];
/** At these widths and up, every tile shows its name. */
const NAMES_FROM = 768;

const positions = findPositions(["classic", "pakistan"]);
if (positions.length !== 6) throw new Error(`expected 6 positions, found ${positions.length}`);

const server = await createServer({
  root: fileURLToPath(new URL("..", import.meta.url)),
  server: { port: 5199, strictPort: false },
  logLevel: "error",
});
await server.listen();
const base = server.resolvedUrls?.local[0] ?? "http://localhost:5199/";
const browser = await chromium.launch({ channel: process.env.CI ? "chrome" : "msedge" });
const problems: string[] = [];

for (const [width, height] of WIDTHS) {
  const mobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: mobile ? 2 : 1,
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion: "reduce",
  });
  for (const pos of positions) {
    const page = await context.newPage();
    await page.goto(
      `${base}?seed=${pos.seed}&players=6&map=${pos.map}&preset=classic&at=${pos.at}`,
    );
    await page.waitForSelector(".board .tile");
    await page.waitForFunction(() => document.fonts.status === "loaded");
    await page.waitForTimeout(500);
    // A string, so the bundler adds no helpers that don't exist in the page.
    const report = (await page.evaluate(`(() => {
      const issues = [];
      const fits = (el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1;
      const tiles = [...document.querySelectorAll(".board .tile")];
      const unnamed = [];
      for (const tile of tiles) {
        const name = tile.querySelector(".tile-name:not(.probe)");
        const label = tile.getAttribute("aria-label")?.split(",")[0] ?? "?";
        if (!name) {
          const box = tile.querySelector("[data-name-box]");
          unnamed.push(label + " " + box.clientWidth + "×" + box.clientHeight);
          continue;
        }
        const size = parseFloat(getComputedStyle(name).fontSize);
        if (size < 10.5) issues.push(\`\${label}: name at \${size}px\`);
        if (!fits(name)) issues.push(\`\${label}: name overflows its box\`);
        const priceRow = tile.querySelector(".price-row");
        if (priceRow && priceRow.scrollWidth > priceRow.clientWidth + 1) issues.push(\`\${label}: price row overflows\`);
      }
      // Pieces never cover a name or a price (each piece stays clear of both).
      const overlap = (p, q) => p.left < q.right - 0.5 && q.left < p.right - 0.5 && p.top < q.bottom - 0.5 && q.top < p.bottom - 0.5;
      for (const tile of tiles) {
        const label = tile.getAttribute("aria-label")?.split(",")[0] ?? "?";
        const texts = [...tile.querySelectorAll(".tile-name:not(.probe), .tile-price, .stamp")].map((e) => e.getBoundingClientRect());
        for (const slot of tile.querySelectorAll(".lane .token-slot")) {
          const r = slot.getBoundingClientRect();
          if (texts.some((t) => t.width > 0 && overlap(r, t))) issues.push(\`\${label}: a piece covers the name or price\`);
          const t = tile.getBoundingClientRect();
          if (r.left < t.left - 0.5 || r.right > t.right + 0.5) issues.push(\`\${label}: a piece sticks out of the tile\`);
        }
      }
      for (const card of document.querySelectorAll(".route-name")) {
        if (card.offsetParent && card.scrollWidth > card.clientWidth + 1) issues.push(\`route card "\${card.textContent}" overflows\`);
      }
      if (document.documentElement.scrollWidth > window.innerWidth + 1) issues.push("the page scrolls sideways");
      return { issues, unnamed, tiles: tiles.length };
    })()`)) as { issues: string[]; unnamed: string[]; tiles: number };
    const where = `${width}px ${pos.map} ${pos.kind}`;
    for (const issue of report.issues) problems.push(`${where}: ${issue}`);
    if (width >= NAMES_FROM && report.unnamed.length > 0)
      problems.push(
        `${where}: ${report.unnamed.length} of ${report.tiles} tiles show no name (${report.unnamed.join(", ")})`,
      );
    await page.screenshot({ path: join(out, `${width}-${pos.map}-${pos.kind}.png`) });
    await page.close();
  }
  await context.close();
}

await browser.close();
await server.close();
console.log(
  `Checked ${WIDTHS.length} widths × ${positions.length} positions; screenshots in ${out}.`,
);
if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("No overflowing or hidden tile names, and no piece covers a name or price.");
