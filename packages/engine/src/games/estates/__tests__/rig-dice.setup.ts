/**
 * Test-only: lets a test queue exact die values with rigDice(). When the queue is empty the
 * real seeded RNG is used, so simulations and fuzz tests are unaffected.
 */
import { vi } from "vitest";
import type * as ContextModule from "../context";

const g = globalThis as { __riggedDice?: number[] };
g.__riggedDice = [];

vi.mock("../context", async (importOriginal) => {
  const mod = await importOriginal<typeof ContextModule>();
  return {
    ...mod,
    die: (ctx: Parameters<typeof mod.die>[0], sides?: number) => {
      const next = g.__riggedDice?.shift();
      return next === undefined ? mod.die(ctx, sides) : next;
    },
  };
});
