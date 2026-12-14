import { describe, expect, it } from "vitest";
import { ENGINE_API_VERSION } from "./index";

describe("engine scaffold", () => {
  it("exports an API version", () => {
    expect(ENGINE_API_VERSION).toBe(0);
  });
});
