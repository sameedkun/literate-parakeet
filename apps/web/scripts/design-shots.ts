/**
 * Screenshots of the design mockups (/design/{a,b,c}) for review. Uses the Microsoft Edge that
 * ships with Windows (no browser download). Needs `pnpm dev` running.
 *
 *   pnpm --filter @game/web design:shots [outDir] [baseUrl]
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";

const out = process.argv[2] ?? "design-shots";
const base = process.argv[3] ?? "http://localhost:5173";
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: "msedge" });
const views = [
  {
    name: "desktop",
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
    isMobile: false,
  },
  { name: "phone", viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true },
];
for (const dir of ["a", "b", "c"]) {
  for (const map of ["classic", "pakistan"]) {
    for (const v of views) {
      const page = await browser.newPage({
        viewport: v.viewport,
        deviceScaleFactor: v.deviceScaleFactor,
        isMobile: v.isMobile,
        hasTouch: v.isMobile,
        reducedMotion: "reduce",
      });
      await page.goto(`${base}/design/${dir}${map === "pakistan" ? "?map=pakistan" : ""}`);
      await page.waitForSelector(".mock");
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      const file = join(out, `${dir}-${map}-${v.name}.png`);
      await page.screenshot({ path: file });
      console.log(file);
      await page.close();
    }
  }
}
await browser.close();
