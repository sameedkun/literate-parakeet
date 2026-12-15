import type { estates } from "@game/engine";

type State = estates.EstatesState;
type Event = estates.EstatesEvent;

/** A mutable copy of the state for showing animations; the config (incl. the map) is shared. */
export function cloneForDisplay(s: State): State {
  const { config, ...rest } = s;
  return { ...structuredClone(rest), config };
}

/**
 * Applies one event to the display copy, so the board can show the game part-way through an
 * action. When an action's events are all applied the display is replaced by the engine's state,
 * so anything this skips (phase, trades, decks) is still correct afterwards.
 */
export function applyEvent(d: State, e: Event): void {
  const player = (id: string) => d.players.find((p) => p.id === id);
  switch (e.type) {
    case "turnStarted":
      d.turn = { ...d.turn, player: e.player };
      d.round = e.round;
      return;
    case "diceRolled":
      d.turn.lastRoll = e.roll;
      return;
    case "moved": {
      const p = player(e.player);
      if (p) p.position = e.to;
      return;
    }
    case "transfer":
      adjust(d, e.from, -e.amount);
      adjust(d, e.to, e.amount);
      return;
    case "propertyAcquired": {
      const ps = d.properties[e.tile];
      if (ps) ps.owner = e.player;
      return;
    }
    case "propertyReturned": {
      const ps = d.properties[e.tile];
      if (ps) {
        ps.owner = null;
        ps.mortgaged = false;
        ps.buildings = 0;
      }
      return;
    }
    case "buildingChanged": {
      const ps = d.properties[e.tile];
      if (ps) ps.buildings = e.to as estates.BuildingLevel;
      return;
    }
    case "mortgageChanged": {
      const ps = d.properties[e.tile];
      if (ps) ps.mortgaged = e.mortgaged;
      return;
    }
    case "jailed": {
      const p = player(e.player);
      if (p) p.jail = { turnsServed: 0 };
      return;
    }
    case "releasedFromJail": {
      const p = player(e.player);
      if (p) p.jail = null;
      return;
    }
    case "resigned":
    case "bankrupt": {
      const p = player(e.player);
      if (p) p.status = "bankrupt";
      return;
    }
    default:
      return;
  }
}

function adjust(d: State, party: string, delta: number): void {
  if (party === "bank") return;
  if (party === "pot") {
    d.pot += delta;
    return;
  }
  const p = d.players.find((x) => x.id === party);
  if (p) p.cash += delta;
}
