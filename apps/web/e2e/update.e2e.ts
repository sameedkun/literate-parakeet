/**
 * Updating to a new version with real builds, a real service worker and the real game server: an
 * app from another version than the server is told so, and Reload brings in the version the web
 * host serves, not the cached one.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { build } from "vite";
import { readBuildInfo } from "../../../scripts/build-info";

const GAME_SERVER = "http://localhost:2598";
/** What the installed app runs; the game server runs the repository's version. */
const OLD = "0.5.999";
const NEW = readBuildInfo().version;
const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".json": "application/json",
};

let dir: string;
let host: Server;
let url: string;
/** The version the web host serves right now. */
let served = OLD;

async function buildApp(version: string) {
  const info = { version, commit: "e2e0000" };
  await build({
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "error",
    define: {
      __BUILD_INFO__: JSON.stringify(info),
      "import.meta.env.VITE_GAME_SERVER": JSON.stringify(GAME_SERVER),
    },
    build: { outDir: join(dir, version), emptyOutDir: true },
  });
  writeFileSync(join(dir, version, "version.json"), JSON.stringify(info));
}

test.beforeAll(async () => {
  test.setTimeout(120_000);
  dir = mkdtempSync(join(tmpdir(), "wayplay-update-"));
  await buildApp(OLD);
  await buildApp(NEW);
  host = createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    const file = extname(path) ? path : "/index.html";
    try {
      const body = readFileSync(join(dir, served, file));
      res.setHeader("Content-Type", TYPES[extname(file)] ?? "application/octet-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => host.listen(0, resolve));
  url = `http://localhost:${(host.address() as AddressInfo).port}`;
});

test.afterAll(() => {
  host.close();
  rmSync(dir, { recursive: true, force: true });
});

test.beforeEach(() => {
  served = OLD;
});

test("an online player on an old version reloads into the new one, back in their seat", async ({
  page,
}) => {
  await page.goto(url);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.goto(`${url}/online`);
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const prompt = page.locator(".update-prompt");
  await expect(prompt).toContainText("New version available");

  // Into a game: the prompt stays out of the way until it's wanted.
  await prompt.getByRole("button", { name: "Later" }).click();
  await expect(prompt).toHaveCount(0);
  await page.getByRole("textbox", { name: "Your name" }).fill("Hana");
  await page.getByRole("button", { name: "Create a room" }).click();
  await page.getByRole("button", { name: "Add a bot" }).first().click();
  await page.getByRole("button", { name: "Start game" }).click();
  await expect(page.locator(".board")).toBeVisible();

  // Mid-deploy: the server is new, the web host isn't yet. No reload into the same app.
  let loads = 0;
  page.on("load", () => (loads += 1));
  await prompt.getByRole("button", { name: "Reload" }).click();
  await expect(prompt).toContainText("isn't quite ready");
  expect(loads).toBe(0);

  served = NEW;
  await prompt.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => loads).toBeGreaterThan(0);
  await expect(page.locator(".board")).toBeVisible();
  await expect(page.locator(".rail-players .player", { hasText: "Hana" })).not.toContainText(
    /Reconnecting|Bot playing/,
  );
  await expect(prompt).toHaveCount(0);
  await page.goto(url);
  await expect(page.locator(".home-version")).toHaveText(`WayPlay v${NEW} · e2e0000`);
});

test("What's new shows once to a returning player, and not to a new one", async ({ page }) => {
  const news = page.getByRole("dialog", { name: "What's new in v0.5" });
  await page.goto(url);
  await expect(page.locator(".home-version")).toBeVisible();
  await expect(news).toHaveCount(0);

  // Someone who played before versions existed: earlier visits left settings, but no version.
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("estates.settings", JSON.stringify({ visits: 3 }));
  });
  await page.reload();
  await expect(news.getByRole("listitem")).toHaveCount(5);
  await news.getByRole("button", { name: "Got it" }).click();
  await expect(news).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".home-version")).toBeVisible();
  await expect(news).toHaveCount(0);

  await page.goto(`${url}/settings`);
  await page.getByRole("button", { name: "What's new in v0.5" }).click();
  await expect(news).toBeVisible();
});
