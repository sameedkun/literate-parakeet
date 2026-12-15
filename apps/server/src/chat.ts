import { CHAT_MAX, type ChatMessage } from "./protocol";

/** Per-guest token bucket: `burst` messages, refilled evenly over `windowMs`. */
export class RateLimiter {
  private readonly buckets = new Map<string, { tokens: number; at: number }>();

  constructor(
    private readonly burst: number,
    private readonly windowMs: number,
  ) {}

  take(key: string, now: number): boolean {
    const b = this.buckets.get(key) ?? { tokens: this.burst, at: now };
    const refill = ((now - b.at) / this.windowMs) * this.burst;
    b.tokens = Math.min(this.burst, b.tokens + refill);
    b.at = now;
    this.buckets.set(key, b);
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }
}

export const CHAT_HISTORY = 50;

/** Trims chat text; null if empty. Longer text is cut to CHAT_MAX characters. */
export function cleanChat(text: unknown): string | null {
  if (typeof text !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const t = text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim();
  if (t.length === 0) return null;
  return [...t].slice(0, CHAT_MAX).join("");
}

/** The room's recent chat and who muted whom. */
export class ChatRoom {
  private readonly messages: ChatMessage[] = [];
  private nextId = 1;
  /** viewer guestId → guestIds they muted. */
  readonly mutes = new Map<string, Set<string>>();

  add(guestId: string, name: string, text: string, at: number): ChatMessage {
    const msg = { id: this.nextId++, guestId, name, text, at };
    this.messages.push(msg);
    if (this.messages.length > CHAT_HISTORY) this.messages.shift();
    return msg;
  }

  setMuted(viewer: string, target: string, muted: boolean): void {
    let set = this.mutes.get(viewer);
    if (!set) this.mutes.set(viewer, (set = new Set()));
    if (muted) set.add(target);
    else set.delete(target);
  }

  hides(viewer: string, sender: string): boolean {
    return this.mutes.get(viewer)?.has(sender) ?? false;
  }

  historyFor(viewer: string): ChatMessage[] {
    return this.messages.filter((m) => !this.hides(viewer, m.guestId));
  }
}
