import { timingSafeEqual } from "node:crypto";
import type { ServerConfig } from "./config";

/**
 * Abuse limits for a public server (docs/proposals/0005-server-protection.md): an invite key for
 * creating rooms, caps on rooms, and per-IP connection and matchmaking-request limits. Shared by all rooms.
 */
export class Limits {
  /** guestId → number of live rooms they created. */
  private readonly created = new Map<string, number>();
  private rooms = 0;
  /** ip → live connections; sessionId → ip, so a connection is released once. */
  private readonly perIp = new Map<string, number>();
  private readonly sessionIp = new Map<string, string>();
  /** ip → recent join/create attempt times. */
  private readonly attempts = new Map<string, number[]>();

  constructor(
    private readonly config: ServerConfig,
    private readonly now: () => number = Date.now,
  ) {}

  /**
   * The real client address of an incoming HTTP request or WebSocket upgrade. Behind
   * `trustedProxyHops` proxies that each append the address they saw to X-Forwarded-For, the
   * client is that many entries from the end: anything the client put in front of it is ignored.
   * With no proxy configured (or a request that skipped the proxies), the socket address is used
   * and address headers are never trusted.
   */
  resolveIp(remoteAddress: string | undefined, forwardedFor: string | undefined): string {
    const hops = this.config.trustedProxyHops;
    if (hops > 0 && forwardedFor) {
      const chain = forwardedFor
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const ip = chain.length >= hops ? chain[chain.length - hops] : undefined;
      if (ip) return ip;
    }
    return remoteAddress ?? "unknown";
  }

  /**
   * The client address in a room's onAuth. `guardHttp` has already replaced the request's address
   * headers with the trusted address, which Colyseus reports as `context.ip`.
   */
  clientIp(context: { ip: string | undefined }): string {
    return context.ip ?? "unknown";
  }

  /** Throws if this guest may not create a room. */
  checkCreate(guestId: string, key: unknown): void {
    const required = this.config.createKey;
    if (required !== null && !(typeof key === "string" && sameKey(key, required)))
      throw new Error("An invite key is needed to create a room");
    if (this.rooms >= this.config.maxRooms) throw new Error("The server is full, try again later");
    if ((this.created.get(guestId) ?? 0) >= this.config.maxRoomsPerGuest)
      throw new Error("You have too many open rooms");
  }

  roomCreated(guestId: string): void {
    this.rooms++;
    this.created.set(guestId, (this.created.get(guestId) ?? 0) + 1);
  }

  /** Call when a created room closes. `guestId` is "" for restored rooms. */
  roomClosed(guestId: string): void {
    this.rooms = Math.max(0, this.rooms - 1);
    if (!guestId) return;
    const n = (this.created.get(guestId) ?? 0) - 1;
    if (n > 0) this.created.set(guestId, n);
    else this.created.delete(guestId);
  }

  /**
   * Throws if this address sends too many matchmaking requests (create, join, list rooms), whether
   * they succeed or not: this also slows down guessing the invite key or room codes. Counts it.
   */
  checkAttempt(ip: string): void {
    const t = this.now();
    const recent = (this.attempts.get(ip) ?? []).filter((x) => t - x < 60_000);
    if (recent.length >= this.config.joinsPerMinute) {
      this.attempts.set(ip, recent);
      throw new Error("Too many attempts, wait a minute");
    }
    recent.push(t);
    this.attempts.set(ip, recent);
    if (this.attempts.size > 10_000) this.prune(t);
  }

  /** Throws if this address already has too many connections; otherwise counts this one. */
  connect(sessionId: string, ip: string): void {
    const n = this.perIp.get(ip) ?? 0;
    if (n >= this.config.maxConnectionsPerIp) throw new Error("Too many connections");
    this.perIp.set(ip, n + 1);
    this.sessionIp.set(sessionId, ip);
  }

  disconnect(sessionId: string): void {
    const ip = this.sessionIp.get(sessionId);
    if (ip === undefined) return;
    this.sessionIp.delete(sessionId);
    const n = (this.perIp.get(ip) ?? 0) - 1;
    if (n > 0) this.perIp.set(ip, n);
    else this.perIp.delete(ip);
  }

  private prune(t: number): void {
    for (const [ip, times] of this.attempts)
      if (times.every((x) => t - x >= 60_000)) this.attempts.delete(ip);
  }
}

function sameKey(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
