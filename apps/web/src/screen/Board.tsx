import type { estates } from "@game/engine";
import type { ReactNode } from "react";
import { tileCell, tileSide } from "../debug/geometry";
import { stackTokens } from "../game/stacking";
import { money } from "../game/format";
import { playerColor } from "./colors";
import "./board.css";

interface Props {
  state: estates.EstatesState;
  currentPlayer: string | null;
  trail: { id: number; tile: number; player: string }[];
  highlightTile: number | null;
  selectedTile: number | null;
  onSelectTile: (tile: number) => void;
  children: ReactNode;
}

export function Board({
  state,
  currentPlayer,
  trail,
  highlightTile,
  selectedTile,
  onSelectTile,
  children,
}: Props) {
  const map = state.config.map;
  const n = map.tiles.length;
  const s = n / 4;
  const tracks = `1.6fr repeat(${s - 1}, 1fr) 1.6fr`;
  return (
    <div className="board-frame">
      <div
        className="board"
        style={{ gridTemplateColumns: tracks, gridTemplateRows: tracks }}
        role="group"
        aria-label={`${map.name} board`}
      >
        {map.tiles.map((tile, i) => {
          const { row, col } = tileCell(i, n);
          const side = tileSide(i, n);
          const ps = state.properties[i];
          const group =
            tile.kind === "property" ? map.groups.find((g) => g.id === tile.group) : undefined;
          const owner = ps?.owner ? state.players.find((p) => p.id === ps.owner) : undefined;
          const here = state.players
            .filter((p) => p.status === "active" && p.position === i)
            .map((p) => p.id);
          const { shown, extra } = stackTokens(here, currentPlayer);
          const trailHere = trail.filter((t) => t.tile === i).at(-1);
          const classes = ["tile", `side-${side}`, `kind-${tile.kind}`];
          if (ps?.mortgaged) classes.push("mortgaged");
          if (highlightTile === i) classes.push("highlight");
          if (selectedTile === i) classes.push("selected");
          const label = [
            tile.name,
            "price" in tile ? `price ${money(state, tile.price)}` : null,
            owner ? `owned by ${owner.name}` : null,
            ps && ps.buildings > 0
              ? ps.buildings === 5
                ? "a hotel"
                : `${ps.buildings} houses`
              : null,
            ps?.mortgaged ? "mortgaged" : null,
            here.length
              ? `here: ${here.map((id) => state.players.find((p) => p.id === id)?.name).join(", ")}`
              : null,
          ]
            .filter(Boolean)
            .join(", ");
          return (
            <button
              key={i}
              type="button"
              className={classes.join(" ")}
              style={{ gridRow: row, gridColumn: col }}
              onClick={() => onSelectTile(i)}
              aria-label={label}
            >
              {group && (
                <span className="line" style={{ background: group.color }}>
                  {ps && ps.buildings > 0 && <Stops level={ps.buildings} />}
                </span>
              )}
              <span className="tile-body">
                <span className="tile-name">{tile.name}</span>
                <span className="tile-meta num">{meta(state, tile)}</span>
              </span>
              {owner && (
                <span
                  className="owner"
                  style={{ background: playerColor(state.players, owner.id) }}
                >
                  {owner.name.slice(0, 1)}
                </span>
              )}
              {trailHere && (
                <span
                  key={trailHere.id}
                  className="trail"
                  style={{ background: playerColor(state.players, trailHere.player) }}
                />
              )}
              {(shown.length > 0 || extra > 0) && (
                <span className="tokens" data-count={Math.min(shown.length + (extra ? 1 : 0), 4)}>
                  {shown.map(({ player, index }) => (
                    <Token
                      key={player}
                      state={state}
                      id={player}
                      index={index}
                      current={player === currentPlayer}
                    />
                  ))}
                  {extra > 0 && (
                    <span
                      className="token more"
                      style={{ "--i": shown.length } as React.CSSProperties}
                    >
                      +{extra}
                    </span>
                  )}
                </span>
              )}
            </button>
          );
        })}
        <div className="stage-area" style={{ gridRow: `2 / ${s + 1}`, gridColumn: `2 / ${s + 1}` }}>
          {children}
        </div>
      </div>
    </div>
  );
}

function meta(state: estates.EstatesState, tile: estates.TileDef): string {
  if ("price" in tile) return money(state, tile.price);
  if (tile.kind === "tax") return money(state, tile.amount);
  return "";
}

/** Houses are stops on the line; a hotel is a station. */
function Stops({ level }: { level: number }) {
  if (level === 5)
    return (
      <span className="stops">
        <span className="station" />
      </span>
    );
  return (
    <span className="stops">
      {Array.from({ length: level }, (_, i) => (
        <span key={i} className="stop" />
      ))}
    </span>
  );
}

function Token({
  state,
  id,
  index,
  current,
}: {
  state: estates.EstatesState;
  id: string;
  index: number;
  current: boolean;
}) {
  const p = state.players.find((x) => x.id === id);
  if (!p) return null;
  return (
    <span
      className={`token${current ? " current" : ""}${p.jail ? " jailed" : ""}`}
      style={{ background: playerColor(state.players, id), "--i": index } as React.CSSProperties}
      aria-hidden="true"
    >
      {p.name.slice(0, 1)}
    </span>
  );
}
