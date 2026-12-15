import { LobbyRoom, matchMaker, Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import type { ServerConfig } from "./config";
import { Limits } from "./limits";
import { ESTATES_ROOM, LOBBY_ROOM } from "./protocol";
import { createEstatesRoom } from "./room/EstatesRoom";
import { FileStore, MemoryStore, type RoomRecord, type RoomStore } from "./store";

export interface RunningServer {
  server: Server;
  port: number;
  store: RoomStore;
  /** Restored room codes. */
  restored: string[];
  /** Saves running games and stops (as on a deploy). */
  shutdown(): Promise<void>;
}

/** Starts the game server: rooms, the public room list, /health, and saved games restored. */
export async function startServer(
  config: ServerConfig,
  opts: { store?: RoomStore; exitOnShutdown?: boolean } = {},
): Promise<RunningServer> {
  const store = opts.store ?? (config.dataDir ? new FileStore(config.dataDir) : new MemoryStore());
  const restores = new Map<string, RoomRecord>();
  const transport = new WebSocketTransport({ pingInterval: 5000, pingMaxRetries: 3 });
  const server = new Server({
    transport,
    gracefullyShutdown: opts.exitOnShutdown ?? true,
    express: (app) => {
      app.get("/health", (_req: unknown, res: { json(body: unknown): void }) => {
        res.json({ ok: true });
      });
    },
  });
  server.define(LOBBY_ROOM, LobbyRoom);
  server
    .define(
      ESTATES_ROOM,
      createEstatesRoom({ config, store, restores, limits: new Limits(config) }),
    )
    .enableRealtimeListing();
  await server.listen(config.port);
  const address = transport.server?.address();
  const port = typeof address === "object" && address ? address.port : config.port;

  const restored: string[] = [];
  for (const record of await store.loadAll()) {
    restores.set(record.code, record);
    try {
      await matchMaker.createRoom(ESTATES_ROOM, { restoreCode: record.code });
      restored.push(record.code);
    } catch (e) {
      console.error(`Could not restore room ${record.code}:`, e);
    } finally {
      restores.delete(record.code);
    }
  }

  return {
    server,
    port,
    store,
    restored,
    shutdown: () => server.gracefullyShutdown(false),
  };
}
