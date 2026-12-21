import type { estates } from "@game/engine";
import type { TradeOutcome, TradeRecord } from "@game/server/protocol";
import type { CSSProperties } from "react";
import { playerName } from "../game/format";
import { bundleItems } from "../game/trade";
import { PieceIcon } from "./art/Pieces";
import { playerColor, playerPiece } from "./theme";
import "./trade.css";

type State = estates.EstatesState;

const OUTCOME: Record<TradeOutcome, string> = {
  open: "Waiting for an answer",
  accepted: "Accepted",
  rejected: "Turned down",
  cancelled: "Withdrawn",
  countered: "Countered",
};

/** What one side of a trade hands over: lots with their colour, jail cards, cash. */
export function BundleList({
  state,
  bundle,
  showMortgaged = false,
}: {
  state: State;
  bundle: estates.TradeBundle;
  /** Live offers mark mortgaged lots; the history doesn't (it may have changed since). */
  showMortgaged?: boolean;
}) {
  const items = bundleItems(state, bundle);
  if (items.length === 0) return <p className="bundle-empty">Nothing</p>;
  return (
    <ul className="bundle-list">
      {items.map((it) => (
        <li
          key={it.key}
          className={`bundle-item ${it.kind}`}
          style={{ "--group": it.color } as CSSProperties}
        >
          <span className="bundle-name">{it.label}</span>
          {it.kind === "tile" && (
            <span className="bundle-meta">
              {it.meta}
              {showMortgaged && it.mortgaged ? ", mortgaged" : ""}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function Who({ state, id }: { state: State; id: string }) {
  return (
    <span
      className="trade-who"
      style={{ "--who": playerColor(state.players, id) } as CSSProperties}
    >
      <PieceIcon
        piece={playerPiece(state.players, id)}
        color={playerColor(state.players, id)}
        label=""
        decorative
      />
      {playerName(state, id)}
    </span>
  );
}

/**
 * The trade feed (Trades tab): every offer, counter and answer this game, newest first, with what
 * each side gives. Trades are public, so everyone sees the same feed.
 */
export function TradeFeed({ state, trades }: { state: State; trades: readonly TradeRecord[] }) {
  if (trades.length === 0) {
    return (
      <p className="feed-empty">
        No trades yet. Every offer, counter-offer and answer shows here, for everyone to see.
      </p>
    );
  }
  return (
    <ol className="trade-feed" aria-label="Trades, newest first">
      {[...trades].reverse().map((t) => (
        <li key={t.id} className={`trade-entry ${t.outcome}`}>
          <header className="trade-entry-head">
            <Who state={state} id={t.from} />
            <span className="trade-arrow" aria-label="to">
              →
            </span>
            <Who state={state} id={t.to} />
            <span className="trade-entry-round">Round {t.round}</span>
          </header>
          <p className="trade-entry-status">
            <span className={`trade-outcome ${t.outcome}`}>{OUTCOME[t.outcome]}</span>
            {t.counterOf !== null && <span className="trade-counter-tag">Counter-offer</span>}
          </p>
          <div className="trade-entry-sides">
            <section>
              <h4>{playerName(state, t.from)} gives</h4>
              <BundleList state={state} bundle={t.give} />
            </section>
            <section>
              <h4>{playerName(state, t.to)} gives</h4>
              <BundleList state={state} bundle={t.receive} />
            </section>
          </div>
        </li>
      ))}
    </ol>
  );
}
