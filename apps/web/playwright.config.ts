import { defineConfig, devices } from "@playwright/test";

const channel = process.env.E2E_CHANNEL ?? (process.env.CI ? "chrome" : "msedge");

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
      testIgnore: "phone.e2e.ts",
    },
    {
      name: "phone",
      use: { ...devices["Pixel 7"], viewport: { width: 375, height: 812 }, channel },
      testMatch: "phone.e2e.ts",
    },
  ],
  webServer: {
    command: "tsx e2e/serve.ts",
    url: "http://localhost:5198/",
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
