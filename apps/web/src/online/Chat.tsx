import { CHAT_MAX, type ChatMessage } from "@game/server/protocol";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { OnlineSession } from "./session";

/** One-tap chat lines (sent as ordinary messages, so the chat rate limit applies). */
export const CHAT_PRESETS = ["Nice!", "Noooo", "Trade?", "Good luck!", "Well played", "Hurry up!"];

/** Chat for everyone in the room (proposal 0004 §7). Mute and kick live with the player list. */
export function Chat({
  session,
  messages,
  me,
  colorOf,
  disabled,
  reactions,
}: {
  session: OnlineSession;
  messages: readonly ChatMessage[];
  me: string | null;
  /** A guest's seat colour, if known. */
  colorOf: (guestId: string) => string | undefined;
  /** While reconnecting, nothing can be sent. */
  disabled: boolean;
  /** Reaction buttons, shown in the chat only where the player column has no room for them. */
  reactions?: ReactNode;
}) {
  const [text, setText] = useState("");
  const list = useRef<HTMLOListElement>(null);
  const count = messages.length;
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [count]);
  const send = () => {
    const clean = text.trim();
    if (!clean || disabled) return;
    session.chat(clean);
    setText("");
  };
  const time = (at: number) =>
    new Date(at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  return (
    <div className="chat">
      {messages.length === 0 ? (
        <p className="chat-empty">
          No messages yet. Everyone in the room sees what you write here.
        </p>
      ) : (
        <ol className="chat-list" ref={list} aria-label="Messages" aria-live="polite">
          {messages.map((m) => (
            <li
              key={m.id}
              className={`chat-msg${m.guestId === me ? " mine" : ""}`}
              style={{ "--who": colorOf(m.guestId) ?? "var(--ink-soft)" } as CSSProperties}
            >
              <span className="chat-name">{m.guestId === me ? "You" : m.name}</span>
              <time className="chat-time" dateTime={new Date(m.at).toISOString()}>
                {time(m.at)}
              </time>
              <p className="chat-text">{m.text}</p>
            </li>
          ))}
        </ol>
      )}
      {reactions && <div className="chat-reactions">{reactions}</div>}
      <div className="chat-presets" role="group" aria-label="Quick messages">
        {CHAT_PRESETS.map((line) => (
          <button
            key={line}
            type="button"
            className="chat-preset"
            disabled={disabled}
            onClick={() => session.chat(line)}
          >
            {line}
          </button>
        ))}
      </div>
      <form
        className="chat-form"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <input
          className="chat-input"
          aria-label="Message"
          placeholder="Write a message"
          value={text}
          maxLength={CHAT_MAX}
          disabled={disabled}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="button" disabled={disabled || !text.trim()}>
          Send
        </button>
      </form>
    </div>
  );
}
