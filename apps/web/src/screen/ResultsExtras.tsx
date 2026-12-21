import type { estates } from "@game/engine";
import type { CSSProperties } from "react";
import { money } from "../game/format";
import type { Award, WorthSeries } from "../game/insights";
import { playerColor } from "./theme";

const W = 600;
const H = 230;
const PAD = { l: 64, r: 12, t: 10, b: 28 };

/** A readable top of the y axis: 1, 2 or 5 times a power of ten. */
function niceMax(v: number): number {
  if (v <= 0) return 100;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 5, 10]) if (v <= m * p) return m * p;
  return 10 * p;
}

/** Net worth of every player at the end of each round. A line chart in the players' colours. */
export function WorthChart({
  state,
  rounds,
  series,
  note,
}: {
  state: estates.EstatesState;
  rounds: number[];
  series: WorthSeries[];
  /** Shown under the chart, e.g. that it only covers the rounds this screen saw. */
  note?: string;
}) {
  if (rounds.length < 2) return null;
  const top = niceMax(Math.max(...series.flatMap((s) => s.points)));
  const first = rounds[0] ?? 1;
  const last = rounds[rounds.length - 1] ?? first;
  const x = (round: number) =>
    PAD.l + ((round - first) / Math.max(1, last - first)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - Math.max(0, v) / top) * (H - PAD.t - PAD.b);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * top);
  const xTicks = [first, ...(last - first > 1 ? [Math.round((first + last) / 2)] : []), last];
  const leader = [...series].sort((a, b) => (b.points.at(-1) ?? 0) - (a.points.at(-1) ?? 0))[0];
  return (
    <section className="worth-chart" aria-labelledby="worth-h">
      <h3 id="worth-h">Net worth by round</h3>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Net worth of each player from round ${first} to round ${last}.${
          leader
            ? ` ${leader.name} ended highest at ${money(state, leader.points.at(-1) ?? 0)}.`
            : ""
        }`}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid" x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} />
            <text className="axis" x={PAD.l - 6} y={y(t) + 4} textAnchor="end">
              {money(state, t)}
            </text>
          </g>
        ))}
        {xTicks.map((r, i) => (
          <text
            key={r}
            className="axis"
            x={x(r)}
            y={H - 8}
            textAnchor={i === 0 ? "start" : i === xTicks.length - 1 ? "end" : "middle"}
          >
            Round {r}
          </text>
        ))}
        {series.map((s) => {
          const color = playerColor(state.players, s.id);
          const pts = s.points.map((v, i) => [x(rounds[i] ?? first), y(v)] as const);
          return (
            <g key={s.id}>
              <polyline
                className="line"
                stroke={color}
                points={pts.map((p) => p.join(",")).join(" ")}
              />
              {pts.at(-1) && (
                <circle
                  className="dot"
                  fill={color}
                  r={5}
                  cx={pts.at(-1)?.[0]}
                  cy={pts.at(-1)?.[1]}
                />
              )}
            </g>
          );
        })}
      </svg>
      <ul className="worth-legend">
        {series.map((s) => (
          <li key={s.id} style={{ "--who": playerColor(state.players, s.id) } as CSSProperties}>
            <i aria-hidden="true" />
            {s.name}
          </li>
        ))}
      </ul>
      {note && <p className="worth-note">{note}</p>}
    </section>
  );
}

function awardDetail(state: estates.EstatesState, a: Award): string {
  switch (a.unit) {
    case "lots":
      return `${a.value} ${a.value === 1 ? "lot" : "lots"}`;
    case "money":
      return money(state, a.value);
    case "turns":
      return `${a.value} ${a.value === 1 ? "turn" : "turns"}`;
    case "doubles":
      return `${a.value} doubles`;
    case "trades":
      return `${a.value} ${a.value === 1 ? "trade" : "trades"}`;
  }
}

/** Fun awards for the end of a game. */
export function Awards({ state, awards }: { state: estates.EstatesState; awards: Award[] }) {
  if (awards.length === 0) return null;
  const name = (id: string) => state.players.find((p) => p.id === id)?.name ?? id;
  return (
    <section className="awards" aria-labelledby="awards-h">
      <h3 id="awards-h">Awards</h3>
      <ul>
        {awards.map((a) => (
          <li
            key={a.id}
            style={{ "--who": playerColor(state.players, a.winners[0]) } as CSSProperties}
          >
            <span className="award-title">{a.title}</span>
            <span>{a.winners.map(name).join(" and ")}</span>
            <span className="award-detail num">{awardDetail(state, a)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
