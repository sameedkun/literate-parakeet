import type { estates } from "@game/engine";

type ResultState = Pick<estates.EstatesView, "result" | "round" | "config">;

/**
 * The line under "X won" on the results screen. When the round limit ends the game, the engine
 * has already moved on to the round after the last one, so the limit is the number played.
 */
export function resultLine(s: ResultState, endedBy?: string): string {
  // Online, the host can end a game for everyone: the engine records it as an early end.
  if (endedBy === "host") return `The host ended the game in round ${s.round}. Richest wins.`;
  switch (s.result?.reason) {
    case "turnLimit": {
      const played = s.config.rules.turnLimit ?? s.round - 1;
      return `Richest at the round limit, after ${played} ${played === 1 ? "round" : "rounds"}.`;
    }
    case "timeLimit":
      return `Richest when time ran out, in round ${s.round}.`;
    default:
      return `Last player standing, in round ${s.round}.`;
  }
}

/** What resigning does, for the confirmation: resigning is bankruptcy to the bank. */
export function resignNote(name: string): string {
  return `${name} leaves the game. Their buildings go back to the bank and their properties are auctioned. This can't be undone.`;
}
