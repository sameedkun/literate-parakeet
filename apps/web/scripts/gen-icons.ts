/**
 * Renders the app icons and the link preview image (run after changing public/icon.svg or the
 * preview below):
 *   pnpm --filter @game/web gen:icons
 * - public/icon.svg → icon-192.png, icon-512.png, apple-touch-icon.png, favicon-32.png. The icon's
 *   art stays inside the central 80%, so the same file works as a maskable icon.
 * - public/og-image.png (1200×630): the card WhatsApp, iMessage, Slack and others show for a link.
 * Set CHROMIUM_PATH to use a Chromium build instead of the installed Chrome.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const pub = fileURLToPath(new URL("../public/", import.meta.url));
const svg = readFileSync(`${pub}icon.svg`, "utf8");
const favicon = readFileSync(`${pub}favicon.svg`, "utf8");
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: "chrome" },
);
const page = await browser.newPage();
for (const [name, size, art] of [
  ["icon-192.png", 192, svg],
  ["icon-512.png", 512, svg],
  ["apple-touch-icon.png", 180, svg],
  ["favicon-32.png", 32, favicon],
] as const) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${art}`,
  );
  await page.screenshot({ path: `${pub}${name}`, omitBackground: true });
  console.log(`wrote public/${name}`);
}

// The link preview: the app's own fonts (embedded, so nothing is fetched) and colours.
const require = createRequire(import.meta.url);
const font = (file: string) =>
  `data:font/woff2;base64,${readFileSync(require.resolve(file)).toString("base64")}`;
const fredoka = font("@fontsource/fredoka/files/fredoka-latin-600-normal.woff2");
const nunito = font("@fontsource/nunito/files/nunito-latin-800-normal.woff2");
const nunitoBold = font("@fontsource/nunito/files/nunito-latin-700-normal.woff2");
const colors = ["#ff3d7f", "#1e90ff", "#22c55e", "#ff8a00", "#8b5cf6", "#06b6d4"];
await page.setViewportSize({ width: 1200, height: 630 });
await page.setContent(`<!doctype html>
<style>
  @font-face { font-family: Fredoka; font-weight: 600; src: url(${fredoka}); }
  @font-face { font-family: Nunito; font-weight: 800; src: url(${nunito}); }
  @font-face { font-family: Nunito; font-weight: 700; src: url(${nunitoBold}); }
  html, body { margin: 0; }
  body {
    width: 1200px; height: 630px; box-sizing: border-box; padding: 0 90px;
    display: flex; align-items: center; gap: 64px; overflow: hidden;
    background: #d3ecfb radial-gradient(#b5dcf5 2.5px, transparent 3px) 0 0 / 34px 34px;
    color: #1d1b4c; font-family: Nunito, sans-serif;
  }
  .icon { width: 330px; height: 330px; flex: none; margin-left: -20px; }
  .icon svg { width: 100%; height: 100%; }
  .icon svg > rect:first-child { display: none; }
  h1 {
    margin: 0 0 18px; font: 600 148px/1 Fredoka, sans-serif; color: #fff;
    -webkit-text-stroke: 9px #1d1b4c; paint-order: stroke fill; text-shadow: 10px 10px 0 #1d1b4c;
  }
  p { margin: 0; }
  .lead { font-weight: 800; font-size: 46px; line-height: 1.15; }
  .more { margin-top: 14px; font-weight: 700; font-size: 31px; color: #4b4886; }
  .pieces { display: flex; gap: 14px; margin-top: 30px; }
  .pieces span {
    width: 38px; height: 38px; border-radius: 50%; border: 5px solid #1d1b4c;
    box-shadow: 4px 4px 0 #1d1b4c;
  }
</style>
<div class="icon">${svg}</div>
<div>
  <h1>WayPlay</h1>
  <p class="lead">Board games with friends.</p>
  <p class="more">Send a link and play online, or pass one phone around.</p>
  <div class="pieces">${colors.map((c) => `<span style="background:${c}"></span>`).join("")}</div>
</div>`);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: `${pub}og-image.png` });
console.log("wrote public/og-image.png");
await browser.close();
