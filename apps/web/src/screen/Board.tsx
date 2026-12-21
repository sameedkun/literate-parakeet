import type { estates } from "@game/engine";
import { Hotel, House, Lock } from "lucide-react";
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { tileCell, tileSide } from "../debug/geometry";
import { fitGroup } from "../game/fit";
import { tileLabel } from "../game/labels";
import { money } from "../game/format";
import { stackTokens } from "../game/stacking";
import { PIECE_NAMES, PieceIcon } from "./art/Pieces";
import { TileIcon } from "./art/TileIcon";
import { useColorMode } from "../app/theme-mode";
import { useBoardZoom } from "./zoom";
import { bandColor, inkOn, mapTheme, mapThemeVars, playerColor, playerPiece } from "./theme";
import "./board.css";

interface Props {
  state: estates.EstatesState;
  currentPlayer: string | null;
  trail: { id: number; tile: number; player: string }[];
  highlightTile: number | null;
  /** Where a speed-die choice can take the player (proposal 0002 §2, speedChoice). */
  reachable?: number[];
  selectedTile: number | null;
  onSelectTile: (tile: number) => void;
  children: ReactNode;
}

/** Readable minimum and largest size for tile names (px). */
const NAME_MIN = 10.5;
const NAME_MAX = 15;

/** Boards narrower than this show no names (phones: the route cards show them). */
const COMPACT_BELOW = 600;

export interface TileText {
  short: boolean;
  size: number;
  /** Doesn't fit even at the minimum: shown anyway, and the layout check fails. */
  overflow: boolean;
}

/**
 * Picks one name size per side of the board (top, bottom, left, right): the largest at which
 * every tile on that side fits in two lines without breaking a word, using short names where
 * needed. Corners each get their own size, so neighbouring tiles never differ. Returns null on
 * compact (phone) boards, which show no names. Runs again on resize and when fonts load.
 */
function useTileText(
  board: React.RefObject<HTMLDivElement | null>,
  mapId: string,
): (TileText | null)[] | null {
  const [texts, setTexts] = useState<(TileText | null)[] | null>(null);
  useLayoutEffect(() => {
    const el = board.current;
    if (!el) return;
    const canvas = document.createElement("canvas").getContext("2d");
    const measureAll = () => {
      if (!canvas) return;
      if (el.clientWidth < COMPACT_BELOW) {
        setTexts(null);
        return;
      }
      const items = [...el.querySelectorAll<HTMLElement>("[data-name-box]")].map((box) => {
        const name = box.querySelector<HTMLElement>(".tile-name");
        const cs = getComputedStyle(name ?? box);
        const measure = (text: string, size: number) => {
          canvas.font = `${cs.fontWeight} ${size}px ${cs.fontFamily}`;
          return canvas.measureText(text).width;
        };
        return {
          index: Number(box.dataset.index),
          side: box.dataset.side ?? "",
          item: {
            name: box.dataset.name ?? "",
            shortName: box.dataset.short || undefined,
            // Half a pixel of margin against rounding between canvas and layout.
            box: { width: box.clientWidth - 0.5, height: box.clientHeight },
            measure,
          },
        };
      });
      const groups = new Map<string, typeof items>();
      for (const it of items) {
        const key = it.side === "corner" ? `corner-${it.index}` : it.side;
        groups.set(key, [...(groups.get(key) ?? []), it]);
      }
      const next: (TileText | null)[] = items.map(() => null);
      const opts = { min: NAME_MIN, max: NAME_MAX, lineHeight: 1.1, maxLines: 2 };
      for (const group of groups.values()) {
        const fit = fitGroup(
          group.map((g) => g.item),
          opts,
        );
        group.forEach((g, k) => {
          next[g.index] = {
            short: fit.short[k] ?? false,
            size: fit.size,
            overflow: fit.overflow[k] ?? false,
          };
        });
      }
      setTexts((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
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
  return texts;
}

export function Board({
  state,
  currentPlayer,
  trail,
  highlightTile,
  reachable = [],
  selectedTile,
  onSelectTile,
  children,
}: Props) {
  const map = state.config.map;
  const n = map.tiles.length;
  const side = n / 4;
  // Corner columns are narrower than corner rows: the top and bottom rows get the width, and
  // their tiles keep enough depth for two lines.
  // Phone boards resize the corners (board.css, --corner-col and --corner-row) so labels fit.
  const columns = `var(--corner-col, 1.1fr) repeat(${side - 1}, 1fr) var(--corner-col, 1.1fr)`;
  const rows = `var(--corner-row, 1.35fr) repeat(${side - 1}, 1fr) var(--corner-row, 1.35fr)`;
  const theme = mapTheme(map.id);
  const mode = useColorMode();
  const boardRef = useRef<HTMLDivElement>(null);
  const texts = useTileText(boardRef, map.id);
  const zoomRef = useRef<HTMLDivElement>(null);
  const { view, reset } = useBoardZoom(zoomRef);
  const zoomed = view.scale > 1;
  return (
    <div ref={zoomRef} className={`board-zoom${zoomed ? " zoomed" : ""}`}>
      <div
        className={`board-frame${theme.frame ? " framed" : ""}`}
        style={
          {
            ...(theme.frame ? { "--frame": theme.frame } : {}),
            ...mapThemeVars(theme, mode),
            ...(zoomed
              ? { transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }
              : {}),
          } as CSSProperties
        }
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
              text={texts ? (texts[i] ?? null) : null}
              compact={texts === null}
              currentPlayer={currentPlayer}
              trail={trail}
              highlight={highlightTile === i}
              reachable={reachable.includes(i)}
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
      {zoomed && (
        <button type="button" className="button small zoom-reset" onClick={reset}>
          Zoom out
        </button>
      )}
    </div>
  );
}

function Tile({
  state,
  index,
  text,
  compact,
  currentPlayer,
  trail,
  highlight,
  reachable,
  selected,
  onSelect,
}: {
  state: estates.EstatesState;
  index: number;
  text: TileText | null;
  compact: boolean;
  currentPlayer: string | null;
  trail: { id: number; tile: number; player: string }[];
  highlight: boolean;
  reachable: boolean;
  selected: boolean;
  onSelect: (tile: number) => void;
}) {
  const mode = useColorMode();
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
  const ownerColor = owner ? playerColor(state.players, owner.id) : null;
  const shortLabel = tileLabel(tile);
  const classes = ["tile", `side-${side}`, `kind-${tile.kind}`, compact ? "unnamed" : "named"];
  if (owner) classes.push("owned");
  if (text?.overflow) classes.push("name-overflow");
  if (ps?.mortgaged) classes.push("mortgaged");
  if (highlight) classes.push("highlight");
  if (reachable) classes.push("reachable");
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
  const ownerFlag = owner && ownerColor && (
    <span className={compact ? "owner-flag owner-pin" : "owner-flag"}>
      <PieceIcon
        piece={playerPiece(state.players, owner.id)}
        color={inkOn(ownerColor)}
        label=""
        decorative
      />
    </span>
  );
  // Phone tiles, and the left and right columns of larger boards (where the band is too narrow
  // for building icons): a chip with a house icon and the count, or an H for a hotel.
  const sideColumn = side === "left" || side === "right";
  const buildChip = ps && ps.buildings > 0 && (
    <span
      className={`buildings build-chip${ps.buildings === 5 ? " hotel-chip" : ""}`}
      aria-hidden="true"
    >
      {ps.buildings === 5 ? (
        "H"
      ) : (
        <>
          <House className="house" viewBox="2 1.5 20 20" aria-hidden="true" />
          <span className="build-count">{ps.buildings}</span>
        </>
      )}
    </span>
  );
  return (
    <button
      type="button"
      className={classes.join(" ")}
      style={
        {
          gridRow: row,
          gridColumn: col,
          "--group": group ? bandColor(group.color, mode) : "transparent",
          ...(ownerColor ? { "--owner": ownerColor } : {}),
        } as CSSProperties
      }
      onClick={() => onSelect(index)}
      aria-label={label}
      data-tile={index}
    >
      {group && (
        <span className="band">
          {!compact && !sideColumn && ps && ps.buildings > 0 && (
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
              data-index={index}
              data-side={side}
            >
              {/* Never empty on a named board: at worst the short name at the minimum size. */}
              {text ? (
                <span
                  className="tile-name"
                  style={{ fontSize: `${text.size}px` }}
                  aria-hidden="true"
                >
                  {text.short && tile.shortName ? tile.shortName : tile.name}
                </span>
              ) : (
                <>
                  <span className="tile-name probe" aria-hidden="true" />
                  <span
                    className="tile-label"
                    style={{ "--len": Math.max(2, [...shortLabel].length) } as CSSProperties}
                    aria-hidden="true"
                  >
                    {shortLabel}
                  </span>
                </>
              )}
            </span>
            {(price || owner) && (
              <span className="price-row">
                {ps?.mortgaged ? (
                  <span className="stamp">Mortgaged</span>
                ) : (
                  price && <span className="tile-price num">{price}</span>
                )}
                {!compact && ownerFlag}
                {!compact && sideColumn && buildChip}
              </span>
            )}
          </span>
        </span>
        {side !== "corner" && (
          <span className="status">
            {/* Phone boards: the owner's piece at one end, buildings or a mortgage badge at the
                other; the lane below is for pieces only. */}
            {compact && ownerFlag}
            <span className="status-gap" />
            {compact && buildChip}
            {compact && ps?.mortgaged && (
              <span className="mortgage-badge" aria-hidden="true">
                M
              </span>
            )}
          </span>
        )}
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
