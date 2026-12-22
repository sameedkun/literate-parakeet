/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { readBuildInfo } from "../../scripts/build-info.ts";

/**
 * Where the app is served, for absolute URLs in link previews (og:image must be absolute).
 * Production default; builds for another host set PUBLIC_ORIGIN (e.g. https://wayplay.example).
 */
const PUBLIC_ORIGIN = (process.env.PUBLIC_ORIGIN || "https://wayplay.party").replace(/\/+$/, "");

function publicOrigin(): Plugin {
  return {
    name: "public-origin",
    transformIndexHtml: (html) => html.replaceAll("__PUBLIC_ORIGIN__", PUBLIC_ORIGIN),
  };
}

const BUILD_INFO = readBuildInfo();

/**
 * /version.json: which version this host serves right now. It is never precached, so an open app
 * can ask whether a reload would bring in a newer one (src/app/version.ts).
 */
function versionFile(): Plugin {
  return {
    name: "version-file",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "version.json",
        source: JSON.stringify(BUILD_INFO),
      });
    },
  };
}

const DESCRIPTION =
  "Board games with friends. Send a link and play online, or pass one phone around. Works offline against bots.";

export default defineConfig({
  define: { __BUILD_INFO__: JSON.stringify(BUILD_INFO) },
  plugins: [
    react(),
    publicOrigin(),
    versionFile(),
    // Installable offline app (proposal 0002 §6): the service worker precaches the whole app
    // (shell, JavaScript with the built-in maps, CSS, fonts, icons), so after the first visit it
    // runs with no network. A new version waits until the player restarts from Home.
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      includeAssets: ["icon.svg", "favicon.svg", "favicon-32.png", "apple-touch-icon.png"],
      manifest: {
        id: "/",
        name: "WayPlay",
        short_name: "WayPlay",
        description: DESCRIPTION,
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
        // The link-preview image is for crawlers, not the app: don't download it for offline use.
        globIgnores: ["og-image.png"],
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
