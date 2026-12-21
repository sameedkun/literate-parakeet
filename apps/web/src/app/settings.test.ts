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
});
