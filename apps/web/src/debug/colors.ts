export const PLAYER_COLORS = [
  "#e6194b",
  "#3cb44b",
  "#4363d8",
  "#f58231",
  "#911eb4",
  "#008080",
  "#f032e6",
  "#9a6324",
];

export function playerColor(players: { id: string }[], id: string | null): string {
  const i = players.findIndex((p) => p.id === id);
  return i === -1 ? "transparent" : (PLAYER_COLORS[i % PLAYER_COLORS.length] ?? "#000");
}
