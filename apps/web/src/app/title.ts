/** The browser tab's title for a screen. */
export function pageTitle(path: string): string {
  const room = /^\/r\/([^/]+)$/.exec(path)?.[1];
  const screen = room
    ? `Room ${room.toUpperCase()}`
    : ({
        "/new": "New game",
        "/game": "Game",
        "/settings": "Settings",
        "/how-to-play": "How to play",
        "/online": "Play online",
      }[path] ?? null);
  return screen ? `${screen} · WayPlay` : "WayPlay";
}
