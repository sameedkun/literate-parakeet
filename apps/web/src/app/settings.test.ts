import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, sanitize } from "./settings";

describe("settings", () => {
  it("keeps valid values and replaces unknown or broken ones with defaults", () => {
    expect(sanitize({})).toEqual(DEFAULT_SETTINGS);
    expect(sanitize({ handover: "never", botSpeed: "warp", shortcuts: false, visits: -3 })).toEqual(
      { ...DEFAULT_SETTINGS, handover: "never", shortcuts: false },
    );
  });

  it("accepts the three colour modes only", () => {
    expect(sanitize({ theme: "dark" }).theme).toBe("dark");
    expect(sanitize({ theme: "light" }).theme).toBe("light");
    expect(sanitize({ theme: "sepia" }).theme).toBe("system");
  });

  it("keeps sound settings in range and drops unknown sound categories", () => {
    expect(sanitize({ soundVolume: 0.3, soundMuted: true }).soundVolume).toBe(0.3);
    expect(sanitize({ soundVolume: 2 }).soundVolume).toBe(DEFAULT_SETTINGS.soundVolume);
    expect(sanitize({ soundOff: ["money", "ui"] }).soundOff).toEqual(["money", "ui"]);
    expect(sanitize({ soundOff: ["money", "disco"] }).soundOff).toEqual([]);
    expect(sanitize({ haptics: "yes" }).haptics).toBe(true);
  });
});
