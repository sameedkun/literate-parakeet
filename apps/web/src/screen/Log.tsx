import type { estates } from "@game/engine";
import type { LogLine } from "../game/describe";
import { playerColor } from "./colors";
import "./log.css";

export function Log({
  lines,
  players,
  limit = 120,
}: {
  lines: LogLine[];
  players: estates.PlayerState[];
  limit?: number;
}) {
  return (
    <ol className="log" aria-label="What happened, newest first">
      {lines.slice(0, limit).map((l) => (
        <li
          key={l.id}
          className={`log-line ${l.kind}`}
          style={{ "--who": playerColor(players, l.player) } as React.CSSProperties}
        >
          {l.text}
        </li>
      ))}
    </ol>
  );
}
