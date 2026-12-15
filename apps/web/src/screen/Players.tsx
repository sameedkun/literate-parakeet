import { estates } from "@game/engine";
import { useEffect, useRef } from "react";
import { money } from "../game/format";
import type { MoneyFx, Snapshot } from "../game/store";
import { playerColor } from "./colors";
import "./players.css";

function waitingOn(snap: Snapshot): Set<string> {
  if (snap.animating) return new Set();
  return new Set(estates.pending(snap.committed)?.actors ?? []);
}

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

function notes(p: estates.PlayerState): string[] {
  const out: string[] = [];
  if (p.status === "bankrupt") return ["Out"];
  if (p.jail) out.push("In jail");
  if (p.jailCards.length)
    out.push(p.jailCards.length === 1 ? "Jail card" : `${p.jailCards.length} jail cards`);
  return out;
}

/** Desktop: one row per player in seat order. */
export function PlayerList({ snap }: { snap: Snapshot }) {
  const s = snap.display;
  const waiting = waitingOn(snap);
  return (
    <ol className="player-list" aria-label="Players">
      {s.players.map((p) => {
        const current = s.turn.player === p.id;
        const cls = [
          "player",
          current ? "current" : "",
          p.status === "bankrupt" ? "out" : "",
          snap.highlightPlayer === p.id ? "highlight" : "",
        ];
        return (
          <li
            key={p.id}
            className={cls.filter(Boolean).join(" ")}
            style={{ "--who": playerColor(s.players, p.id) } as React.CSSProperties}
          >
            <span className="player-token" aria-hidden="true">
              {p.name.slice(0, 1)}
            </span>
            <span className="player-name">
              {p.name}
              {current && <span className="visually-hidden"> (their turn)</span>}
            </span>
            <span className="player-cash num">{money(s, p.cash)}</span>
            <span className="player-worth num">Worth {money(s, estates.netWorth(s, p.id))}</span>
            <span className="player-notes">
              {notes(p).join(", ")}
              {waiting.has(p.id) && p.status === "active" && (
                <span className="deciding">Deciding</span>
              )}
            </span>
            <Deltas moneyFx={snap.money} player={p.id} state={s} />
          </li>
        );
      })}
    </ol>
  );
}

/** Phone: a strip in fixed seat order that scrolls to the current player. */
export function PlayerStrip({ snap, reducedMotion }: { snap: Snapshot; reducedMotion: boolean }) {
  const s = snap.display;
  const refs = useRef(new Map<string, HTMLLIElement>());
  const current = s.turn.player;
  useEffect(() => {
    refs.current.get(current)?.scrollIntoView({
      inline: "center",
      block: "nearest",
      behavior: reducedMotion ? "auto" : "smooth",
    });
  }, [current, reducedMotion]);
  return (
    <ol className="player-strip" aria-label="Players">
      {s.players.map((p) => (
        <li
          key={p.id}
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
          style={{ "--who": playerColor(s.players, p.id) } as React.CSSProperties}
        >
          <span className="player-token" aria-hidden="true">
            {p.name.slice(0, 1)}
          </span>
          <span className="chip-text">
            <span className="chip-name">{p.name}</span>
            <span className="chip-cash num">
              {p.status === "bankrupt" ? "Out" : money(s, p.cash)}
            </span>
          </span>
          <Deltas moneyFx={snap.money} player={p.id} state={s} />
        </li>
      ))}
    </ol>
  );
}
