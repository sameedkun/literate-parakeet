import type { estates } from "@game/engine";
import { playerColor } from "./colors";
import { tileCell, tileSide } from "./geometry";

interface Props {
  state: estates.EstatesState;
  /** Tiles touched by the current step's events (highlighted). */
  highlight: Set<number>;
  children?: React.ReactNode;
}

function money(map: estates.MapDefinition, amount: number): string {
  return map.currency.position === "prefix"
    ? `${map.currency.symbol}${amount}`
    : `${amount}${map.currency.symbol}`;
}

const KIND_LABEL: Record<string, string> = {
  go: "→",
  card: "?",
  tax: "Tax",
  jail: "Jail",
  goToJail: "Go to jail",
  freeParking: "P",
  transit: "Transit",
  utility: "Utility",
};

export function Board({ state, highlight, children }: Props) {
  const map = state.config.map;
  const n = map.tiles.length;
  const side = n / 4 + 1;
  return (
    <div
      className="board"
      style={{
        gridTemplateColumns: `repeat(${side}, 1fr)`,
        gridTemplateRows: `repeat(${side}, 1fr)`,
      }}
    >
      {map.tiles.map((tile, i) => {
        const { row, col } = tileCell(i, n);
        const ps = state.properties[i];
        const group =
          tile.kind === "property" ? map.groups.find((g) => g.id === tile.group) : undefined;
        const here = state.players.filter((p) => p.status === "active" && p.position === i);
        const ownerColor = ps?.owner ? playerColor(state.players, ps.owner) : undefined;
        const classes = ["tile", `side-${tileSide(i, n)}`];
        if (ps?.mortgaged) classes.push("mortgaged");
        if (highlight.has(i)) classes.push("highlight");
        return (
          <div
            key={i}
            className={classes.join(" ")}
            style={{ gridRow: row, gridColumn: col, outlineColor: ownerColor }}
            title={`${i}: ${tile.name}${ps?.owner ? ` — owned by ${ps.owner}` : ""}${ps?.mortgaged ? " (mortgaged)" : ""}`}
          >
            {group && <div className="band" style={{ background: group.color }} />}
            <div className="tile-name">{tile.name}</div>
            <div className="tile-meta">
              {"price" in tile
                ? money(map, tile.price)
                : tile.kind === "tax"
                  ? money(map, tile.amount)
                  : KIND_LABEL[tile.kind]}
            </div>
            {ps && ps.buildings > 0 && (
              <div className="buildings">
                {ps.buildings === 5 ? "🏨" : "🏠".repeat(ps.buildings)}
              </div>
            )}
            {ps?.owner && (
              <div
                className="owner-dot"
                style={{ background: ownerColor }}
                title={`Owner: ${ps.owner}`}
              />
            )}
            <div className="tokens">
              {here.map((p) => (
                <span
                  key={p.id}
                  className={`token${p.jail ? " jailed" : ""}`}
                  style={{ background: playerColor(state.players, p.id) }}
                  title={`${p.name}${p.jail ? " (in jail)" : ""}`}
                >
                  {p.id.replace("p", "")}
                </span>
              ))}
            </div>
          </div>
        );
      })}
      <div className="board-center" style={{ gridRow: `2 / ${side}`, gridColumn: `2 / ${side}` }}>
        {children}
      </div>
    </div>
  );
}
