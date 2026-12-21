/**
 * Layout check for the game screen at 1920, 1366, 1024, 900, 768, 375 and 360 px wide, on every
 * map, at the start of a turn, a buy decision and a crowded tile. Fails if a tile name or route card
 * overflows (a word that doesn't fit, or more than two lines), if a piece covers a name or price, if a name is below the readable
 * minimum, if a board of tablet size or larger hides names, or if the page scrolls sideways.
 * Phone boards show short labels instead of names: a label fails if it is below LABEL_MIN px, if
 * any of it is outside its tile, if it wraps (corners may take two lines), or if an icon, the
 * jail cell, a piece or the lane's badges cover it. On every board, each lot's colour band must
 * be at least BAND_MIN px thick and stand out from its tile at 3 : 1, and on phones a piece,
 * the owner's badge and the buildings or mortgage badge never overlap. A house chip (phones, and
 * the left and right columns of larger boards) shows the house icon and the count (a hotel chip
 * an H) without stretching, and every run checks at least one on a left or right column tile. Player cards and chips never cut
 * text off. A phone and a laptop
 * size also run in dark mode, and every map also gets a late game (buildings, mortgages).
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
const VIEWPORTS: [number, number, ("light" | "dark")?][] = [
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
  [1366, 768, "dark"],
  [375, 812, "dark"],
];
/** The thinnest a colour band's colour may be, in px. */
const BAND_MIN = 6;
/** The smallest tile label on any board (the user's minimum for phones). */
const LABEL_MIN = 11;
/** Boards at least this wide must show every name and price (narrower ones are phone boards). */
const NAMES_FROM = 600;

const MAPS = ["classic", "pakistan", "japan"];
const positions = findPositions(MAPS);
if (positions.length !== MAPS.length * 4)
  throw new Error(`expected ${MAPS.length * 4} positions, found ${positions.length}`);

const server = await createServer({
  root: fileURLToPath(new URL("..", import.meta.url)),
  server: { port: 5199, strictPort: false },
  logLevel: "error",
});
await server.listen();
const base = server.resolvedUrls?.local[0] ?? "http://localhost:5199/";
const browser = await chromium.launch({ channel: process.env.CI ? "chrome" : "msedge" });
const problems: string[] = [];

for (const [width, height, theme = "light"] of VIEWPORTS) {
  const mobile = width < 600;
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: mobile ? 2 : 1,
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion: "reduce",
  });
  await context.addInitScript((t) => {
    const key = "estates.settings";
    const saved = JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, unknown>;
    localStorage.setItem(key, JSON.stringify({ ...saved, theme: t }));
  }, theme);
  let sideHouseChips = 0;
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
        // A side-column lot with buildings may drop its price on narrower boards, for the chip.
        const chipInstead = visible(tile.querySelector(".price-row .build-chip")) && /side-(left|right)/.test(tile.className);
        if (hasPrice && !visible(price) && !chipInstead) missing.push(label + " (price)");
        if (tile.classList.contains("name-overflow")) issues.push(\`\${label}: even the short name does not fit\`);
        if (!name) continue;
        const size = parseFloat(getComputedStyle(name).fontSize);
        if (size < 10.5) issues.push(\`\${label}: name at \${size}px\`);
        if (!fits(name)) issues.push(\`\${label}: name overflows its box\`);
        const side = [...tile.classList].find((c) => c.startsWith("side-"));
        if (side && side !== "side-corner") (sizesBySide[side] ??= new Set()).add(size);
        const priceRow = tile.querySelector(".price-row");
        if (priceRow && priceRow.scrollWidth > priceRow.clientWidth + 1) issues.push(\`\${label}: price row overflows\`);
        // A price row with a building chip stays inside its tile. (Rows with a mortgaged stamp or a
        // long price already stick out a little on tablets: I-029.)
        if (priceRow?.querySelector(".build-chip") && visible(priceRow)) {
          const pr = priceRow.getBoundingClientRect();
          const tr = tile.getBoundingClientRect();
          if (pr.left < tr.left - 0.5 || pr.right > tr.right + 0.5) issues.push(\`\${label}: price row sticks out of the tile\`);
        }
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
        // Across: the text itself. Up and down: the label's line box, which holds the ink of its
        // capitals (the font's ascent and descent reach past it without drawing anything).
        const ink = range.getBoundingClientRect();
        const line = el.getBoundingClientRect();
        const t = tile.getBoundingClientRect();
        if (ink.left < t.left - 0.5 || ink.right > t.right + 0.5 || line.top < t.top - 0.5 || line.bottom > t.bottom + 0.5)
          issues.push(\`\${label}: label "\${text}" is clipped by its tile\`);
        if (el.scrollWidth > el.clientWidth + 1) issues.push(\`\${label}: label "\${text}" overflows its box\`);
        const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
        if (lines > (tile.classList.contains("side-corner") ? 2 : 1)) issues.push(\`\${label}: label "\${text}" wraps to \${lines} lines\`);
        for (const other of tile.querySelectorAll(".tile-icon, .cell, .lane .token-slot, .owner-flag, .build-chip, .mortgage-badge")) {
          const r = other.getBoundingClientRect();
          if (r.width > 0 && overlap(r, line)) issues.push(\`\${label}: something covers label "\${text}"\`);
        }
      }
      // Colour bands: thick enough, and standing out from the tile (owned or not) at 3 : 1.
      const rgba = (css) => {
        const n = (css.match(/[\\d.]+/g) ?? []).map(Number);
        if (css.startsWith("color(")) return [n[0] * 255, n[1] * 255, n[2] * 255, n[3] ?? 1];
        return [n[0], n[1], n[2], n[3] ?? 1];
      };
      const over = (top, under) => top.slice(0, 3).map((v, i) => v * top[3] + under[i] * (1 - top[3])).concat(1);
      const lum = (c) => {
        const [r, g, b] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      for (const tile of tiles) {
        if (!tile.classList.contains("kind-property")) continue;
        const label = tile.getAttribute("aria-label")?.split(",")[0] ?? "?";
        const band = tile.querySelector(".band");
        if (!visible(band) || parseFloat(getComputedStyle(band).opacity) < 1) { issues.push(\`\${label}: no colour band\`); continue; }
        const across = /side-(left|right)/.test(tile.className) ? band.clientWidth : band.clientHeight;
        if (across < ${BAND_MIN}) issues.push(\`\${label}: colour band only \${across}px\`);
        const tileBg = rgba(getComputedStyle(tile).backgroundColor);
        const bodyBg = over(rgba(getComputedStyle(tile.querySelector(".body")).backgroundColor), tileBg);
        const bandBg = over(rgba(getComputedStyle(band).backgroundColor), tileBg);
        const r = Math.min(ratio(bandBg, tileBg), ratio(bandBg, bodyBg));
        if (r < 3) issues.push(\`\${label}: colour band at \${r.toFixed(2)} : 1 against its tile\`);
      }
      // Phones: a piece, the owner's badge and the buildings or mortgage badge never overlap.
      for (const tile of tiles) {
        const label = tile.getAttribute("aria-label")?.split(",")[0] ?? "?";
        const parts = [...tile.querySelectorAll(".lane .token-slot, .status .owner-flag, .status .build-chip, .status .mortgage-badge")]
          .filter(visible)
          .map((e) => ({ kind: e.classList.contains("token-slot") ? "piece" : e.className, r: e.getBoundingClientRect() }));
        for (let i = 0; i < parts.length; i++)
          for (let j = i + 1; j < parts.length; j++)
            if (parts[i].kind !== parts[j].kind && overlap(parts[i].r, parts[j].r))
              issues.push(\`\${label}: \${parts[i].kind} and \${parts[j].kind} overlap\`);
      }
      // A house chip (phones, and the side columns of larger boards) shows the house icon and the
      // count, a hotel chip an H; neither stretches. Counts the side-column house chips checked,
      // so a run without any fails.
      let sideHouseChips = 0;
      for (const chip of document.querySelectorAll(".board .status .build-chip, .board .price-row .build-chip")) {
        if (!visible(chip)) continue;
        const tile = chip.closest(".tile");
        const label = tile?.getAttribute("aria-label")?.split(",")[0] ?? "?";
        const r = chip.getBoundingClientRect();
        const hotel = chip.classList.contains("hotel-chip");
        const count = hotel ? chip : chip.querySelector(".build-count");
        const range = document.createRange();
        if (count) range.selectNodeContents(count);
        const t = range.getBoundingClientRect();
        const text = count?.textContent.trim() ?? "";
        const inside = (q) => q.width > 0 && q.left >= r.left - 0.5 && q.right <= r.right + 0.5 && q.top >= r.top - 0.5 && q.bottom <= r.bottom + 0.5;
        const tr = chip.closest(".status, .price-row").getBoundingClientRect();
        if (r.left < tr.left - 0.5 || r.right > tr.right + 0.5 || r.top < tr.top - 0.5 || r.bottom > tr.bottom + 0.5)
          issues.push(\`\${label}: building chip sticks out of its row\`);
        if (r.width > r.height * (hotel ? 1.5 : 2.4)) issues.push(\`\${label}: building chip stretched to \${Math.round(r.width)}px\`);
        // The text range is taller than its line (font ascent), so check it across only.
        const countFits = t.width > 0 && t.left >= r.left - 0.5 && t.right <= r.right + 0.5;
        if (!(hotel ? text === "H" : /^[1-4]$/.test(text)) || !countFits)
          issues.push(\`\${label}: building chip doesn't show its count\`);
        if (hotel) continue;
        const icon = chip.querySelector("svg.house");
        const ir = icon?.getBoundingClientRect();
        if (!visible(icon) || ir.width < 7 || ir.height < 7 || !inside(ir) || ir.right > t.left + 0.5)
          issues.push(\`\${label}: house chip doesn't show the house icon\`);
        if (tile.classList.contains("side-left") || tile.classList.contains("side-right")) sideHouseChips++;
      }
      // Player cards and chips: no text cut off or spilling out of its card.
      for (const el of document.querySelectorAll(".chip-text > *, .player-name, .player-cash, .player-sub, .player-status")) {
        if (!visible(el)) continue;
        const box = el.closest(".chip, .player").getBoundingClientRect();
        const r = el.getBoundingClientRect();
        if (el.scrollWidth > el.clientWidth + 1 || r.left < box.left - 0.5 || r.right > box.right + 0.5)
          issues.push(\`player card text "\${el.textContent.trim()}" is cut off\`);
      }
      for (const card of document.querySelectorAll(".route-name")) {
        if (card.offsetParent && card.scrollWidth > card.clientWidth + 1) issues.push(\`route card "\${card.textContent}" overflows\`);
      }
      if (document.documentElement.scrollWidth > window.innerWidth + 1) issues.push("the page scrolls sideways");
      return { issues, missing, boardWidth, sideHouseChips };
    })()`)) as { issues: string[]; missing: string[]; boardWidth: number; sideHouseChips: number };
    const where = `${width}×${height}${theme === "dark" ? " dark" : ""} ${pos.map} ${pos.kind}`;
    for (const issue of report.issues) problems.push(`${where}: ${issue}`);
    sideHouseChips += report.sideHouseChips;
    if (report.boardWidth >= NAMES_FROM && report.missing.length > 0)
      problems.push(
        `${where}: missing on a ${report.boardWidth}px board: ${report.missing.join(", ")}`,
      );
    await page.screenshot({
      path: join(
        out,
        `${width}x${height}${theme === "dark" ? "-dark" : ""}-${pos.map}-${pos.kind}.png`,
      ),
    });
    await page.close();
  }
  // The late games must put houses on the left or right column, so the side chips get checked.
  if (sideHouseChips === 0)
    problems.push(`${width}×${height} ${theme}: no house chip on a side tile was checked`);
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
  "Every name, price and label shown and fitting, one name size per side, no piece covering text, every colour band bold and clear.",
);
