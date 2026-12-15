/**
 * Who this browser is online (proposal 0004 §1): a random guest secret kept in localStorage, sent
 * when joining a room, plus the display name. The server derives the guest id from the secret, so
 * the same browser gets its seat back after a reload or on a second tab.
 */
import { CODE_ALPHABET, CODE_LENGTH, NAME_MAX } from "@game/server/protocol";

const SECRET_KEY = "estates.guestSecret";
const NAME_KEY = "estates.onlineName";
const LAST_ROOM_KEY = "estates.lastRoom";
const INVITE_KEY = "estates.inviteKey";

/** A room this browser was in, for "Back to your room" on Play online. */
export interface LastRoom {
  code: string;
  at: number;
}

/** Where localStorage is blocked the identity lasts for this page only. */
const memory = new Map<string, string>();

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return memory.get(key) ?? null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    if (value === null) memory.delete(key);
    else memory.set(key, value);
  }
}

/** 128 random bits as base64url (22 characters). */
export function newSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function guestSecret(): string {
  const existing = read(SECRET_KEY);
  if (existing && existing.length >= 22) return existing;
  const secret = newSecret();
  write(SECRET_KEY, secret);
  return secret;
}

/** The name as the server will show it: control characters removed, spaces collapsed. */
export function cleanName(raw: string): string {
  // eslint-disable-next-line no-control-regex
  const cleaned = raw.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e]/g, "");
  return [...cleaned.replace(/\s+/g, " ").trim()].slice(0, NAME_MAX).join("");
}

export function savedName(): string {
  return read(NAME_KEY) ?? "";
}

export function saveName(name: string): void {
  write(NAME_KEY, cleanName(name) || null);
}

/**
 * The invite key a server can require for creating rooms (proposal 0005). Optional: joining by
 * link or code never needs it. Remembered so the host types it once.
 */
export function savedInviteKey(): string {
  return read(INVITE_KEY) ?? "";
}

export function saveInviteKey(key: string): void {
  const clean = key.trim();
  write(INVITE_KEY, clean ? clean : null);
}

export function lastRoom(): LastRoom | null {
  try {
    const parsed = JSON.parse(read(LAST_ROOM_KEY) ?? "null") as LastRoom | null;
    return parsed && typeof parsed.code === "string" && typeof parsed.at === "number"
      ? parsed
      : null;
  } catch {
    return null;
  }
}

export function setLastRoom(room: LastRoom | null): void {
  write(LAST_ROOM_KEY, room ? JSON.stringify(room) : null);
}

/**
 * A room code from what the player typed or pasted: the code itself (any case, spaces allowed),
 * or a whole invite link.
 */
export function parseRoomCode(input: string): string | null {
  const fromLink = /\/r\/([A-Za-z0-9]+)/.exec(input)?.[1];
  const code = (fromLink ?? input).toUpperCase().replace(/[\s-]/g, "");
  if (code.length !== CODE_LENGTH) return null;
  return [...code].every((c) => CODE_ALPHABET.includes(c)) ? code : null;
}
