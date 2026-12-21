import { describe, expect, it } from "vitest";
import { nextHint } from "./hints";

const ctx = { jailed: false, shortcuts: true };

describe("hints", () => {
  it("explains rolling first, then moves on once it has been seen", () => {
    const legal = [{ type: "roll" as const }];
    expect(nextHint(legal, [], ctx)?.id).toBe("roll");
    expect(nextHint(legal, ["roll"], ctx)).toBeNull();
  });
  it("knows about jail and mentions the shortcut only when they are on", () => {
    const legal = [{ type: "roll" as const }];
    expect(nextHint(legal, [], { ...ctx, jailed: true })?.id).toBe("jail");
    expect(nextHint(legal, [], ctx)?.text).toContain("(R)");
    expect(nextHint(legal, [], { ...ctx, shortcuts: false })?.text).not.toContain("(R)");
  });
  it("shows nothing when no move applies", () => {
    expect(nextHint([], [], ctx)).toBeNull();
  });
});
