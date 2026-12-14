import { defineConfig } from "vitest/config";

// One Vitest run covers every workspace package.
export default defineConfig({
  test: {
    projects: ["packages/*", "apps/*"],
  },
});
