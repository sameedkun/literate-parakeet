import { describe, expect, it } from "vitest";
import { pageTitle } from "./title";

describe("page titles", () => {
  it("names the screen, then the product", () => {
    expect(pageTitle("/")).toBe("WayPlay");
    expect(pageTitle("/online")).toBe("Play online · WayPlay");
    expect(pageTitle("/r/k7qm2d")).toBe("Room K7QM2D · WayPlay");
    expect(pageTitle("/nowhere")).toBe("WayPlay");
  });
});
