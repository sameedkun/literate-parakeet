/**
 * Renders public/icon.svg to the PNG app icons the web manifest lists (run after changing it):
 *   pnpm --filter @game/web gen:icons
 * The icon's art stays inside the central 80%, so the same file works as a maskable icon.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const pub = fileURLToPath(new URL("../public/", import.meta.url));
const svg = readFileSync(`${pub}icon.svg`, "utf8");
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: "chrome" },
);
const page = await browser.newPage();
for (const [name, size] of [
  ["icon-192.png", 192],
  ["icon-512.png", 512],
  ["apple-touch-icon.png", 180],
] as const) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`,
  );
  await page.screenshot({ path: `${pub}${name}`, omitBackground: false });
  console.log(`wrote public/${name}`);
}
await browser.close();
