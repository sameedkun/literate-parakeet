import { describe, expect, it } from "vitest";
import { BUILD_INFO, versionIn } from "./version";
import { hasNews, minorOf, NOTES } from "./whats-new";

describe("versionIn", () => {
  it("reads a version, and ignores servers and hosts that don't give one", () => {
    expect(versionIn({ ok: true, version: "0.5.0", commit: "abc1234" })).toBe("0.5.0");
    for (const body of [{ ok: true }, { version: 5 }, { version: "" }, null, "<html>"]) {
      expect(versionIn(body)).toBeNull();
    }
  });
});

describe("What's new", () => {
  it("shows to returning players once per minor version, never to new ones", () => {
    expect(hasNews("0.5.0", null, false)).toBe(false);
    expect(hasNews("0.5.0", null, true)).toBe(true);
    expect(hasNews("0.5.0", "0.4.0", true)).toBe(true);
    expect(hasNews("0.5.3", "0.4.9", true)).toBe(true);
    expect(hasNews("0.5.1", "0.5.0", true)).toBe(false);
    // A roll back isn't news, and neither is a version without notes.
    expect(hasNews("0.5.0", "0.10.0", true)).toBe(false);
    expect(hasNews("0.4.0", null, true)).toBe(false);
  });

  it("has 3 to 5 notes per version", () => {
    for (const [minor, notes] of Object.entries(NOTES)) {
      expect(minor).toMatch(/^\d+\.\d+$/);
      expect(notes.length).toBeGreaterThanOrEqual(3);
      expect(notes.length).toBeLessThanOrEqual(5);
    }
  });

  // Fails on a release pull request until the notes for its version are on main.
  it("has notes for the version being released", () => {
    const [major = 0, minor = 0] = BUILD_INFO.version.split(".").map(Number);
    if (major === 0 && minor < 5) return; // before the first version with notes
    expect(Object.keys(NOTES), "add this version to src/app/whats-new.json").toContain(
      minorOf(BUILD_INFO.version),
    );
  });
});
