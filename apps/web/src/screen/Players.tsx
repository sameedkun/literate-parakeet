import { estates } from "@game/engine";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { money } from "../game/format";
import { playerStatus, waitingOn } from "../game/status";
import type { MoneyFx, Snapshot } from "../game/store";
import { PIECE_NAMES, PieceIcon } from "./art/Pieces";
import { playerColor, playerPiece } from "./theme";
import "./players.css";

function Deltas({
  moneyFx,
  player,
  state,
}: {
  moneyFx: MoneyFx[];
  player: string;
  state: estates.EstatesState;
}) {
  return (
    <span className="deltas" aria-hidden="true">
      {moneyFx
        .filter((m) => m.to === player || m.from === player)
        .map((m) => (
          <span key={m.id} className={`delta ${m.to === player ? "in" : "out"}`}>
            {m.to === player ? "+" : "−"}
            {money(state, m.amount)}
          </span>
        ))}
    </span>
  );
}

function Piece({ state, id }: { state: estates.EstatesState; id: string }) {
  const name = state.players.find((p) => p.id === id)?.name ?? id;
  return (
    <PieceIcon
      piece={playerPiece(state.players, id)}
      color={playerColor(state.players, id)}
      label={`${name}'s ${PIECE_NAMES[playerPiece(state.players, id)]}`}
    />
  );
}

/** Next to a player's name: online games show the connection and the clock there. */
type Badge = (playerId: string) => ReactNode;

/** Desktop: one row per player in seat order. */
/** A button over a player's card or chip that opens "Who owns what" at that player. */
function OpenButton({ name, onOpen }: { name: string; onOpen: () => void }) {
  return (
    <button type="button" className="player-open" onClick={onOpen}>
      <span className="visually-hidden">{name}: who owns what</span>
    </button>
  );
}

export function PlayerList({
  snap,
  badge,
  onOpen,
}: {
  snap: Snapshot;
  badge?: Badge | undefined;
  onOpen?: (playerId: string) => void;
}) {
  const s = snap.display;
  const waiting = waitingOn(snap.committed, snap.animating);
  return (
    <ol className="player-list" aria-label="Players">
      {s.players.map((p) => {
        const current = s.turn.player === p.id;
        const status = playerStatus(s, p.id, waiting.has(p.id));
        const owned = Object.values(s.properties).filter((ps) => ps.owner === p.id).length;
        const cls = ["player", current ? "current" : "", p.status === "bankrupt" ? "out" : ""];
        return (
          <li
            key={p.id}
            data-player={p.id}
            className={cls.filter(Boolean).join(" ")}
            style={{ "--who": playerColor(s.players, p.id) } as CSSProperties}
          >
            <span className="player-piece">
              <Piece state={s} id={p.id} />
            </span>
            <span className="player-name">
              {p.name}
              {current && <span className="visually-hidden"> (their turn)</span>}
            </span>
            <span className="player-cash num">{money(s, p.cash)}</span>
            <span className="player-sub num">
              {owned} {owned === 1 ? "property" : "properties"}, worth{" "}
              {money(s, estates.netWorth(s, p.id))}
              {p.jailCards.length > 0 &&
                `, ${p.jailCards.length === 1 ? "a jail card" : `${p.jailCards.length} jail cards`}`}
            </span>
            {status && <span className="status-pill player-status">{status}</span>}
            {badge?.(p.id)}
            <Deltas moneyFx={snap.money} player={p.id} state={s} />
            {onOpen && <OpenButton name={p.name} onOpen={() => onOpen(p.id)} />}
          </li>
        );
      })}
    </ol>
  );
}

/** Phone: a strip in fixed seat order that scrolls to the current player. */
export function PlayerStrip({
  snap,
  reducedMotion,
  badge,
  onOpen,
}: {
  snap: Snapshot;
  reducedMotion: boolean;
  badge?: Badge | undefined;
  onOpen?: (playerId: string) => void;
}) {
  const s = snap.display;
  const refs = useRef(new Map<string, HTMLLIElement>());
  const listRef = useRef<HTMLOListElement>(null);
  const current = s.turn.player;
  const waiting = waitingOn(snap.committed, snap.animating);
  // Fade the edge on a side with more players past it, so the row reads as scrollable.
  const [more, setMore] = useState({ left: false, right: false });
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const update = () => {
      const left = el.scrollLeft > 2;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      setMore((m) => (m.left === left && m.right === right ? m : { left, right }));
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      ro.disconnect();
    };
  }, [s.players.length]);
  useEffect(() => {
    refs.current.get(current)?.scrollIntoView({
      inline: "center",
      block: "nearest",
      behavior: reducedMotion ? "auto" : "smooth",
    });
  }, [current, reducedMotion]);
  return (
    <ol
      ref={listRef}
      className={[
        "player-strip",
        s.players.length >= 5 ? "compact" : "",
        more.left ? "more-left" : "",
        more.right ? "more-right" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      aria-label="Players"
    >
      {s.players.map((p) => {
        const status = playerStatus(s, p.id, waiting.has(p.id));
        return (
          <li
            key={p.id}
            data-player={p.id}
            ref={(el) => {
              if (el) refs.current.set(p.id, el);
              else refs.current.delete(p.id);
            }}
            className={[
              "chip",
              current === p.id ? "current" : "",
              p.status === "bankrupt" ? "out" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            style={{ "--who": playerColor(s.players, p.id) } as CSSProperties}
          >
            <Piece state={s} id={p.id} />
            <span className="chip-text">
              <span className="chip-name">{p.name}</span>
              <span className="chip-cash num">
                {p.status === "bankrupt" ? "Bankrupt" : money(s, p.cash)}
              </span>
              {/* No net worth here: it would make chips too wide to read whole on a phone; the
                  cards on larger screens and "Who owns what" show it. */}
              {status && status !== "Bankrupt" && <span className="chip-status">{status}</span>}
              {badge?.(p.id)}
            </span>
            <Deltas moneyFx={snap.money} player={p.id} state={s} />
            {onOpen && <OpenButton name={p.name} onOpen={() => onOpen(p.id)} />}
          </li>
        );
      })}
    </ol>
  );
}
