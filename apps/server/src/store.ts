import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { HostRecord } from "./host/GameHost";
import type { Connection, RoomSettings } from "./protocol";

export interface SeatRecord {
  seatId: string;
  guestId: string;
  name: string;
  isBot: boolean;
  connection: Connection;
  kicked: boolean;
  /** Piece and colour; missing in records saved before tokens could be picked. */
  token?: number;
}

/** Everything needed to bring a running game back after a restart. */
export interface RoomRecord {
  v: 1;
  code: string;
  savedAt: number;
  hostId: string;
  settings: RoomSettings;
  seats: SeatRecord[];
  game: HostRecord;
  mutes: Record<string, string[]>;
  bans: string[];
  /** The room's game number; missing in older records (counts as 1). */
  gameNo?: number;
}

export interface RoomStore {
  save(record: RoomRecord): Promise<void>;
  delete(code: string): Promise<void>;
  loadAll(): Promise<RoomRecord[]>;
}

export class MemoryStore implements RoomStore {
  readonly records = new Map<string, RoomRecord>();
  save(record: RoomRecord): Promise<void> {
    this.records.set(record.code, structuredClone(record));
    return Promise.resolve();
  }
  delete(code: string): Promise<void> {
    this.records.delete(code);
    return Promise.resolve();
  }
  loadAll(): Promise<RoomRecord[]> {
    return Promise.resolve([...this.records.values()].map((r) => structuredClone(r)));
  }
}

const CODE_FILE = /^[A-Z0-9]{4,12}\.json$/;

export interface DiskCap {
  /** The largest one saved game may be. */
  maxRecordBytes: number;
  /** All saved games together. */
  maxTotalBytes: number;
}

/**
 * One JSON file per room in `dir`. Writes go to a temporary file that is then renamed, so a crash
 * never leaves half a file. Writes for one room are serialised, and only the newest pending
 * record is written.
 *
 * Disk cap: a save that is larger than `maxRecordBytes`, or that would take all saved games past
 * `maxTotalBytes`, is skipped (logged once per room). The game keeps running; the room's previous
 * save, if any, stays on disk as an earlier, consistent restore point.
 */
export class FileStore implements RoomStore {
  private readonly queues = new Map<
    string,
    { running: Promise<void>; next: RoomRecord | null | "delete" }
  >();
  /** code → bytes of its file on disk; known once the directory has been scanned. */
  private sizes: Map<string, number> | null = null;
  private readonly warned = new Set<string>();

  constructor(
    private readonly dir: string,
    private readonly cap: DiskCap = { maxRecordBytes: Infinity, maxTotalBytes: Infinity },
  ) {}

  /** Bytes of all saved games on disk. */
  async usedBytes(): Promise<number> {
    let total = 0;
    for (const n of (await this.knownSizes()).values()) total += n;
    return total;
  }

  private async knownSizes(): Promise<Map<string, number>> {
    if (this.sizes) return this.sizes;
    const sizes = new Map<string, number>();
    let names: string[] = [];
    try {
      names = await readdir(this.dir);
    } catch {
      // No directory yet: nothing saved.
    }
    for (const name of names.filter((n) => CODE_FILE.test(n))) {
      try {
        sizes.set(name.slice(0, -".json".length), (await stat(join(this.dir, name))).size);
      } catch {
        // Removed meanwhile.
      }
    }
    this.sizes ??= sizes;
    return this.sizes;
  }

  private path(code: string): string {
    return join(this.dir, `${code}.json`);
  }

  save(record: RoomRecord): Promise<void> {
    return this.enqueue(record.code, record);
  }

  delete(code: string): Promise<void> {
    return this.enqueue(code, "delete");
  }

  private enqueue(code: string, item: RoomRecord | "delete"): Promise<void> {
    const q = this.queues.get(code);
    if (q) {
      q.next = item;
      return q.running;
    }
    const entry: { running: Promise<void>; next: RoomRecord | null | "delete" } = {
      running: Promise.resolve(),
      next: item,
    };
    this.queues.set(code, entry);
    entry.running = (async () => {
      try {
        while (entry.next !== null) {
          const job = entry.next;
          entry.next = null;
          if (job === "delete") {
            await rm(this.path(code), { force: true });
            (await this.knownSizes()).delete(code);
            this.warned.delete(code);
          } else await this.write(job);
        }
      } finally {
        this.queues.delete(code);
      }
    })();
    return entry.running;
  }

  private async write(record: RoomRecord): Promise<void> {
    const json = JSON.stringify(record);
    const bytes = Buffer.byteLength(json);
    const sizes = await this.knownSizes();
    const others = (await this.usedBytes()) - (sizes.get(record.code) ?? 0);
    if (bytes > this.cap.maxRecordBytes || others + bytes > this.cap.maxTotalBytes) {
      if (!this.warned.has(record.code)) {
        this.warned.add(record.code);
        const why =
          bytes > this.cap.maxRecordBytes
            ? "the game is over the size cap"
            : "the disk cap is full";
        console.warn(
          `Not saving room ${record.code} (${bytes} bytes): ${why}. It plays on but will not ` +
            `survive a restart past its last save.`,
        );
      }
      return;
    }
    await mkdir(this.dir, { recursive: true });
    const tmp = `${this.path(record.code)}.tmp`;
    await writeFile(tmp, json);
    await rename(tmp, this.path(record.code));
    sizes.set(record.code, bytes);
  }

  async loadAll(): Promise<RoomRecord[]> {
    let names: string[];
    try {
      names = await readdir(this.dir);
    } catch {
      return [];
    }
    const records: RoomRecord[] = [];
    for (const name of names.filter((n) => CODE_FILE.test(n))) {
      try {
        const record = JSON.parse(await readFile(join(this.dir, name), "utf8")) as RoomRecord;
        if (record.v === 1) records.push(record);
      } catch (e) {
        console.error(`Skipping unreadable saved room ${name}:`, e);
      }
    }
    return records;
  }
}
