/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    // Installable offline app (proposal 0002 §6): the service worker precaches the whole app
    // (shell, JavaScript with the built-in maps, CSS, fonts, icons), so after the first visit it
    // runs with no network. A new version waits until the player restarts from Home.
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      includeAssets: ["icon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "Estates",
        short_name: "Estates",
        description: "A property-trading board game. Play on one device with friends or bots.",
        start_url: "/",
        scope: "/",
        display: "standalone",
        background_color: "#d3ecfb",
        theme_color: "#d3ecfb",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        // Screens are client-side routes: any navigation gets the app shell.
        navigateFallback: "index.html",
        // The game server lives under /ws on the same host (online play): never the app shell.
        navigateFallbackDenylist: [/^\/ws(\/|$)/],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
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
