import { estates } from "@game/engine";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { deckName, money, playerName } from "../game/format";
import type { GameStore, Snapshot } from "../game/store";
import {
  EMPTY_BUNDLE,
  isEmptyBundle,
  tradeNotes,
  tradeProblem,
  tradeTiles,
  type TradeTile,
} from "../game/trade";
import { PieceIcon } from "./art/Pieces";
import { playerColor, playerPiece } from "./theme";
import "./trade.css";

type Bundle = estates.TradeBundle;
type CardRef = estates.CardRef;

const CASH_STEP = 10;
const sameCard = (a: CardRef, b: CardRef) => a.deck === b.deck && a.card === b.card;

/**
 * The trade dialog (proposal 0002 §3): pick a partner, then what each side gives. Used both to
 * propose a trade and to counter an offer (then the partner is fixed and the offer is the
 * starting point). Send stays disabled, with the engine's reason in plain words, until the
 * engine would accept the offer.
 */
export function TradeSheet({
  snap,
  store,
  counter,
  onClose,
}: {
  snap: Snapshot;
  store: GameStore;
  /** Counter this offer instead of proposing a new trade. */
  counter?: estates.TradeOffer | undefined;
  onClose: () => void;
}) {
  const s = snap.committed;
  const actor = snap.human?.actor ?? "";
  const legal = snap.human?.legal ?? [];
  const partners = counter
    ? [counter.from]
    : (legal.find(
        (l): l is Extract<estates.LegalAction, { type: "proposeTrade" }> =>
          l.type === "proposeTrade",
      )?.partners ?? []);
  const [partner, setPartner] = useState<string>(partners[0] ?? "");
  // A counter starts from the offer, seen from this side: what they asked for is what we give.
  const [give, setGive] = useState<Bundle>(counter ? counter.receive : EMPTY_BUNDLE);
  const [receive, setReceive] = useState<Bundle>(counter ? counter.give : EMPTY_BUNDLE);
  const [problem, setProblem] = useState<string | null>(null);
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialog.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const me = s.players.find((p) => p.id === actor);
  const them = s.players.find((p) => p.id === partner);
  if (!me || !them) return null;

  const choosePartner = (id: string) => {
    if (id === partner) return;
    setPartner(id);
    setReceive(EMPTY_BUNDLE); // their lots don't carry over to someone else
    setProblem(null);
  };

  const action: estates.EstatesAction = counter
    ? { type: "counterTrade", tradeId: counter.id, give, receive }
    : { type: "proposeTrade", to: partner, give, receive };
  const empty = isEmptyBundle(give) && isEmptyBundle(receive);
  const refusal = empty ? null : tradeProblem(store.check(action, actor));
  const notes = tradeNotes(s, actor, partner, give, receive);
  const offersLeft = estates.MAX_OFFERS_PER_TURN - (s.turn.offers[actor] ?? 0);

  const send = () => {
    const code = store.act(action, actor);
    if (code) setProblem(tradeProblem(code));
    else onClose();
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet trade"
        role="dialog"
        aria-modal="true"
        aria-labelledby="trade-title"
        tabIndex={-1}
        ref={dialog}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="sheet-head">
          <h2 id="trade-title">
            {counter ? `Counter ${them.name}'s offer` : `Trade with ${them.name}`}
          </h2>
          <span className="trade-left">
            {offersLeft} of {estates.MAX_OFFERS_PER_TURN} offers left this turn
          </span>
        </header>

        {partners.length > 1 && (
          <div className="trade-partners" role="radiogroup" aria-label="Trade with">
            {partners.map((id) => (
              <label
                key={id}
                className={`trade-partner${id === partner ? " on" : ""}`}
                style={{ "--who": playerColor(s.players, id) } as CSSProperties}
              >
                <input
                  type="radio"
                  name="trade-partner"
                  checked={id === partner}
                  onChange={() => choosePartner(id)}
                />
                <PieceIcon
                  piece={playerPiece(s.players, id)}
                  color={playerColor(s.players, id)}
                  label=""
                  decorative
                />
                {playerName(s, id)}
                <span className="trade-partner-cash num">{money(s, cashOf(s, id))}</span>
              </label>
            ))}
          </div>
        )}

        <div className="trade-sides">
          <TradeSide
            title="You give"
            state={s}
            owner={actor}
            bundle={give}
            onChange={(b) => {
              setGive(b);
              setProblem(null);
            }}
          />
          <TradeSide
            title={`You get from ${them.name}`}
            state={s}
            owner={partner}
            bundle={receive}
            onChange={(b) => {
              setReceive(b);
              setProblem(null);
            }}
          />
        </div>

        {notes.length > 0 && (
          <ul className="trade-notes">
            {notes.map((n) => (
              <li key={n.text} className={`trade-note ${n.tone}`}>
                {n.text}
              </li>
            ))}
          </ul>
        )}

        <footer className="trade-foot">
          <p className="trade-status" role="status">
            {empty ? "Choose what to give or get." : (problem ?? refusal ?? "")}
          </p>
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="button primary"
            disabled={empty || !!refusal}
            onClick={send}
          >
            {counter ? "Send counter-offer" : "Send offer"}
          </button>
        </footer>
      </div>
    </div>
  );
}

function cashOf(s: estates.EstatesState, id: string): number {
  return s.players.find((p) => p.id === id)?.cash ?? 0;
}

/** One side of the trade: lots (by colour), jail cards and cash that `owner` hands over. */
function TradeSide({
  title,
  state: s,
  owner,
  bundle,
  onChange,
}: {
  title: string;
  state: estates.EstatesState;
  owner: string;
  bundle: Bundle;
  onChange: (b: Bundle) => void;
}) {
  const tiles = tradeTiles(s, owner);
  const cards = s.players.find((p) => p.id === owner)?.jailCards ?? [];
  const cash = cashOf(s, owner);
  const toggleTile = (t: TradeTile) =>
    onChange({
      ...bundle,
      tiles: bundle.tiles.includes(t.tile)
        ? bundle.tiles.filter((x) => x !== t.tile)
        : [...bundle.tiles, t.tile],
    });
  const toggleCard = (c: CardRef) =>
    onChange({
      ...bundle,
      jailCards: bundle.jailCards.some((x) => sameCard(x, c))
        ? bundle.jailCards.filter((x) => !sameCard(x, c))
        : [...bundle.jailCards, c],
    });
  const setCash = (n: number) =>
    onChange({ ...bundle, cash: Math.max(0, Math.min(cash, Math.round(n) || 0)) });
  const id = `trade-${owner}`;

  return (
    <section className="trade-side" aria-labelledby={`${id}-h`}>
      <h3 id={`${id}-h`}>{title}</h3>
      {tiles.length === 0 && cards.length === 0 && <p className="trade-empty">No properties.</p>}
      <ul className="trade-items">
        {tiles.map((t) => (
          <li key={t.tile}>
            <label
              className={`trade-item${t.blocked ? " blocked" : ""}`}
              style={{ "--group": t.color } as CSSProperties}
            >
              <input
                type="checkbox"
                checked={bundle.tiles.includes(t.tile)}
                disabled={!!t.blocked}
                onChange={() => toggleTile(t)}
              />
              <span className="trade-item-text">
                <span className="trade-item-name">{t.name}</span>
                <span className="trade-item-meta">
                  {t.blocked ?? (t.mortgaged ? `${t.group}, mortgaged` : t.group)}
                </span>
              </span>
            </label>
          </li>
        ))}
        {cards.map((c) => (
          <li key={`${c.deck}:${c.card}`}>
            <label className="trade-item card">
              <input
                type="checkbox"
                checked={bundle.jailCards.some((x) => sameCard(x, c))}
                onChange={() => toggleCard(c)}
              />
              <span className="trade-item-text">
                <span className="trade-item-name">Jail card</span>
                <span className="trade-item-meta">{deckName(s, c.deck)}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="trade-cash">
        <label htmlFor={`${id}-cash`}>Cash</label>
        <button
          type="button"
          className="icon-button small"
          aria-label={`${CASH_STEP} less`}
          disabled={bundle.cash <= 0}
          onClick={() => setCash(bundle.cash - CASH_STEP)}
        >
          −
        </button>
        <input
          id={`${id}-cash`}
          className="num"
          type="number"
          inputMode="numeric"
          min={0}
          max={cash}
          step={CASH_STEP}
          value={bundle.cash}
          onChange={(e) => setCash(Number(e.target.value))}
        />
        <button
          type="button"
          className="icon-button small"
          aria-label={`${CASH_STEP} more`}
          disabled={bundle.cash >= cash}
          onClick={() => setCash(bundle.cash + CASH_STEP)}
        >
          +
        </button>
        <span className="trade-cash-of">of {money(s, cash)}</span>
      </div>
    </section>
  );
}
