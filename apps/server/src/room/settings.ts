import { estates } from "@game/engine";
import { z } from "zod";
import { MAX_SEATS, MIN_SEATS, type RoomSettings } from "../protocol";

const { ruleConfigSchema } = estates;

const tweaksSchema = ruleConfigSchema
  .omit({ timers: true })
  .partial()
  .extend({ timers: ruleConfigSchema.shape.timers.partial().optional() });

export const settingsPatchSchema = z.strictObject({
  presetId: z.string().max(40).optional(),
  mapId: z.string().max(40).optional(),
  tweaks: tweaksSchema.optional(),
  seatCount: z.number().int().min(MIN_SEATS).max(MAX_SEATS).optional(),
  visibility: z.enum(["public", "private"]).optional(),
});

export const DEFAULT_SETTINGS: RoomSettings = {
  presetId: "classic",
  mapId: "classic",
  tweaks: {},
  seatCount: 4,
  visibility: "private",
};

/** The full game config for these settings: the preset, the map, online timers, then the tweaks. */
export function configFor(settings: RoomSettings): estates.GameConfig {
  const { timers, ...rest } = settings.tweaks;
  return estates.configFromPreset(settings.presetId, {
    mapId: settings.mapId,
    tweaks: { ...rest, timers: { ...estates.ONLINE_TIMERS, ...timers } },
  });
}

/** Merges a settings change; returns an error message if the result isn't a valid game. */
export function mergeSettings(
  current: RoomSettings,
  patch: unknown,
): { ok: true; settings: RoomSettings } | { ok: false; message: string } {
  const parsed = settingsPatchSchema.safeParse(patch);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid" };
  const p = parsed.data;
  const next: RoomSettings = {
    presetId: p.presetId ?? current.presetId,
    mapId:
      p.mapId ??
      (p.presetId ? (estates.getPreset(p.presetId)?.mapId ?? current.mapId) : current.mapId),
    tweaks: (p.tweaks as estates.RuleOverrides | undefined) ?? current.tweaks,
    seatCount: p.seatCount ?? current.seatCount,
    visibility: p.visibility ?? current.visibility,
  };
  if (!estates.getPreset(next.presetId)) return { ok: false, message: "Unknown preset" };
  if (!estates.getBuiltInMap(next.mapId)) return { ok: false, message: "Unknown map" };
  const rules = ruleConfigSchema.safeParse(configFor(next).rules);
  if (!rules.success)
    return { ok: false, message: rules.error.issues[0]?.message ?? "Invalid rules" };
  return { ok: true, settings: next };
}
