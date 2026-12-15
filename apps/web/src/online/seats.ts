/** Pure helpers about room seats, shared by the lobby and the game screen. */
import { MIN_SEATS, type RoomStateInfo, type SeatInfo } from "@game/server/protocol";
import { formatLeft } from "./clock";

/** Seat colours follow the order of the filled seats, as the game's player order will. */
export function seatColors(seats: readonly SeatInfo[]): Map<string, number> {
  const out = new Map<string, number>();
  let i = 0;
  for (const s of seats) if (s.connection !== "") out.set(s.seatId, i++);
  return out;
}

/** Whether the host can start, and if not, why (the same checks as the server's). */
export function startProblem(room: RoomStateInfo): string | null {
  const taken = room.seats.filter((s) => s.connection !== "");
  if (taken.length < MIN_SEATS) return "Add a bot or wait for a friend: a game needs two players.";
  const waiting = taken.filter((s) => !s.isBot && !s.ready && s.guestId !== room.hostId);
  if (waiting.length > 0)
    return `Waiting for ${waiting.map((s) => s.name).join(", ")} to be ready.`;
  return null;
}

/** "Reconnecting, 0:42" for a held seat; "Bot playing" once the server's bot took over. */
export function seatConnection(seat: SeatInfo | undefined, now: number): string | null {
  if (!seat || seat.isBot) return null;
  if (seat.connection === "held") {
    return `Reconnecting, ${formatLeft(Math.max(0, seat.holdEndsAt - now))}`;
  }
  if (seat.connection === "bot") return "Bot playing";
  return null;
}
