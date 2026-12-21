import { REACTIONS, type ReactionEmoji } from "@game/server/protocol";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { play } from "../app/sound";
import type { ReactionShown } from "./session";

/** How long a reaction floats over the board. */
const FLOAT_MS = 2400;
/** Between two of your own reactions (the server also rate-limits them). */
const COOLDOWN_MS = 600;

const LABELS: Record<ReactionEmoji, string> = {
  "👍": "Thumbs up",
  "😂": "Laughing",
  "😮": "Wow",
  "😭": "Crying",
  "😡": "Angry",
  "🎉": "Party",
  "🤝": "Deal",
  "🔥": "Fire",
};

interface Floating {
  id: number;
  emoji: string;
  x: number;
  y: number;
  /** Sideways drift, so several at once don't stack exactly. */
  drift: number;
}

/** The visible card of a player (desktop list or phone strip), if any. */
function cardOf(playerId: string): DOMRect | null {
  for (const el of document.querySelectorAll<HTMLElement>(`[data-player="${playerId}"]`)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return r;
  }
  return null;
}

/**
 * Reactions float up from the sender's player card and fade (reduced motion: they fade in place).
 * Only reactions that arrive while this is on screen are shown.
 */
export function ReactionLayer({
  reactions,
  seatOf,
  nameOf,
  still,
}: {
  reactions: readonly ReactionShown[];
  /** Reduced motion: fade in place. */
  still: boolean;
  /** The sender's seat (player id), if seated. */
  seatOf: (guestId: string) => string | null;
  nameOf: (guestId: string) => string;
}) {
  const [floating, setFloating] = useState<Floating[]>([]);
  const seen = useRef(reactions.at(-1)?.id ?? 0);
  const [said, setSaid] = useState("");

  useEffect(() => {
    const fresh = reactions.filter((r) => r.id > seen.current);
    if (fresh.length === 0) return;
    seen.current = fresh.at(-1)?.id ?? seen.current;
    const added = fresh.map((r): Floating => {
      const seat = seatOf(r.guestId);
      const card = seat ? cardOf(seat) : null;
      return {
        id: r.id,
        emoji: r.emoji,
        x: card ? card.left + Math.min(card.width, 160) / 2 : window.innerWidth / 2,
        y: card ? card.top + card.height / 2 : window.innerHeight - 120,
        drift: ((r.id * 37) % 41) - 20,
      };
    });
    setFloating((f) => [...f, ...added]);
    play("reaction");
    const last = fresh.at(-1);
    if (last) setSaid(`${nameOf(last.guestId)} reacted ${LABELS[last.emoji] ?? last.emoji}`);
    const ids = new Set(added.map((a) => a.id));
    const timer = setTimeout(() => setFloating((f) => f.filter((x) => !ids.has(x.id))), FLOAT_MS);
    return () => clearTimeout(timer);
  }, [reactions, seatOf, nameOf]);

  return (
    <>
      <div className={`reaction-layer${still ? " still" : ""}`} aria-hidden="true">
        {floating.map((f) => (
          <span
            key={f.id}
            className="reaction-float"
            style={{ left: f.x, top: f.y, "--drift": `${f.drift}px` } as CSSProperties}
          >
            {f.emoji}
          </span>
        ))}
      </div>
      <p className="visually-hidden" aria-live="polite">
        {said}
      </p>
    </>
  );
}

/** The reaction buttons: a row (desktop, under the players) or a tray behind one button (phones). */
export function ReactionPicker({
  onReact,
  disabled,
  compact = false,
}: {
  onReact: (emoji: ReactionEmoji) => void;
  disabled: boolean;
  compact?: boolean;
}) {
  const [cooling, setCooling] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!cooling) return;
    const t = setTimeout(() => setCooling(false), COOLDOWN_MS);
    return () => clearTimeout(t);
  }, [cooling]);
  const send = (emoji: ReactionEmoji) => {
    onReact(emoji);
    setCooling(true);
    setOpen(false);
  };
  const row = (
    <div className="reaction-row" role="group" aria-label="Quick reactions">
      {REACTIONS.map((e) => (
        <button
          key={e}
          type="button"
          className="reaction-button"
          aria-label={LABELS[e]}
          title={LABELS[e]}
          disabled={disabled || cooling}
          onClick={() => send(e)}
        >
          {e}
        </button>
      ))}
    </div>
  );
  if (!compact) return row;
  return (
    <div className="reaction-tray">
      <button
        type="button"
        className="button event-react"
        aria-expanded={open}
        aria-label="React"
        onClick={() => setOpen((o) => !o)}
      >
        <span aria-hidden="true">😀</span>
      </button>
      {open && <div className="reaction-pop">{row}</div>}
    </div>
  );
}
