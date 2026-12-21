/**
 * Where the game server is. Production serves it from the web app's own host under /ws (the
 * deployment's reverse proxy passes /ws to the server). Development uses the server that
 * `pnpm dev` starts on port 2567 of the same machine, so phones on the LAN reach it too.
 * VITE_GAME_SERVER overrides both (the e2e tests use it).
 */
export function serverUrl(): string {
  const configured = import.meta.env.VITE_GAME_SERVER as string | undefined;
  if (configured) return configured;
  const { protocol, hostname, origin } = window.location;
  if (import.meta.env.DEV) return `${protocol}//${hostname}:2567`;
  return `${origin}/ws`;
}

/** The server's `GET /info` (whether creating a room needs the invite key), over HTTP(S). */
export function serverInfoUrl(): string {
  return `${serverUrl().replace(/^ws/, "http").replace(/\/+$/, "")}/info`;
}
