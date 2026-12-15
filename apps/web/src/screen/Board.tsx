import type { estates } from "@game/engine";
import { Hotel, House, Lock } from "lucide-react";
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { tileCell, tileSide } from "../debug/geometry";
import { fitName, type NameFit } from "../game/fit";
import { money } from "../game/format";
import { stackTokens } from "../game/stacking";
import { PIECE_NAMES, PieceIcon } from "./art/Pieces";
import { TileIcon } from "./art/TileIcon";
import { inkOn, mapTheme, playerColor, playerPiece } from "./theme";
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

/** Readable minimum and largest size for tile names (px). */
const NAME_MIN = 10.5;
const NAME_MAX = 15;

/**
 * Measures every tile's name box and picks the full name or the short name at the largest size
 * that fits in two lines without breaking a word. Runs again when the board is resized or the
 * fonts finish loading.
 */
function useNameFits(
  board: React.RefObject<HTMLDivElement | null>,
  mapId: string,
): (NameFit | null)[] {
  const [fits, setFits] = useState<(NameFit | null)[]>([]);
  useLayoutEffect(() => {
    const el = board.current;
    if (!el) return;
    const canvas = document.createElement("canvas").getContext("2d");
    const measureAll = () => {
      if (!canvas) return;
      const next = [...el.querySelectorAll<HTMLElement>("[data-name-box]")].map((box) => {
        // Each tile in its own font: corners use the display face.
        const name = box.querySelector<HTMLElement>(".tile-name");
        if (!name) return null;
        const cs = getComputedStyle(name);
        const measure = (text: string, size: number) => {
          canvas.font = `${cs.fontWeight} ${size}px ${cs.fontFamily}`;
          return canvas.measureText(text).width;
        };
        // Half a pixel of margin against rounding between canvas and layout.
        const width = box.clientWidth - 0.5;
        const height = box.clientHeight;
        if (width < 20 || height < NAME_MIN * 1.1) return null;
        return fitName(
          box.dataset.name ?? "",
          box.dataset.short || undefined,
          { width, height },
          measure,
          {
            min: NAME_MIN,
            max: NAME_MAX,
            lineHeight: 1.1,
            maxLines: 2,
          },
        );
      });
      setFits((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    // The observer reports the board once straight away, then on every resize.
    const ro = new ResizeObserver(measureAll);
    ro.observe(el);
    let live = true;
    // Fonts load when first used, so measure again whenever a font finishes loading.
    void document.fonts?.ready.then(() => live && measureAll());
    document.fonts?.addEventListener("loadingdone", measureAll);
    return () => {
      live = false;
      ro.disconnect();
      document.fonts?.removeEventListener("loadingdone", measureAll);
    };
  }, [board, mapId]);
  return fits;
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
  const side = n / 4;
  // Corner columns are narrower than corner rows: the top and bottom rows get the width, and
  // their tiles keep enough depth for two lines.
  const columns = `1.1fr repeat(${side - 1}, 1fr) 1.1fr`;
  const rows = `1.35fr repeat(${side - 1}, 1fr) 1.35fr`;
  const theme = mapTheme(map.id);
  const boardRef = useRef<HTMLDivElement>(null);
  const fits = useNameFits(boardRef, map.id);
  return (
    <div
      className={`board-frame${theme.frame ? " framed" : ""}`}
      style={{ ...(theme.frame ? { "--frame": theme.frame } : {}), ...theme.vars } as CSSProperties}
    >
      <div
        ref={boardRef}
        className="board"
        style={{ gridTemplateColumns: columns, gridTemplateRows: rows }}
        role="group"
        aria-label={`${map.name} board`}
      >
        {map.tiles.map((tile, i) => (
          <Tile
            key={i}
            state={state}
            index={i}
            fit={fits[i] ?? null}
            currentPlayer={currentPlayer}
            trail={trail}
            highlight={highlightTile === i}
            selected={selectedTile === i}
            onSelect={onSelectTile}
          />
        ))}
        <div
          className="centre"
          style={{ gridRow: `2 / ${side + 1}`, gridColumn: `2 / ${side + 1}` }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

function Tile({
  state,
  index,
  fit,
  currentPlayer,
  trail,
  highlight,
  selected,
  onSelect,
}: {
  state: estates.EstatesState;
  index: number;
  fit: NameFit | null;
  currentPlayer: string | null;
  trail: { id: number; tile: number; player: string }[];
  highlight: boolean;
  selected: boolean;
  onSelect: (tile: number) => void;
}) {
  const map = state.config.map;
  const n = map.tiles.length;
  const tile = map.tiles[index];
  if (!tile) return null;
  const { row, col } = tileCell(index, n);
  const side = tileSide(index, n);
  const ps = state.properties[index];
  const group = tile.kind === "property" ? map.groups.find((g) => g.id === tile.group) : undefined;
  const owner = ps?.owner ? state.players.find((p) => p.id === ps.owner) : undefined;
  const jailed =
    tile.kind === "jail"
      ? state.players.filter((p) => p.status === "active" && p.jail && p.position === index)
      : [];
  const visitors = state.players
    .filter((p) => p.status === "active" && p.position === index && !p.jail)
    .map((p) => p.id);
  const { shown, extra } = stackTokens(visitors, currentPlayer);
  const price =
    "price" in tile
      ? money(state, tile.price)
      : tile.kind === "tax"
        ? money(state, tile.amount)
        : null;
  const trailHere = trail.filter((t) => t.tile === index).at(-1);
  const named = (id: string) => state.players.find((p) => p.id === id)?.name ?? id;
  const classes = ["tile", `side-${side}`, `kind-${tile.kind}`, fit ? "named" : "unnamed"];
  if (ps?.mortgaged) classes.push("mortgaged");
  if (highlight) classes.push("highlight");
  if (selected) classes.push("selected");
  const label = [
    tile.name,
    price,
    owner ? `owned by ${owner.name}` : null,
    ps && ps.buildings > 0
      ? ps.buildings === 5
        ? "a hotel"
        : `${ps.buildings} ${ps.buildings === 1 ? "house" : "houses"}`
      : null,
    ps?.mortgaged ? "mortgaged" : null,
    visitors.length ? `here: ${visitors.map(named).join(", ")}` : null,
    jailed.length ? `in jail: ${jailed.map((p) => p.name).join(", ")}` : null,
  ]
    .filter(Boolean)
    .join(", ");
  const ownerFlag = owner && (
    <span
      className="owner-flag"
      style={{ "--owner": playerColor(state.players, owner.id) } as CSSProperties}
    >
      <PieceIcon
        piece={playerPiece(state.players, owner.id)}
        color={inkOn(playerColor(state.players, owner.id))}
        label=""
        decorative
      />
    </span>
  );
  return (
    <button
      type="button"
      className={classes.join(" ")}
      style={
        { gridRow: row, gridColumn: col, "--group": group?.color ?? "transparent" } as CSSProperties
      }
      onClick={() => onSelect(index)}
      aria-label={label}
    >
      {group && (
        <span className="band">
          {ps && ps.buildings > 0 && (
            <span className="buildings">
              {ps.buildings === 5 ? (
                <Hotel className="hotel" aria-hidden="true" />
              ) : (
                Array.from({ length: ps.buildings }, (_, k) => (
                  <House key={k} className="house" aria-hidden="true" />
                ))
              )}
            </span>
          )}
        </span>
      )}
      <span className="body">
        <span className="label">
          <TileIcon map={map} index={index} className="tile-icon" />
          <span className="label-text">
            <span
              className="name-box"
              data-name-box=""
              data-name={tile.name}
              data-short={tile.shortName ?? ""}
            >
              {fit && (
                <span
                  className="tile-name"
                  style={{ fontSize: `${fit.size}px` }}
                  aria-hidden="true"
                >
                  {fit.short && tile.shortName ? tile.shortName : tile.name}
                </span>
              )}
              {!fit && <span className="tile-name probe" aria-hidden="true" />}
            </span>
            {(price || owner) && (
              <span className="price-row">
                {ps?.mortgaged ? (
                  <span className="stamp">Mortgaged</span>
                ) : (
                  price && fit && <span className="tile-price num">{price}</span>
                )}
                {ownerFlag}
              </span>
            )}
          </span>
        </span>
        <span className="lane" data-count={Math.min(shown.length + (extra ? 1 : 0), 4)}>
          {shown.map(({ player, index: k }) => (
            <span key={player} className="token-slot" style={{ "--i": k } as CSSProperties}>
              <PieceIcon
                piece={playerPiece(state.players, player)}
                color={playerColor(state.players, player)}
                label={`${named(player)}'s ${PIECE_NAMES[playerPiece(state.players, player)]}`}
                className={`token${player === currentPlayer ? " current" : ""}`}
              />
            </span>
          ))}
          {extra > 0 && (
            <span className="token-slot more" style={{ "--i": shown.length } as CSSProperties}>
              +{extra}
            </span>
          )}
        </span>
      </span>
      {tile.kind === "jail" && (
        <span className="cell">
          <Lock className="cell-icon" aria-hidden="true" />
          {jailed.slice(0, 3).map((p) => (
            <PieceIcon
              key={p.id}
              piece={playerPiece(state.players, p.id)}
              color={playerColor(state.players, p.id)}
              label={`${p.name}'s ${PIECE_NAMES[playerPiece(state.players, p.id)]}, in jail`}
              className={`token${p.id === currentPlayer ? " current" : ""}`}
            />
          ))}
          {jailed.length > 3 && (
            <span className="token-slot more cell-more">+{jailed.length - 3}</span>
          )}
        </span>
      )}
      {trailHere && (
        <span
          key={trailHere.id}
          className="trail"
          style={{ background: playerColor(state.players, trailHere.player) }}
        />
      )}
    </button>
  );
}
