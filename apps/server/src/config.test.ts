import { describe, expect, it } from "vitest";
import { configFromEnv, createKeyWarning } from "./config";

describe("CREATE_KEY", () => {
  it("empty means anyone may create a room", () => {
    expect(configFromEnv({ CREATE_KEY: "" }).createKey).toBeNull();
    expect(configFromEnv({}).createKey).toBeNull();
    expect(configFromEnv({ CREATE_KEY: "k3y9" }).createKey).toBe("k3y9");
  });

  it("warns about characters that .env and compose files mangle", () => {
    expect(createKeyWarning(null)).toBeNull();
    expect(createKeyWarning("4f9a1c0b7e2d")).toBeNull();
    expect(createKeyWarning("abc-_DEF")).toBeNull();
    for (const key of ["ab#cd", "ab cd", 'ab"cd', "ab'cd", "ab$cd", "ab`cd", "ab\\cd", " abcd"]) {
      expect(createKeyWarning(key), key).toMatch(/letters and numbers only/);
    }
    expect(createKeyWarning("a#b c$")).toMatch(/contains # spaces \$,/);
  });
});
