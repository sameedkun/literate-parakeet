/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // host: true listens on the LAN too, so the app opens on a phone over WiFi.
  // Vite prints both the Local and Network URLs on startup.
  server: { host: true, port: 5173 },
  preview: { host: true, port: 4173 },
  test: {
    name: "web",
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
    passWithNoTests: true,
  },
});
