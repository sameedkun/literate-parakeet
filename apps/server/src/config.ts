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
  /** Colyseus closes a client that sends more messages per second than this. */
  maxMessagesPerSecond: number;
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
  maxMessagesPerSecond: 20,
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
    maxMessagesPerSecond: d.maxMessagesPerSecond,
  };
}
