import { describe, expect, it } from "vitest";
import { ACTION_TYPES, ERROR_CODES, errorText } from "../errors";

const VAGUE = "Not possible right now.";

describe("disabled reasons", () => {
  it("every engine code has its own text, never the old vague one", () => {
    expect(ERROR_CODES.length).toBeGreaterThan(20);
    for (const code of ERROR_CODES) {
      const text = errorText(code);
      expect(text, code).not.toBe(VAGUE);
      expect(text, code).not.toBe("");
    }
  });

  it("'wrong point of the turn' is said for the action that was tried", () => {
    for (const type of ACTION_TYPES) {
      const text = errorText("WRONG_PHASE", { type });
      expect(text, type).not.toBe(VAGUE);
      expect(text, type).not.toBe(errorText("WRONG_PHASE"));
    }
    expect(errorText("WRONG_PHASE", { type: "build" })).toBe(
      "Build on your turn, before you roll or after you move.",
    );
  });

  it("a mortgaged lot elsewhere in the set is named as the reason not to build", () => {
    expect(errorText("SET_MORTGAGED")).toBe("A lot in this set is mortgaged: pay it off first.");
  });
});
