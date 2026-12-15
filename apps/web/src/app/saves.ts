import { estates, type ActionEnvelope, type GameSetup } from "@game/engine";

/**
 * Saved games (proposal 0002 §6): one autosave slot in IndexedDB holding `{ engineVersion, setup,
 * log }` plus the players' tokens. A game is restored by replaying its log; nothing else about it
 * is stored (bot memory is rebuilt from the log too, I-014).
 */
export interface SaveRecord extends estates.SavedGame {
  /** Token (piece and colour) per player id. */
  tokens: Record<string, number>;
  /** When it was written (ms since 1970). */
  savedAt: number;
}

export interface SaveStorage {
  load(): Promise<SaveRecord | null>;
  save(record: SaveRecord): Promise<void>;
  remove(): Promise<void>;
}

const DB_NAME = "estates";
const STORE = "saves";
const SLOT = "current";

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error("IndexedDB request failed"));
  });
}

/** The browser's IndexedDB. Every call rejects when storage is blocked (e.g. private browsing). */
export function indexedDbStorage(): SaveStorage {
  let db: Promise<IDBDatabase> | null = null;
  const open = () => {
    db ??= new Promise<IDBDatabase>((resolve, reject) => {
      if (typeof indexedDB === "undefined") throw new Error("IndexedDB is not available");
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error ?? new Error("IndexedDB is blocked"));
      r.onblocked = () => reject(new Error("IndexedDB is blocked"));
    }).catch((e: unknown) => {
      db = null; // try again next time
      throw e;
    });
    return db;
  };
  const tx = async (mode: IDBTransactionMode) =>
    (await open()).transaction(STORE, mode).objectStore(STORE);
  return {
    async load() {
      const value = await request((await tx("readonly")).get(SLOT));
      return (value as SaveRecord | undefined) ?? null;
    },
    async save(record) {
      await request((await tx("readwrite")).put(record, SLOT));
    },
    async remove() {
      await request((await tx("readwrite")).delete(SLOT));
    },
  };
}

/** For tests: keeps the save in memory. */
export function memoryStorage(): SaveStorage & { record: SaveRecord | null } {
  return {
    record: null,
    async load() {
      return this.record && structuredClone(this.record);
    },
    async save(record) {
      this.record = structuredClone(record);
    },
    async remove() {
      this.record = null;
    },
  };
}

let shared: SaveStorage | null = null;
/** The app's save storage (IndexedDB). */
export function saves(): SaveStorage {
  shared ??= indexedDbStorage();
  return shared;
}

/** Whether saving works here: false when the browser blocks storage. */
export async function storageWorks(storage: SaveStorage = saves()): Promise<boolean> {
  try {
    await storage.load();
    return true;
  } catch {
    return false;
  }
}

export function saveRecord(
  setup: GameSetup<estates.GameConfig>,
  log: readonly ActionEnvelope<estates.EstatesAction>[],
  tokens: Record<string, number>,
  savedAt: number,
): SaveRecord {
  return { engineVersion: estates.ENGINE_VERSION, setup, log: [...log], tokens, savedAt };
}

/**
 * Writes the latest game after every action without ever overlapping writes: a request while a
 * write is in flight is coalesced into one more write of whatever is newest when it finishes.
 */
export class Autosaver {
  private dirty = false;
  private writing: Promise<void> | null = null;
  /** Bumped by clear(): writes started before it must not bring the save back. */
  private generation = 0;

  constructor(
    private readonly storage: SaveStorage,
    private readonly latest: () => SaveRecord,
    private readonly onError: (e: unknown) => void = () => {},
  ) {}

  /** The game changed: save it (now, or as soon as the current write finishes). */
  request(): void {
    this.dirty = true;
    this.writing ??= this.drain();
  }

  /** Resolves once everything requested so far is written. */
  async flush(): Promise<void> {
    while (this.writing) await this.writing;
  }

  /** The game is over (or abandoned): delete the save, and drop any pending write. */
  async clear(): Promise<void> {
    this.generation += 1;
    this.dirty = false;
    await this.flush();
    try {
      await this.storage.remove();
    } catch (e) {
      this.onError(e);
    }
  }

  private async drain(): Promise<void> {
    try {
      while (this.dirty) {
        this.dirty = false;
        const gen = this.generation;
        const record = this.latest();
        try {
          await this.storage.save(record);
          if (gen !== this.generation) await this.storage.remove();
        } catch (e) {
          this.onError(e);
          return;
        }
      }
    } finally {
      this.writing = null;
    }
  }
}

/** What Home shows about the saved game. */
export type SavedGameInfo =
  | {
      ok: true;
      record: SaveRecord;
      mapName: string;
      round: number;
      players: string;
    }
  | { ok: false; record: SaveRecord; reason: string };

/** Checks a save can be continued (same engine version, the log replays) and describes it. */
export function describeSave(record: SaveRecord): SavedGameInfo {
  const r = estates.restoreSavedGame(record);
  if (!r.ok) return { ok: false, record, reason: r.message };
  const humans = record.setup.seats.filter((s) => !s.isBot).map((s) => s.name);
  const bots = record.setup.seats.length - humans.length;
  const parts = [...humans];
  if (bots > 0) parts.push(`${bots} ${bots === 1 ? "bot" : "bots"}`);
  const players =
    parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : (parts[0] ?? "");
  return { ok: true, record, mapName: r.state.config.map.name, round: r.state.round, players };
}

/** "Download game file": the setup and log, which the debug viewer can replay. */
export function downloadSave(record: SaveRecord): void {
  const { engineVersion, setup, log } = record;
  const blob = new Blob([JSON.stringify({ engineVersion, setup, log })], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `estates-game-${new Date(record.savedAt).toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
