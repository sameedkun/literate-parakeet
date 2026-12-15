import { estates } from "@game/engine";
import { playerColor } from "./colors";
import type { Frame } from "./timeline";

function Json({ value }: { value: unknown }) {
  return <pre className="json">{JSON.stringify(value, null, 1)}</pre>;
}

export function SidePanel({ frame }: { frame: Frame }) {
  const s = frame.state;
  const map = s.config.map;
  const pending = estates.pending(s);
  return (
    <aside className="side">
      <section>
        <h2>Players</h2>
        <table className="players">
          <thead>
            <tr>
              <th />
              <th>Player</th>
              <th>Cash</th>
              <th>Net worth</th>
              <th>Tile</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            {s.players.map((p) => (
              <tr
                key={p.id}
                className={
                  p.status === "bankrupt" ? "out" : s.turn.player === p.id ? "current" : ""
                }
              >
                <td>
                  <span className="swatch" style={{ background: playerColor(s.players, p.id) }} />
                </td>
                <td>{p.name}</td>
                <td className="num">{p.cash}</td>
                <td className="num">{estates.netWorth(s, p.id)}</td>
                <td className="num" title={map.tiles[p.position]?.name}>
                  {p.position}
                </td>
                <td>
                  {[
                    p.status === "bankrupt" ? "bankrupt" : null,
                    p.jail ? `jail (${p.jail.turnsServed})` : null,
                    p.jailCards.length ? `${p.jailCards.length} jail card` : null,
                    pending?.actors.includes(p.id) ? "⏳" : null,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>Turn</h2>
        <p>
          Round {s.round} · {s.turn.player}'s turn · phase <b>{s.turn.phase.kind}</b>
          {s.turn.rollAgain ? " · rolls again" : ""}
          {s.turn.lastRoll
            ? ` · last roll ${s.turn.lastRoll.dice.join("+")}${s.turn.lastRoll.speed !== undefined ? ` (${s.turn.lastRoll.speed})` : ""}`
            : ""}
        </p>
        <p>
          Bank: {s.bank.houses ?? "∞"} houses, {s.bank.hotels ?? "∞"} hotels · pot {s.pot}
          {s.deferredLots.length > 0 ? ` · deferred lots ${s.deferredLots.join(", ")}` : ""}
        </p>
        {s.turn.phase.kind !== "preRoll" && s.turn.phase.kind !== "postRoll" && (
          <Json value={s.turn.phase} />
        )}
        {s.trades.length > 0 && (
          <>
            <h3>Open trades</h3>
            <Json value={s.trades.map(({ snapshot: _snapshot, ...t }) => t)} />
          </>
        )}
        {s.result && (
          <p className="result">
            Game over ({s.result.reason}). Winner: {s.result.winners.join(", ")}. Ranking:{" "}
            {s.result.ranking.join(" > ")}
          </p>
        )}
      </section>

      <section>
        <h2>This step</h2>
        {frame.entry ? (
          <p>
            <b>{frame.entry.actor}</b>: <code>{JSON.stringify(frame.entry.action)}</code>
          </p>
        ) : (
          <p>Starting position.</p>
        )}
        <p className={frame.violations.length ? "bad" : "good"}>
          {frame.violations.length
            ? `Invariants violated: ${frame.violations.join("; ")}`
            : "Invariants: OK"}
        </p>
        <ul className="events">
          {frame.events.map((e, i) => (
            <li key={i}>
              <code>{describeEvent(e)}</code>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}

function describeEvent(e: estates.EstatesEvent): string {
  switch (e.type) {
    case "transfer":
      return `💰 ${e.from} → ${e.to}: ${e.amount} (${e.reason})`;
    case "moved":
      return `🚶 ${e.player} ${e.from} → ${e.to} (${e.via}${e.passedGo ? ", passed Start" : ""})`;
    case "diceRolled":
      return `🎲 ${e.player} rolled ${e.roll.dice.join("+")}${e.roll.speed !== undefined ? ` + ${e.roll.speed}` : ""}${e.doubles ? " (doubles)" : ""}`;
    case "cardDrawn":
      return `🃏 ${e.player}: “${e.text}”`;
    default: {
      const { type, ...rest } = e;
      return `${type} ${JSON.stringify(rest)}`;
    }
  }
}
