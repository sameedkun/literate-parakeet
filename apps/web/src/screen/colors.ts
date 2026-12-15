/** Player colours: distinct, AA-legible with white initials, and not the map's group colours. */
export const PLAYER_COLORS = [
  "#d6336c", // rose
  "#1c7ed6", // blue
  "#2b8a3e", // green
  "#e8590c", // orange
  "#7048e8", // violet
  "#0b7285", // teal
  "#862e9c", // plum
  "#5c3b1e", // umber
];

export function playerColor(
  players: readonly { id: string }[],
  id: string | null | undefined,
): string {
  const i = players.findIndex((p) => p.id === id);
  return i === -1 ? "transparent" : (PLAYER_COLORS[i % PLAYER_COLORS.length] as string);
}
