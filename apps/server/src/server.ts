import { type AuthContext, type Client, LobbyRoom, matchMaker, Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { BUILD_INFO } from "./build-info";
import type { ServerConfig } from "./config";
import { guardHttp } from "./http-guard";
import { Limits } from "./limits";
import { ESTATES_ROOM, LOBBY_ROOM, type ServerInfo } from "./protocol";
import { createEstatesRoom } from "./room/EstatesRoom";
import { FileStore, MemoryStore, type RoomRecord, type RoomStore } from "./store";

interface JsonResponse {
  json(body: unknown): void;
  setHeader(name: string, value: string): void;
}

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
  // Refused matchmaking (wrong invite key, full room, removed player) answers with a standard
  // HTTP status (404/500) and the Colyseus code in the body. Colyseus 0.18 otherwise uses the code
  // itself (520–526) as the status, which Cloudflare treats as its own origin errors and replaces
  // with an error page, so players would never see why. The web client reads the body (SDK 0.18.10+).
  matchMaker.controller.standardHttpStatus = true;
  const store =
    opts.store ??
    (config.dataDir
      ? new FileStore(config.dataDir, {
          maxRecordBytes: config.maxSavedGameBytes,
          maxTotalBytes: config.maxDataBytes,
        })
      : new MemoryStore());
  const restores = new Map<string, RoomRecord>();
  const transport = new WebSocketTransport({ pingInterval: 5000, pingMaxRetries: 3 });
  const server = new Server({
    transport,
    gracefullyShutdown: opts.exitOnShutdown ?? true,
    express: (app) => {
      app.get("/health", (_req: unknown, res: JsonResponse) => {
        // The web app compares this version with its own (any origin: the dev client's port differs).
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Cache-Control", "no-store");
        res.json({ ok: true, ...BUILD_INFO });
      });
      // What the client needs before joining: whether "Create a room" asks for the invite key.
      // Public information, so any origin may read it (the dev client runs on another port).
      app.get("/info", (_req: unknown, res: JsonResponse) => {
        const info: ServerInfo = { createKeyRequired: config.createKey !== null };
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Cache-Control", "no-store");
        res.json(info);
      });
    },
  });
  const limits = new Limits(config);
  server.define(LOBBY_ROOM, countedLobby(limits));
  server
    .define(ESTATES_ROOM, createEstatesRoom({ config, store, restores, limits }))
    .enableRealtimeListing();
  await server.listen(config.port);
  if (transport.server) guardHttp(transport.server, limits);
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

/** The public room list, with its connections counted against the per-address limit. */
function countedLobby(limits: Limits) {
  return class CountedLobbyRoom extends LobbyRoom {
    override onAuth(client: Client, _options: unknown, context: AuthContext): boolean {
      limits.connect(client.sessionId, limits.clientIp(context));
      return true;
    }
    override onLeave(client: Parameters<LobbyRoom["onLeave"]>[0]): void {
      limits.disconnect(client.sessionId);
      super.onLeave(client);
    }
  };
}
