import type { estates } from "@game/engine";
import type { Snapshot } from "../game/store";
import { deckName } from "../game/format";
import { playerColor } from "./colors";
import "./stage.css";

/** The board's centre: whose turn it is, the dice, what just happened, and the action taken. */
export function Stage({ snap }: { snap: Snapshot }) {
  const s = snap.display;
  const result = snap.committed.result && !snap.animating ? snap.committed.result : null;
  const turnPlayer = s.players.find((p) => p.id === s.turn.player);
  const latest = snap.log.find((l) => l.kind !== "turn");
  return (
    <div className="stage">
      {result ? (
        <div className="stage-result">
          <p
            className="stage-sign"
            style={{ "--who": playerColor(s.players, result.winners[0]) } as React.CSSProperties}
          >
            {result.winners.map((id) => s.players.find((p) => p.id === id)?.name).join(" and ")} won
          </p>
          <p className="stage-caption">
            {result.reason === "lastPlayerStanding"
              ? "Last player standing"
              : "Highest net worth at the round limit"}
            , after {snap.committed.round} rounds.
          </p>
        </div>
      ) : (
        <>
          {turnPlayer && (
            <p
              className="stage-sign"
              style={{ "--who": playerColor(s.players, turnPlayer.id) } as React.CSSProperties}
            >
              <span className="stage-sign-name">{turnPlayer.name}</span>
              <span className="stage-sign-round">Round {s.round}</span>
            </p>
          )}
          {snap.card ? (
            <Card state={s} card={snap.card} />
          ) : (
            <>
              <Dice dice={snap.dice} />
              <p className="stage-caption" aria-hidden="true">
                {latest?.text ?? ""}
              </p>
            </>
          )}
          {snap.decision && (
            <p key={snap.decision.id} className="stage-action" aria-hidden="true">
              <span className="stage-action-who">
                {s.players.find((p) => p.id === snap.decision?.actor)?.name}
              </span>
              <span className="stage-action-button">{snap.decision.label}</span>
            </p>
          )}
        </>
      )}
    </div>
  );
}

function Dice({ dice }: { dice: Snapshot["dice"] }) {
  if (!dice) return <div className="dice" aria-hidden="true" />;
  return (
    <div className="dice" key={dice.id} aria-hidden="true">
      <Die value={dice.dice[0]} />
      <Die value={dice.dice[1]} />
      {dice.speed !== undefined && (
        <span className="die speed">
          {typeof dice.speed === "number"
            ? dice.speed
            : dice.speed === "express"
              ? "Express"
              : "Shortcut"}
        </span>
      )}
    </div>
  );
}

const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function Die({ value }: { value: number }) {
  const on = new Set(PIPS[value] ?? []);
  return (
    <span className="die" aria-label={`${value}`}>
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className={on.has(i) ? "pip" : "pip off"} />
      ))}
    </span>
  );
}

function Card({
  state,
  card,
}: {
  state: estates.EstatesState;
  card: NonNullable<Snapshot["card"]>;
}) {
  return (
    <figure className="card" key={card.id}>
      <figcaption className="card-deck">{deckName(state, card.deck)}</figcaption>
      <p className="card-text">{card.text}</p>
      <p className="card-who">Drawn by {state.players.find((p) => p.id === card.player)?.name}</p>
    </figure>
  );
}
