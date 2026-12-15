import type { IncomingMessage, Server, ServerResponse } from "node:http";
import type { Limits } from "./limits";

type RequestListener = (req: IncomingMessage, res: ServerResponse) => void;

/**
 * Runs before Colyseus sees any request:
 *
 * - Replaces the client-address headers with the trusted address (see `Limits.resolveIp`), so
 *   `context.ip` in onAuth can't be forged with X-Real-IP or X-Forwarded-For.
 * - Rate-limits matchmaking requests per address (`POST /matchmake/...`: create, join, list),
 *   answering 429 before Colyseus does any work.
 */
export function guardHttp(server: Server, limits: Limits): void {
  const trust = (req: IncomingMessage): string => {
    const xff = req.headers["x-forwarded-for"];
    const ip = limits.resolveIp(req.socket.remoteAddress, Array.isArray(xff) ? xff.join(",") : xff);
    // Colyseus resolves context.ip from x-real-ip first, then x-forwarded-for, x-client-ip.
    req.headers["x-real-ip"] = ip;
    req.headers["x-forwarded-for"] = ip;
    delete req.headers["x-client-ip"];
    return ip;
  };

  server.prependListener("upgrade", (req: IncomingMessage) => {
    trust(req);
  });

  const listeners = server.listeners("request") as RequestListener[];
  server.removeAllListeners("request");
  server.on("request", (req: IncomingMessage, res: ServerResponse) => {
    const ip = trust(req);
    if (req.method === "POST" && req.url?.startsWith("/matchmake/")) {
      try {
        limits.checkAttempt(ip);
      } catch (e) {
        const body = JSON.stringify({ code: 429, error: (e as Error).message });
        res.writeHead(429, {
          "content-type": "application/json",
          "content-length": Buffer.byteLength(body).toString(),
          "access-control-allow-origin": req.headers.origin ?? "*",
          "retry-after": "60",
        });
        res.end(body);
        return;
      }
    }
    for (const listener of listeners) listener.call(server, req, res);
  });
}
