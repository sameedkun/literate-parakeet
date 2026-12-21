import type { estates } from "@game/engine";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { money, playerName } from "../game/format";
import type { GameStore, Snapshot } from "../game/store";
import { tradeNotes, tradeProblem } from "../game/trade";
import { BundleList } from "./TradeFeed";
import { PieceIcon } from "./art/Pieces";
import { playerColor, playerPiece } from "./theme";
import "./trade.css";

/**
 * A trade offer for the player at this device opens over the board: the full offer, what it does
 * for them, Accept / Counter / Turn it down, and (online) the time left to answer. "Decide later"
 * closes it; the offer stays in the action panel.
 */
export function OfferDialog({
  snap,
  store,
  offer,
  clock,
  onCounter,
  onLater,
}: {
  snap: Snapshot;
  store: GameStore;
  offer: estates.TradeOffer;
  clock?: ReactNode;
  onCounter: (offer: estates.TradeOffer) => void;
  onLater: () => void;
}) {
  const s = snap.committed;
  const me = offer.to;
  const legal = snap.human?.legal ?? [];
  const canCounter = legal.some((l) => l.type === "counterTrade");
  const acceptCode = store.check({ type: "acceptTrade", tradeId: offer.id }, me);
  const [problem, setProblem] = useState<string | null>(null);
  const notes = tradeNotes(s, me, offer.from, offer.receive, offer.give);
  const from = playerName(s, offer.from);
  const cash = s.players.find((p) => p.id === me)?.cash ?? 0;
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialog.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onLater();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onLater]);

  const answer = (type: "acceptTrade" | "rejectTrade") => {
    const code = store.act({ type, tradeId: offer.id }, me);
    if (code) setProblem(tradeProblem(code));
  };

  return (
    <div className="sheet-backdrop" onClick={onLater}>
      <div
        className="sheet trade offer-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="offer-title"
        aria-describedby="offer-notes"
        tabIndex={-1}
        ref={dialog}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="sheet-head offer-head">
          <PieceIcon
            piece={playerPiece(s.players, offer.from)}
            color={playerColor(s.players, offer.from)}
            label=""
            decorative
          />
          <h2 id="offer-title">
            {offer.counterOf === null
              ? `${from} offers ${snap.setup.seats.filter((x) => !x.isBot).length > 1 ? `${playerName(s, me)} ` : ""}a trade`
              : `${from} made a counter-offer`}
          </h2>
          {clock}
        </header>

        <div className="trade-sides">
          <section className="trade-side">
            <h3>You get</h3>
            <BundleList state={s} bundle={offer.give} showMortgaged />
          </section>
          <section className="trade-side">
            <h3>You give</h3>
            <BundleList state={s} bundle={offer.receive} showMortgaged />
            <p className="trade-cash-of">You have {money(s, cash)}.</p>
          </section>
        </div>

        <ul className="trade-notes" id="offer-notes">
          {notes.length > 0 ? (
            notes.map((n) => (
              <li key={n.text} className={`trade-note ${n.tone}`}>
                {n.text}
              </li>
            ))
          ) : (
            <li className="trade-note">Doesn&rsquo;t complete a set for either of you</li>
          )}
        </ul>

        <footer className="trade-foot">
          {(problem ?? acceptCode) && (
            <p className="trade-status" role="status">
              {problem ?? tradeProblem(acceptCode)}
            </p>
          )}
          <button type="button" className="button link" onClick={onLater}>
            Decide later
          </button>
          <button type="button" className="button" onClick={() => answer("rejectTrade")}>
            Turn it down
          </button>
          {canCounter && (
            <button type="button" className="button counter" onClick={() => onCounter(offer)}>
              Counter
            </button>
          )}
          <button
            type="button"
            className="button primary"
            disabled={!!acceptCode}
            onClick={() => answer("acceptTrade")}
          >
            Accept
          </button>
        </footer>
      </div>
    </div>
  );
}
