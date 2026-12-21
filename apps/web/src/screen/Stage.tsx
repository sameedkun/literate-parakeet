import { estates } from "@game/engine";
import type { CSSProperties, ReactNode } from "react";
import { deckName, money } from "../game/format";
import { playerStatus } from "../game/status";
import { stageCaption, type Snapshot } from "../game/store";
import { Rosette } from "./art/Art";
import { PIECE_NAMES, PieceIcon } from "./art/Pieces";
import { inkOn, mapTheme, playerColor, playerPiece } from "./theme";
import "./stage.css";

/**
 * The board's centre: the map's identity and art, and the stage for the current turn (whose turn,
 * the dice, the deed being decided on, the card drawn, and what just happened). A new turn starts
 * with a clean stage.
 */
export function Stage({
  snap,
  acting,
  children,
}: {
  snap: Snapshot;
  /** A human is choosing: the stage keeps only what the choice needs. */
  acting: boolean;
  children?: ReactNode;
}) {
  const s = snap.display;
  const map = s.config.map;
  const theme = mapTheme(map.id);
  const Art = theme.art;
  const result = snap.committed.result && !snap.animating ? snap.committed.result : null;
  const me = s.players.find((p) => p.id === s.turn.player);
  const waiting = !snap.animating && estates.pending(snap.committed)?.actors[0] === me?.id;
  const status = me ? playerStatus(s, me.id, waiting) : null;
  const phase = snap.committed.turn.phase;
  const deedTile =
    !snap.animating && phase.kind === "buyDecision"
      ? phase.tile
      : !snap.animating && phase.kind === "auction"
        ? phase.auction.tile
        : null;
  return (
    <div className={`stage-wrap${acting ? " acting" : ""}`}>
      <Art className="stage-art" />
      <div className="identity">
        {theme.rosettes && <Rosette className="rosette" />}
        <span className="identity-text">
          <span className="logo">WayPlay</span>
          <span className="map-name">{map.name}</span>
        </span>
        {theme.rosettes && <Rosette className="rosette" />}
      </div>

      <section className={`stage${deedTile !== null ? " has-deed" : ""}`} aria-label="Current turn">
        {result ? (
          <div className="result">
            <p className="result-title">
              {result.winners.map((id) => s.players.find((p) => p.id === id)?.name).join(" and ")}{" "}
              won
            </p>
            <p className="caption">
              {result.reason === "lastPlayerStanding"
                ? "Last player standing"
                : "Highest net worth at the round limit"}
              , after {snap.committed.round} rounds.
            </p>
            {children}
          </div>
        ) : (
          <>
            {me && (
              <p
                className="turn-sign"
                style={{ "--who": playerColor(s.players, me.id) } as CSSProperties}
              >
                <PieceIcon
                  piece={playerPiece(s.players, me.id)}
                  color={playerColor(s.players, me.id)}
                  label={`${me.name}'s ${PIECE_NAMES[playerPiece(s.players, me.id)]}`}
                />
                <span className="turn-name">{me.name}</span>
                <span className="turn-round">Round {s.round}</span>
                {status && <span className="status-pill">{status}</span>}
              </p>
            )}
            {snap.card ? (
              <figure className="card" key={snap.card.id}>
                <figcaption className="card-deck">{deckName(s, snap.card.deck)}</figcaption>
                <p className="card-text">{snap.card.text}</p>
              </figure>
            ) : (
              <>
                <Dice dice={snap.dice} />
                {deedTile !== null && <Deed state={snap.committed} tile={deedTile} />}
              </>
            )}
            {!snap.card && <p className="caption">{stageCaption(snap)}</p>}
            {snap.decision && (
              <p className="chose" key={snap.decision.id}>
                {s.players.find((p) => p.id === snap.decision?.actor)?.name} chose:{" "}
                <b>{snap.decision.label}</b>
              </p>
            )}
            {children}
          </>
        )}
      </section>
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

function Dice({ dice }: { dice: Snapshot["dice"] }) {
  if (!dice) {
    return (
      <div className="dice empty" aria-hidden="true">
        <span className="die" />
        <span className="die" />
      </div>
    );
  }
  return (
    <div
      className="dice"
      key={dice.id}
      role="img"
      aria-label={`Rolled ${dice.dice[0]} and ${dice.dice[1]}`}
    >
      {dice.dice.map((v, k) => (
        <span key={k} className="die rolled">
          {Array.from({ length: 9 }, (_, i) => (
            <span key={i} className={PIPS[v]?.includes(i) ? "pip" : "pip off"} />
          ))}
        </span>
      ))}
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

/** The lot being decided on: what it costs and earns, and how it fits the player's set. */
/** A lot's rent in one line: base and with the set, by stations owned, or a dice multiple. */
export function rentSummary(state: estates.EstatesState, tile: number): string | null {
  const t = state.config.map.tiles[tile];
  if (!t || !estates.isBuyableTile(t)) return null;
  return t.kind === "property"
    ? `${money(state, t.rent[0])}, ${money(state, t.rent[0] * 2)} with the set`
    : t.kind === "transit"
      ? `${money(state, t.rent[0] ?? 0)} to ${money(state, t.rent.at(-1) ?? 0)}`
      : `${t.diceMultiplier.join(" or ")} × the dice`;
}

export function Deed({ state, tile }: { state: estates.EstatesState; tile: number }) {
  const map = state.config.map;
  const t = map.tiles[tile];
  if (!t || !estates.isBuyableTile(t)) return null;
  const group = t.kind === "property" ? map.groups.find((g) => g.id === t.group) : undefined;
  const me = state.turn.player;
  const mine =
    t.kind === "property"
      ? estates.groupTileIndices(map, t.group).filter((i) => state.properties[i]?.owner === me)
          .length
      : 0;
  const lots = t.kind === "property" ? estates.groupTileIndices(map, t.group).length : 0;
  const rent = rentSummary(state, tile);
  return (
    <div
      className="deed"
      style={
        {
          "--group": group?.color ?? "var(--corner)",
          "--on-group": group ? inkOn(group.color) : "var(--ink)",
        } as CSSProperties
      }
    >
      <span className="deed-band">
        <span className="deed-name">{t.name}</span>
        <span className="deed-group">
          {group?.name ?? (t.kind === "transit" ? "Station" : "Utility")}
        </span>
      </span>
      <span className="deed-row">
        <span>Price</span>
        <b className="num">{money(state, t.price)}</b>
      </span>
      <span className="deed-row">
        <span>Rent</span>
        <b className="num">{rent}</b>
      </span>
      {t.kind === "property" && (
        <span className="deed-row hint">
          Owns {mine} of {lots} in {group?.name}
        </span>
      )}
    </div>
  );
}
