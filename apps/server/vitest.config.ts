import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "server",
    environment: "node",
    include: ["src/**/*.test.ts", "test/**/*.test.ts"],
    // Integration tests start real servers and wait on real (shortened) timers.
    testTimeout: 30_000,
  },
});
