/**
 * Layout check for the game screen at 1920, 1366, 1024, 900, 768, 375 and 360 px wide, on every
 * map, at the start of a turn, a buy decision and a crowded tile. Fails if a tile name or route card
 * overflows (a word that doesn't fit, or more than two lines), if a piece covers a name or price, if a name is below the readable
 * minimum, if a board of tablet size or larger hides names, or if the page scrolls sideways.
 * Phone boards show short labels instead of names: a label fails if it is below LABEL_MIN px, if
 * any of it is outside its tile, if it wraps (corners may take two lines), or if an icon, the
 * jail cell, a piece or the lane's badges cover it.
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
/** Viewports: full screens, and browser windows shorter than the screen. */
const VIEWPORTS: [number, number][] = [
  [1920, 1080],
  [1920, 900],
  [1907, 905],
  [1366, 768],
  [1366, 650],
  [1280, 720],
  [1024, 768],
  [900, 1100],
  [768, 1024],
  [375, 812],
  [360, 780],
];
/** The smallest tile label on any board (the user's minimum for phones). */
const LABEL_MIN = 11;
/** Boards at least this wide must show every name and price (narrower ones are phone boards). */
const NAMES_FROM = 600;

const MAPS = ["classic", "pakistan", "japan"];
const positions = findPositions(MAPS);
if (positions.length !== MAPS.length * 3)
  throw new Error(`expected ${MAPS.length * 3} positions, found ${positions.length}`);

const server = await createServer({
  root: fileURLToPath(new URL("..", import.meta.url)),
  server: { port: 5199, strictPort: false },
  logLevel: "error",
});
await server.listen();
const base = server.resolvedUrls?.local[0] ?? "http://localhost:5199/";
const browser = await chromium.launch({ channel: process.env.CI ? "chrome" : "msedge" });
const problems: string[] = [];

for (const [width, height] of VIEWPORTS) {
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
      `${base}game?seed=${pos.seed}&players=6&map=${pos.map}&preset=classic&at=${pos.at}`,
    );
    await page.waitForSelector(".board .tile");
    await page.waitForFunction(() => document.fonts.status === "loaded");
    await page.waitForTimeout(500);
    // A string, so the bundler adds no helpers that don't exist in the page.
    const report = (await page.evaluate(`(() => {
      const issues = [];
      const fits = (el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1;
      const tiles = [...document.querySelectorAll(".board .tile")];
      const boardWidth = document.querySelector(".board").clientWidth;
      const visible = (el) => !!el && el.getClientRects().length > 0 && el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== "hidden";
      const missing = [];
      const sizesBySide = {};
      for (const tile of tiles) {
        const label = tile.getAttribute("aria-label")?.split(",")[0] ?? "?";
        const name = tile.querySelector(".tile-name:not(.probe)");
        const hasPrice = /, (\\$|₨|¥)[0-9]/.test(tile.getAttribute("aria-label") ?? "");
        const price = tile.querySelector(".tile-price, .stamp");
        if (!visible(name) || !name.textContent.trim()) missing.push(label + " (name)");
        if (hasPrice && !visible(price)) missing.push(label + " (price)");
        if (tile.classList.contains("name-overflow")) issues.push(\`\${label}: even the short name does not fit\`);
        if (!name) continue;
        const size = parseFloat(getComputedStyle(name).fontSize);
        if (size < 10.5) issues.push(\`\${label}: name at \${size}px\`);
        if (!fits(name)) issues.push(\`\${label}: name overflows its box\`);
        const side = [...tile.classList].find((c) => c.startsWith("side-"));
        if (side && side !== "side-corner") (sizesBySide[side] ??= new Set()).add(size);
        const priceRow = tile.querySelector(".price-row");
        if (priceRow && priceRow.scrollWidth > priceRow.clientWidth + 1) issues.push(\`\${label}: price row overflows\`);
      }
      for (const [side, sizes] of Object.entries(sizesBySide)) {
        if (sizes.size > 1) issues.push(\`\${side}: names in \${sizes.size} sizes (\${[...sizes].join(", ")} px)\`);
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
          if (r.left < t.left - 0.5 || r.right > t.right + 0.5 || r.top < t.top - 0.5 || r.bottom > t.bottom + 0.5)
            issues.push(\`\${label}: a piece sticks out of the tile\`);
        }
      }
      // Phone labels: one minimum size, fully inside the tile, one line (two on corners), and
      // nothing on top of them.
      for (const tile of tiles) {
        const el = tile.querySelector(".tile-label");
        if (!visible(el)) continue;
        const label = tile.getAttribute("aria-label")?.split(",")[0] ?? "?";
        const text = el.textContent;
        const size = parseFloat(getComputedStyle(el).fontSize);
        if (size < ${LABEL_MIN}) issues.push(\`\${label}: label "\${text}" at \${size}px\`);
        const range = document.createRange();
        range.selectNodeContents(el);
        const ink = range.getBoundingClientRect();
        const t = tile.getBoundingClientRect();
        if (ink.left < t.left - 0.5 || ink.right > t.right + 0.5 || ink.top < t.top - 0.5 || ink.bottom > t.bottom + 0.5)
          issues.push(\`\${label}: label "\${text}" is clipped by its tile\`);
        if (el.scrollWidth > el.clientWidth + 1) issues.push(\`\${label}: label "\${text}" overflows its box\`);
        const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
        if (lines > (tile.classList.contains("side-corner") ? 2 : 1)) issues.push(\`\${label}: label "\${text}" wraps to \${lines} lines\`);
        const box = el.getBoundingClientRect();
        for (const other of tile.querySelectorAll(".tile-icon, .cell, .lane .token-slot, .owner-flag, .build-chip, .mortgage-badge")) {
          const r = other.getBoundingClientRect();
          if (r.width > 0 && overlap(r, box)) issues.push(\`\${label}: something covers label "\${text}"\`);
        }
      }
      for (const card of document.querySelectorAll(".route-name")) {
        if (card.offsetParent && card.scrollWidth > card.clientWidth + 1) issues.push(\`route card "\${card.textContent}" overflows\`);
      }
      if (document.documentElement.scrollWidth > window.innerWidth + 1) issues.push("the page scrolls sideways");
      return { issues, missing, boardWidth };
    })()`)) as { issues: string[]; missing: string[]; boardWidth: number };
    const where = `${width}×${height} ${pos.map} ${pos.kind}`;
    for (const issue of report.issues) problems.push(`${where}: ${issue}`);
    if (report.boardWidth >= NAMES_FROM && report.missing.length > 0)
      problems.push(
        `${where}: missing on a ${report.boardWidth}px board: ${report.missing.join(", ")}`,
      );
    await page.screenshot({ path: join(out, `${width}x${height}-${pos.map}-${pos.kind}.png`) });
    await page.close();
  }
  await context.close();
}

await browser.close();
await server.close();
console.log(
  `Checked ${VIEWPORTS.length} widths × ${positions.length} positions; screenshots in ${out}.`,
);
if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(
  "Every name, price and label shown and fitting, one name size per side, no piece covering text.",
);
