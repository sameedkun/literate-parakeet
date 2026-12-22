import { defineConfig, devices } from "@playwright/test";

const channel = process.env.E2E_CHANNEL ?? (process.env.CI ? "chrome" : "msedge");
const GAME_SERVER_PORT = 2598;

/**
 * End-to-end tests: real games through the UI with fixed seeds (deterministic: the same seed and
 * the same clicks replay the same game). Headless: Chrome in CI, Edge locally (E2E_CHANNEL
 * overrides, e.g. "chrome").
 *
 *   pnpm --filter @game/web e2e
 */
export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:5198/",
    channel,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "desktop",
      use: { viewport: { width: 1920, height: 900 } },
      testIgnore: ["phone.e2e.ts", "offline.e2e.ts", "update.e2e.ts"],
    },
    {
      name: "phone",
      use: { ...devices["Pixel 7"], viewport: { width: 375, height: 812 }, channel },
      testMatch: "phone.e2e.ts",
    },
    {
      // The installed app with no network: needs the production build and its service worker.
      name: "offline",
      use: { viewport: { width: 1920, height: 900 }, baseURL: "http://localhost:5199/" },
      testMatch: "offline.e2e.ts",
    },
    {
      // Moving an open app to a new version: builds and serves its own two versions.
      name: "update",
      use: { viewport: { width: 1920, height: 900 } },
      testMatch: "update.e2e.ts",
    },
  ],
  webServer: [
    {
      command: "tsx e2e/serve.ts",
      url: "http://localhost:5198/",
      reuseExistingServer: false,
      timeout: 60_000,
      // The dev server's app talks to the game server below.
      env: { VITE_GAME_SERVER: `http://localhost:${GAME_SERVER_PORT}` },
    },
    {
      // The real game server for online.e2e.ts: games in memory, a short seat hold, quick bots.
      command: "tsx ../server/src/main.ts",
      url: `http://localhost:${GAME_SERVER_PORT}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        PORT: String(GAME_SERVER_PORT),
        DATA_DIR: "",
        SEAT_HOLD_SECONDS: "3",
        BOT_DELAY_MS: "100",
        // Every test browser connects from this one address: the per-address limits meant for
        // the public server would otherwise refuse the later tests in a run.
        JOINS_PER_MINUTE: "1000",
        MAX_CONNECTIONS_PER_IP: "500",
      },
    },
    {
      command: "vite build && vite preview --port 5199 --strictPort",
      url: "http://localhost:5199/",
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
