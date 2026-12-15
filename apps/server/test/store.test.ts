import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FileStore, type RoomRecord } from "../src/store";

/** A record whose file size is roughly `bytes`; only `code` and `v` matter to the store. */
const record = (code: string, bytes: number, mark = "x") =>
  ({ v: 1, code, pad: mark.repeat(bytes) }) as unknown as RoomRecord;

describe("FileStore disk cap", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "estates-store-"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(dir, { recursive: true, force: true });
  });

  it("skips a save over the per-game cap and keeps the previous save", async () => {
    const store = new FileStore(dir, { maxRecordBytes: 500, maxTotalBytes: Infinity });
    await store.save(record("AAAA", 100, "a"));
    await store.save(record("AAAA", 1000, "b"));
    await store.save(record("AAAA", 2000, "c"));
    const saved = JSON.parse(await readFile(join(dir, "AAAA.json"), "utf8")) as { pad: string };
    expect(saved.pad).toBe("a".repeat(100));
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it("caps all saved games together, counting files from before a restart", async () => {
    await writeFile(join(dir, "OLD1.json"), JSON.stringify(record("OLD1", 600)));
    const store = new FileStore(dir, { maxRecordBytes: Infinity, maxTotalBytes: 1000 });
    await store.save(record("NEW1", 300));
    await store.save(record("NEW2", 300)); // 600 + 300 + 300 > 1000: skipped
    expect((await readdir(dir)).sort()).toEqual(["NEW1.json", "OLD1.json"]);
    // Rewriting a room replaces its own bytes rather than adding to them.
    await store.save(record("NEW1", 350));
    expect(await readdir(dir)).toContain("NEW1.json");
    // Deleting a room frees its space.
    await store.delete("OLD1");
    await store.save(record("NEW2", 300));
    expect((await readdir(dir)).sort()).toEqual(["NEW1.json", "NEW2.json"]);
    expect(await store.usedBytes()).toBeLessThanOrEqual(1000);
  });
});
