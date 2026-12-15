import { describe, expect, it } from "vitest";
import { applyPatch, diff } from "./patch";

describe("JSON patch", () => {
  it("round-trips adds, removes, replaces, nested arrays and escaped keys", () => {
    const a = {
      config: { big: true },
      n: 1,
      list: [1, 2, { x: 1 }],
      gone: "x",
      "a/b~c": { deep: [1] },
      same: { k: [1, 2] },
    };
    const b = {
      config: { big: false },
      n: 2,
      list: [1, 2, { x: 2 }],
      "a/b~c": { deep: [1, 2] },
      same: { k: [1, 2] },
      added: { y: null },
    };
    const ops = diff(a, b, ["config"]);
    expect(ops.some((o) => o.path.startsWith("/config"))).toBe(false);
    expect(ops.some((o) => o.path.startsWith("/same"))).toBe(false);
    expect(ops).toContainEqual({ op: "replace", path: "/list/2/x", value: 2 });
    expect(ops).toContainEqual({ op: "replace", path: "/a~1b~0c/deep", value: [1, 2] });
    expect(applyPatch(a, ops)).toEqual({ ...b, config: a.config });
    expect(a.n).toBe(1); // input untouched
  });

  it("replaces the root when the types differ", () => {
    expect(applyPatch([1], diff([1], { a: 1 }))).toEqual({ a: 1 });
  });
});
