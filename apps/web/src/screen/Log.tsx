import type { estates } from "@game/engine";
import type { CSSProperties } from "react";
import type { TurnBlock } from "../game/store";
import { playerColor } from "./theme";
import "./log.css";

/** The log grouped by turn: newest turn first, each with a header, its events in order. */
export function Log({
  turns,
  players,
  limit = 40,
}: {
  turns: TurnBlock[];
  players: estates.PlayerState[];
  limit?: number;
}) {
  return (
    <ol className="log" aria-label="What happened, newest turn first">
      {turns.slice(0, limit).map((t) => (
        <li
          key={t.id}
          className="turn-block"
          style={{ "--who": playerColor(players, t.player) } as CSSProperties}
        >
          <h3 className="turn-head">
            {players.find((p) => p.id === t.player)?.name}, round {t.round}
          </h3>
          {t.lines.length > 0 ? (
            <ol className="turn-lines">
              {t.lines.map((l) => (
                <li key={l.id} className={l.kind === "result" ? "result" : undefined}>
                  {l.text}
                </li>
              ))}
            </ol>
          ) : (
            <p className="turn-empty">Nothing yet.</p>
          )}
        </li>
      ))}
    </ol>
  );
}
