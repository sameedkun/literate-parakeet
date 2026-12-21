import { estates } from "@game/engine";
import { GameStore, type GameParams } from "../src/game/store";

export type PositionKind = "turnStart" | "buyDecision" | "crowded" | "late";

/**
 * Finds `?at=N` positions in seeded six-bot games: the start of a turn, a buy decision, a
 * crowded tile (four or more pieces), and a late game (buildings on four or more lots and two or
 * more mortgages). Deterministic for a given engine and bot.
 */
export function findPosition(
  params: GameParams,
  kind: PositionKind,
  minRound: number,
): number | null {
  const store = new GameStore(params, { speed: "instant" });
  for (let at = 1; at < 4000; at++) {
    store.runSync(1);
    const s = store.getSnapshot().committed;
    if (s.result) return null;
    if (s.round < minRound) continue;
    const counts = new Map<number, number>();
    for (const p of s.players)
      if (p.status === "active" && !p.jail)
        counts.set(p.position, (counts.get(p.position) ?? 0) + 1);
    const ok =
      kind === "turnStart"
        ? s.turn.phase.kind === "preRoll" &&
          !s.turn.lastRoll &&
          estates.pending(s)?.actors.length === 1
        : kind === "buyDecision"
          ? s.turn.phase.kind === "buyDecision"
          : kind === "late"
            ? Object.values(s.properties).filter((p) => p.buildings > 0).length >= 4 &&
              Object.values(s.properties).filter((p) => p.mortgaged).length >= 2
            : Math.max(...counts.values()) >= 4;
    if (ok) return at;
  }
  return null;
}

export interface Position {
  map: string;
  kind: PositionKind;
  seed: string;
  at: number;
}

export function findPositions(maps: string[]): Position[] {
  const out: Position[] = [];
  for (const map of maps) {
    for (const kind of ["turnStart", "buyDecision", "crowded", "late"] as PositionKind[]) {
      for (let k = 0; k < 60; k++) {
        const seed = `look-${map}-${k}`;
        const at = findPosition(
          { seed, players: 6, mapId: map, presetId: "classic" },
          kind,
          kind === "crowded" ? 3 : kind === "late" ? 20 : 10,
        );
        if (at !== null) {
          out.push({ map, kind, seed, at });
          break;
        }
      }
    }
  }
  return out;
}
