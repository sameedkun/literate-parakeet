import { estates, type BotLevel } from "@game/engine";
import { setCurrentGame } from "./session";

/** One seat of the setup form. */
export interface PlayerForm {
  name: string;
  human: boolean;
  /** Token index: piece and colour. */
  token: number;
  level: BotLevel;
}

/** The setup screen's choices, kept on this device so the next game starts from them. */
export interface LastGame {
  mapId: string;
  presetId: string;
  tweaks: Partial<estates.RuleConfig>;
  players: PlayerForm[];
}

const KEY = "estates.lastGame";

export function loadLastGame(): LastGame | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const v: unknown = JSON.parse(raw);
    return isLastGame(v) ? v : null;
  } catch {
    return null;
  }
}

export function saveLastGame(game: LastGame): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(game));
  } catch {
    // Storage blocked: the next game just starts from the defaults.
  }
}

function isLastGame(v: unknown): v is LastGame {
  if (typeof v !== "object" || !v) return false;
  const g = v as Record<string, unknown>;
  const known = typeof g.mapId === "string" && g.mapId in estates.BUILT_IN_MAPS;
  return (
    known &&
    typeof g.presetId === "string" &&
    typeof g.tweaks === "object" &&
    g.tweaks !== null &&
    Array.isArray(g.players) &&
    g.players.length >= 2 &&
    g.players.every((p) => {
      const q = p as Record<string, unknown> | null;
      return (
        !!q &&
        typeof q.name === "string" &&
        typeof q.human === "boolean" &&
        typeof q.token === "number" &&
        ["easy", "normal", "hard"].includes(q.level as string)
      );
    })
  );
}

/** The one-line summary for "Play again": board, preset and who is at the table. */
export function describeLastGame(g: LastGame): string {
  const map = estates.BUILT_IN_MAPS[g.mapId]?.name ?? g.mapId;
  const humans = g.players.filter((p) => p.human).length;
  const bots = g.players.length - humans;
  const who = [
    humans > 0 ? `${humans} ${humans === 1 ? "person" : "people"}` : "",
    bots > 0 ? `${bots} ${bots === 1 ? "bot" : "bots"}` : "",
  ]
    .filter(Boolean)
    .join(" and ");
  const preset = estates.PRESETS.find((p) => p.id === g.presetId)?.name ?? g.presetId;
  const rules = Object.keys(g.tweaks).length > 0 ? "custom rules" : `${preset} rules`;
  return `${map} board, ${rules}, ${who}`;
}

/** Turns the form into the game to open on /game. */
export function startGame(form: LastGame, seed?: string): void {
  const config = estates.configFromPreset(form.presetId, {
    mapId: form.mapId,
    tweaks: form.tweaks,
  });
  const custom = Object.keys(form.tweaks).length > 0;
  const seats = form.players.map((p, i) => ({
    id: `p${i + 1}`,
    name: p.name.trim(),
    isBot: !p.human,
    ...(p.human ? {} : { botLevel: p.level }),
  }));
  const tokens = Object.fromEntries(form.players.map((p, i) => [`p${i + 1}`, p.token]));
  setCurrentGame({
    setup: {
      config: custom ? { ...config, presetId: null } : config,
      seed: seed?.trim() || Math.random().toString(36).slice(2, 10),
      seats,
    },
    tokens,
  });
}
