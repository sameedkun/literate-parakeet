/** Server settings from the environment. Durations are configurable so tests can shorten them. */
export interface ServerConfig {
  port: number;
  /** Where running games are saved; null keeps them in memory only. */
  dataDir: string | null;
  /** How long a dropped player's seat is held before a bot plays it (or, in the lobby, it's freed). */
  seatHoldMs: number;
  /** Pause before a bot acts. */
  botDelayMs: number;
  /** A game nobody is connected to is closed after this long. */
  pausedCloseMs: number;
  /** A finished game stays open this long for the results. */
  finishedCloseMs: number;
  /** Chat: messages allowed per window, per guest. */
  chatBurst: number;
  chatWindowMs: number;
  /** Quick reactions: allowed per window, per guest (more are dropped). */
  reactionBurst: number;
  reactionWindowMs: number;
  /** Colyseus closes a client that sends more messages per second than this. */
  maxMessagesPerSecond: number;
  /** Creating a room needs this key (joining does not). null = anyone may create. */
  createKey: string | null;
  /** Rooms open at once, and rooms one guest may have open. */
  maxRooms: number;
  maxRoomsPerGuest: number;
  /** Live connections per client address, and matchmaking requests per address per minute. */
  maxConnectionsPerIp: number;
  joinsPerMinute: number;
  /** Proxies in front of the server that append to X-Forwarded-For (0 = use the socket address). */
  trustedProxyHops: number;
  /** false: rooms are never listed publicly, whatever the host chooses. */
  publicRooms: boolean;
  /** Disk cap: the largest one saved game may be, and all saved games together. */
  maxSavedGameBytes: number;
  maxDataBytes: number;
}

export const DEFAULT_CONFIG: ServerConfig = {
  port: 2567,
  dataDir: "./data",
  seatHoldMs: 60_000,
  botDelayMs: 800,
  pausedCloseMs: 30 * 60_000,
  finishedCloseMs: 10 * 60_000,
  chatBurst: 5,
  chatWindowMs: 10_000,
  reactionBurst: 4,
  reactionWindowMs: 8_000,
  maxMessagesPerSecond: 20,
  createKey: null,
  maxRooms: 200,
  maxRoomsPerGuest: 2,
  maxConnectionsPerIp: 20,
  joinsPerMinute: 30,
  trustedProxyHops: 0,
  publicRooms: true,
  maxSavedGameBytes: 1024 * 1024,
  maxDataBytes: 200 * 1024 * 1024,
};

function num(env: NodeJS.ProcessEnv, key: string, fallback: number): number {
  const raw = env[key];
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${key} must be a non-negative number`);
  return n;
}

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const d = DEFAULT_CONFIG;
  return {
    port: num(env, "PORT", d.port),
    dataDir: env.DATA_DIR === "" ? null : (env.DATA_DIR ?? d.dataDir),
    seatHoldMs: num(env, "SEAT_HOLD_SECONDS", d.seatHoldMs / 1000) * 1000,
    botDelayMs: num(env, "BOT_DELAY_MS", d.botDelayMs),
    pausedCloseMs: num(env, "PAUSED_CLOSE_MINUTES", d.pausedCloseMs / 60_000) * 60_000,
    finishedCloseMs: num(env, "FINISHED_CLOSE_MINUTES", d.finishedCloseMs / 60_000) * 60_000,
    chatBurst: d.chatBurst,
    chatWindowMs: d.chatWindowMs,
    reactionBurst: d.reactionBurst,
    reactionWindowMs: d.reactionWindowMs,
    maxMessagesPerSecond: d.maxMessagesPerSecond,
    createKey: env.CREATE_KEY ? env.CREATE_KEY : d.createKey,
    maxRooms: num(env, "MAX_ROOMS", d.maxRooms),
    maxRoomsPerGuest: num(env, "MAX_ROOMS_PER_GUEST", d.maxRoomsPerGuest),
    maxConnectionsPerIp: num(env, "MAX_CONNECTIONS_PER_IP", d.maxConnectionsPerIp),
    joinsPerMinute: num(env, "JOINS_PER_MINUTE", d.joinsPerMinute),
    trustedProxyHops: num(env, "TRUSTED_PROXY_HOPS", d.trustedProxyHops),
    publicRooms: env.PUBLIC_ROOMS !== "false",
    maxSavedGameBytes: num(env, "MAX_SAVED_GAME_KB", d.maxSavedGameBytes / 1024) * 1024,
    maxDataBytes: num(env, "MAX_DATA_MB", d.maxDataBytes / (1024 * 1024)) * 1024 * 1024,
  };
}

/**
 * A warning for an invite key that `.env` files and compose files tend to mangle: `#` starts a
 * comment, spaces and quotes get trimmed or kept depending on the tool, and `$` is expanded as a
 * variable. Such a key may not be what players type. Letters and numbers are always safe
 * (`openssl rand -hex 16`). Returns null for a safe key or no key.
 */
export function createKeyWarning(key: string | null): string | null {
  if (key === null) return null;
  const found = (key.match(/[#\s"'$`\\]/g) ?? []).map((c) => (/\s/.test(c) ? "spaces" : c));
  if (found.length === 0) return null;
  return (
    `CREATE_KEY contains ${[...new Set(found)].join(" ")}, which .env and compose files can change ` +
    `(comments, quotes, $variables). Players may not be able to type the key the server ` +
    `ends up with. Use letters and numbers only, e.g. the output of "openssl rand -hex 16".`
  );
}
