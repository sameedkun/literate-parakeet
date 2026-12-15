import { createHash } from "node:crypto";
import { NAME_MAX } from "./protocol";

/** A guest secret: base64url, 22–128 characters (at least 128 bits when random). */
const SECRET = /^[A-Za-z0-9_-]{22,128}$/;

/** The public guest id for a secret. The secret itself is never stored or sent back. */
export function guestIdFor(secret: unknown): string | null {
  if (typeof secret !== "string" || !SECRET.test(secret)) return null;
  return createHash("sha256").update(secret).digest("base64url").slice(0, 16);
}

/** A display name with control characters removed and whitespace collapsed, or null if empty. */
export function cleanName(name: unknown): string | null {
  if (typeof name !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const cleaned = name.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e]/g, "");
  const trimmed = cleaned.replace(/\s+/g, " ").trim();
  if (trimmed.length === 0) return null;
  return [...trimmed].slice(0, NAME_MAX).join("");
}
