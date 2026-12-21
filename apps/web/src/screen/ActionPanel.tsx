import { estates } from "@game/engine";
import { useState, type CSSProperties } from "react";
import { describeAction } from "../game/describe";
import { errorText } from "../game/errors";
import { money, tileName } from "../game/format";
import { bundleText, tradeNotes, tradeProblem } from "../game/trade";
import type { GameStore, Snapshot } from "../game/store";
import { PieceIcon } from "./art/Pieces";
import { UndoButton } from "./Overlays";
import { rentSummary } from "./Stage";
import { inkOn, playerColor, playerPiece } from "./theme";
import "./actions.css";
import "./trade.css";

type Legal = estates.LegalAction;
type Action = estates.EstatesAction;

const find = <T extends Legal["type"]>(legal: Legal[], type: T) =>
  legal.find((l) => l.type === type) as Extract<Legal, { type: T }> | undefined;

/**
 * What the human the game waits on can do now (proposal 0002 §3, "What's primary in each
 * phase"): one primary action in the primary colour, the rest as secondary buttons. Built from
 * the engine's legal actions, so it never offers something the rules refuse.
 */
export function ActionPanel({
  snap,
  store,
  onManage,
  onTrade,
  offerOpen = false,
}: {
  snap: Snapshot;
  store: GameStore;
  onManage: () => void;
  /** Opens the trade dialog: a new offer, or a counter to `counter`. */
  onTrade: (counter?: estates.TradeOffer) => void;
  /** The received offer is open over the board: its buttons are there, not here. */
  offerOpen?: boolean;
}) {
  const s = snap.committed;
  const [problem, setProblem] = useState<string | null>(null);
  const [confirmBankrupt, setConfirmBankrupt] = useState(false);

  // A human's card waits for them to read it.
  if (snap.awaitingContinue && snap.card) {
    return (
      <div className="actions">
        <button type="button" className="button primary" onClick={() => store.continueCard()}>
          Continue
        </button>
      </div>
    );
  }
  const human = snap.human;
  if (!human || snap.animating || snap.handover) return null;
  const { actor, legal } = human;
  const me = s.players.find((p) => p.id === actor);
  if (!me) return null;
  const phase = s.turn.phase;
  const label = (a: Action) => describeAction(s, actor, a);
  const act = (a: Action) => {
    const code = store.act(a, actor);
    setProblem(code ? errorText(code, a) : null);
    setConfirmBankrupt(false);
  };
  const has = (type: Legal["type"]) => legal.some((l) => l.type === type);
  const canManage = has("build") || has("sellBuilding") || has("mortgage") || has("unmortgage");
  const manage = (
    <>
      {canManage && (
        <button type="button" className="button" onClick={onManage}>
          Manage
        </button>
      )}
      {has("proposeTrade") && (
        <button type="button" className="button" onClick={() => onTrade()}>
          Trade
        </button>
      )}
      <UndoButton snap={snap} store={store} />
    </>
  );
  const who = (
    <p className="actions-who" style={{ "--who": playerColor(s.players, actor) } as CSSProperties}>
      {/^you$/i.test(me.name)
        ? phase.kind === "auction"
          ? "Your bid"
          : "Your move"
        : phase.kind === "auction"
          ? `${me.name}'s bid`
          : `${me.name}, your move`}
    </p>
  );
  const note = problem && <p className="actions-problem">{problem}</p>;
  // On a shared device a bid can fall to someone else mid-turn: a bar in their colour, with their
  // piece, says loudly whose bid it is (proposal 0002 §4, "auction bids").
  const humans = snap.setup.seats.filter((seat) => !seat.isBot).length;
  const bidBar = humans > 1 && phase.kind === "auction" && (
    <p
      className="bid-bar"
      style={
        {
          "--who": playerColor(s.players, actor),
          "--on-who": inkOn(playerColor(s.players, actor)),
        } as CSSProperties
      }
    >
      <PieceIcon
        piece={playerPiece(s.players, actor)}
        color={playerColor(s.players, actor)}
        label=""
        decorative
      />
      {me.name}&rsquo;s bid
    </p>
  );

  // An offer waiting for this player's answer: accept, counter or turn it down.
  if (has("acceptTrade") || has("rejectTrade")) {
    if (offerOpen) return null;
    const offer = s.trades.find((t) => t.to === actor);
    const canCounter = !!offer && legal.some((l) => l.type === "counterTrade");
    const acceptCode = offer
      ? store.check({ type: "acceptTrade", tradeId: offer.id }, actor)
      : null;
    return (
      <div className="actions">
        {who}
        {offer && <OfferSummary state={s} offer={offer} />}
        <div className="actions-row">
          <button
            type="button"
            className="button primary"
            disabled={!!acceptCode}
            onClick={() => offer && act({ type: "acceptTrade", tradeId: offer.id })}
          >
            Accept
          </button>
          {canCounter && (
            <button type="button" className="button" onClick={() => onTrade(offer)}>
              Counter
            </button>
          )}
          <button
            type="button"
            className="button"
            onClick={() => offer && act({ type: "rejectTrade", tradeId: offer.id })}
          >
            Turn it down
          </button>
        </div>
        {acceptCode && <p className="actions-info">{tradeProblem(acceptCode)}</p>}
        {note}
      </div>
    );
  }

  if (phase.kind === "auction") {
    const bid = find(legal, "bid");
    return (
      <div className="actions">
        {bidBar || who}
        <p className="actions-info">
          {tileName(s, phase.auction.tile)}:{" "}
          {phase.auction.highBidder
            ? `${s.players.find((p) => p.id === phase.auction.highBidder)?.name} bid ${money(s, phase.auction.highBid)}`
            : "no bids yet"}
          . You have {money(s, me.cash)}.
        </p>
        {bid ? (
          <BidControls
            state={s}
            min={bid.min}
            max={bid.max}
            price={listPrice(s, phase.auction.tile)}
            onBid={(amount) => act({ type: "bid", amount })}
          />
        ) : null}
        <div className="actions-row">
          {has("passBid") && (
            <button type="button" className="button" onClick={() => act({ type: "passBid" })}>
              Pass
            </button>
          )}
          {manage}
        </div>
        {note}
      </div>
    );
  }

  if (phase.kind === "debt") {
    const debt = phase.debts.find((d) => d.debtor === actor) ?? phase.debts[0];
    const owed = debt ? debt.payments.reduce((n, p) => n + p.amount, 0) : 0;
    const to = debt?.payments.map((p) =>
      p.to === "bank"
        ? "the bank"
        : p.to === "pot"
          ? "the pot"
          : (s.players.find((x) => x.id === p.to)?.name ?? p.to),
    );
    return (
      <div className="actions">
        {who}
        <p className="actions-alarm">
          You owe {money(s, owed)} to {to?.join(" and ")}. You have {money(s, me.cash)}.
        </p>
        <div className="actions-row">
          <button
            type="button"
            className="button primary"
            disabled={!has("payDebt")}
            onClick={() => act({ type: "payDebt" })}
          >
            Pay {money(s, owed)}
          </button>
          {manage}
          {has("declareBankruptcy") &&
            (confirmBankrupt ? (
              <button
                type="button"
                className="button danger"
                onClick={() => act({ type: "declareBankruptcy" })}
              >
                Yes, declare bankruptcy
              </button>
            ) : (
              <button type="button" className="button" onClick={() => setConfirmBankrupt(true)}>
                Declare bankruptcy
              </button>
            ))}
        </div>
        {!has("payDebt") && (
          <p className="actions-info">
            Raise {money(s, owed - me.cash)} more by selling buildings or mortgaging, or declare
            bankruptcy.
          </p>
        )}
        {note}
      </div>
    );
  }

  if (phase.kind === "speedChoice") {
    const shortcut = find(legal, "chooseShortcut");
    const destination = find(legal, "chooseDestination");
    return (
      <div className="actions">
        {who}
        <p className="actions-info">The speed die lets you choose where to go.</p>
        <div className="actions-row wrap">
          {shortcut?.steps.map((steps, i) => (
            <button
              key={steps}
              type="button"
              className={`button${i === 0 ? " primary" : ""}`}
              onClick={() => act({ type: "chooseShortcut", steps })}
            >
              Move {steps}: {tileName(s, (me.position + steps) % s.config.map.tiles.length)}
            </button>
          ))}
          {destination?.tiles.map((tile, i) => (
            <button
              key={tile}
              type="button"
              className={`button${i === 0 ? " primary" : ""}`}
              onClick={() => act({ type: "chooseDestination", tile })}
            >
              {tileName(s, tile)}
            </button>
          ))}
        </div>
        {note}
      </div>
    );
  }

  if (phase.kind === "buyDecision") {
    const t = s.config.map.tiles[phase.tile];
    const price = t && "price" in t ? t.price : 0;
    const rent = rentSummary(s, phase.tile);
    const group = t?.kind === "property" ? estates.groupTileIndices(s.config.map, t.group) : null;
    return (
      <div className="actions">
        {who}
        {/* Phones have no deed card on the stage: the facts for the decision, compactly. */}
        <dl className="buy-facts">
          {rent && (
            <div>
              <dt>Rent</dt>
              <dd>{rent}</dd>
            </div>
          )}
          {group && (
            <div>
              <dt>Set</dt>
              <dd>
                You own {group.filter((i) => s.properties[i]?.owner === actor).length} of{" "}
                {group.length}
              </dd>
            </div>
          )}
          <div>
            <dt>Cash after</dt>
            <dd>{money(s, me.cash - price)}</dd>
          </div>
        </dl>
        <div className="actions-row">
          <button
            type="button"
            className="button primary"
            disabled={!has("buy")}
            onClick={() => act({ type: "buy" })}
          >
            {label({ type: "buy" })}
          </button>
          {has("decline") && (
            <button type="button" className="button" onClick={() => act({ type: "decline" })}>
              {label({ type: "decline" })}
            </button>
          )}
          {manage}
        </div>
        {!has("buy") && (
          <p className="actions-info">
            You need {money(s, price - me.cash)} more. Raise it in Manage, or let it go.
          </p>
        )}
        {note}
      </div>
    );
  }

  // preRoll and postRoll: roll (or roll again), or end the turn; in jail, the ways out.
  const primary: Action | null = has("roll")
    ? { type: "roll" }
    : has("endTurn")
      ? { type: "endTurn" }
      : null;
  const jailCards = legal.filter(
    (l): l is Extract<Legal, { type: "useJailCard" }> => l.type === "useJailCard",
  );
  return (
    <div className="actions">
      {who}
      {me.jail && phase.kind === "preRoll" && (
        <p className="actions-info">
          In jail: try {me.jail.turnsServed + 1} of {s.config.rules.maxJailTurns} to roll doubles.
        </p>
      )}
      <div className="actions-row">
        {primary && (
          <button type="button" className="button primary" onClick={() => act(primary)}>
            {primary.type === "roll" && phase.kind === "postRoll" ? "Roll again" : label(primary)}
          </button>
        )}
        {has("payJailFine") && (
          <button type="button" className="button" onClick={() => act({ type: "payJailFine" })}>
            {label({ type: "payJailFine" })}
          </button>
        )}
        {jailCards.map((c) => (
          <button key={c.deck} type="button" className="button" onClick={() => act(c)}>
            Use a {s.config.map.decks.find((d) => d.id === c.deck)?.name ?? ""} jail card
          </button>
        ))}
        {manage}
      </div>
      {note}
    </div>
  );
}

function BidControls({
  state,
  min,
  max,
  price,
  onBid,
}: {
  state: estates.EstatesState;
  min: number;
  max: number;
  /** The lot's list price: bids above it get a hint. */
  price: number | null;
  onBid: (n: number) => void;
}) {
  const [custom, setCustom] = useState("");
  const steps = [min, min + 10, min + 50].filter((n, i, a) => n <= max && a.indexOf(n) === i);
  const value = Number(custom);
  const customOk = Number.isInteger(value) && value >= min && value <= max;
  return (
    <div className="bid">
      <div className="actions-row">
        {steps.map((n, i) => (
          <button
            key={n}
            type="button"
            className={`button${i === 0 ? " primary" : ""}`}
            onClick={() => onBid(n)}
          >
            Bid {money(state, n)}
          </button>
        ))}
      </div>
      <details className="bid-other">
        <summary>Other amount</summary>
        <form
          className="bid-custom"
          onSubmit={(e) => {
            e.preventDefault();
            if (customOk) onBid(value);
          }}
        >
          <label>
            Other amount
            <input
              type="number"
              min={min}
              max={max}
              value={custom}
              placeholder={String(min)}
              onChange={(e) => setCustom(e.target.value)}
            />
          </label>
          <button type="submit" className="button" disabled={!customOk}>
            Bid
          </button>
        </form>
      </details>
      {price !== null && min > price && (
        <p className="bid-hint">Above list price ({money(state, price)})</p>
      )}
    </div>
  );
}

/** A lot's list price, or null for something without one. */
function listPrice(s: estates.EstatesState, tile: number): number | null {
  const t = s.config.map.tiles[tile];
  return t && estates.isBuyableTile(t) ? t.price : null;
}

function OfferSummary({
  state,
  offer,
}: {
  state: estates.EstatesState;
  offer: estates.TradeOffer;
}) {
  const from = state.players.find((p) => p.id === offer.from)?.name ?? offer.from;
  const notes = tradeNotes(state, offer.to, offer.from, offer.receive, offer.give);
  return (
    <div className="offer">
      <p>
        <b>{from}</b> {offer.counterOf === null ? "offers a trade" : "made a counter-offer"}.
      </p>
      <p>You get: {bundleText(state, offer.give)}</p>
      <p>You give: {bundleText(state, offer.receive)}</p>
      {notes.length > 0 && (
        <ul className="trade-notes">
          {notes.map((n) => (
            <li key={n.text} className={`trade-note ${n.tone}`}>
              {n.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
