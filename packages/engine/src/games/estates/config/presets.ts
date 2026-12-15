import { BUILT_IN_MAPS } from "../maps";
import type { GameConfig } from "../types/state";
import { resolveRules, type RuleOverrides } from "./rules";

/** A named variant: map + rule overrides. */
export interface Preset {
  id: string;
  name: string;
  description: string;
  mapId: string;
  rules: RuleOverrides;
}

export const PRESETS: readonly Preset[] = [
  {
    id: "classic",
    name: "Classic",
    description: "Standard rules on the Classic board.",
    mapId: "classic",
    rules: { randomizeTurnOrder: true },
  },
  {
    id: "quick",
    name: "Quick",
    description: "More starting cash, two dealt properties, speed die, and a 30-round limit.",
    mapId: "classic",
    rules: {
      randomizeTurnOrder: true,
      startingCash: 2500,
      dealStartingProperties: 2,
      turnLimit: 30,
      speedDie: true,
    },
  },
];

export function getPreset(id: string): Preset | undefined {
  return PRESETS.find((p) => p.id === id);
}

/**
 * Resolves a preset (optionally on another built-in map) plus room tweaks into a full config.
 */
export function configFromPreset(
  presetId: string,
  options: { mapId?: string; tweaks?: RuleOverrides } = {},
): GameConfig {
  const preset = getPreset(presetId);
  if (!preset) throw new Error(`Unknown preset "${presetId}"`);
  const mapId = options.mapId ?? preset.mapId;
  const map = BUILT_IN_MAPS[mapId];
  if (!map) throw new Error(`Unknown map "${mapId}"`);
  return {
    presetId,
    map: structuredClone(map),
    rules: resolveRules(preset.rules, options.tweaks ?? {}),
  };
}
