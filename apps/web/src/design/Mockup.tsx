import { estates } from "@game/engine";
import { Hotel, House, Lock } from "lucide-react";
import type { CSSProperties } from "react";
import { tileCell, tileSide } from "../debug/geometry";
import { money } from "../game/format";
import { stackTokens } from "../game/stacking";
import { Minarets, Rosette, Skyline, truckArtBorder } from "./Art";
import { buildFixture, PIECES, type Fixture } from "./fixture";
import { PIECE_NAMES, PieceIcon } from "./Pieces";
import { TileIcon } from "./TileIcon";

export type Direction = "a" | "b" | "c";

/** Player colours per direction (each tuned for its background; all AA with their text). */
const COLORS: Record<Direction, string[]> = {
  a: ["#ff5d8f", "#3db8ff", "#5ee07a", "#ff8c42", "#b18cff", "#2fe0d0"],
  b: ["#c0392b", "#1f5fa8", "#b03a78", "#c96a12", "#6a3fa0", "#0f7c80"],
  c: ["#ff3d7f", "#1e90ff", "#22c55e", "#ff8a00", "#8b5cf6", "#06b6d4"],
};

const DIRECTION_NAMES: Record<Direction, string> = { a: "Game night", b: "Tabletop", c: "Playful" };

interface View {
  fx: Fixture;
  s: estates.EstatesState;
  color: (id: string | null | undefined) => string;
  piece: (id: string) => (typeof PIECES)[number];
  label: (id: string) => string;
}

function makeView(dir: Direction, fx: Fixture): View {
  const s = fx.state;
  const index = (id: string | null | undefined) => s.players.findIndex((p) => p.id === id);
  return {
    fx,
    s,
    color: (id) => COLORS[dir][index(id)] ?? "transparent",
    piece: (id) => PIECES[index(id)] ?? "star",
    label: (id) => {
      const p = s.players.find((x) => x.id === id);
      return `${p?.name ?? id}'s ${PIECE_NAMES[PIECES[index(id)] ?? "star"]}`;
    },
  };
}

/** Status label by phase, for the player the game is waiting on (and standing states). */
function statusLabel(s: estates.EstatesState, p: estates.PlayerState): string | null {
  if (p.status === "bankrupt") return "Bankrupt";
  const phase = s.turn.phase;
  const acting = estates.pending(s)?.actors[0] === p.id;
  if (acting) {
    switch (phase.kind) {
      case "preRoll":
        return p.jail ? "In jail, to roll" : "To roll";
      case "buyDecision":
        return "Buying?";
      case "auction":
        return "Bidding";
      case "debt":
        return "Paying debt";
      case "speedChoice":
        return "Choosing";
      case "postRoll":
        return "Ending turn";
      default:
        return null;
    }
  }
  return p.jail ? "In jail" : null;
}

export function Mockup({ dir, mapId }: { dir: Direction; mapId: string }) {
  const fx = buildFixture(mapId);
  const v = makeView(dir, fx);
  const s = fx.state;
  const map = s.config.map;
  const style = (
    mapId === "pakistan" ? { "--truck-border": truckArtBorder(dir === "c" ? 30 : 24) } : {}
  ) as CSSProperties;
  return (
    <div className={`mock dir-${dir}`} data-map={mapId} style={style}>
      <header className="mock-top">
        <span className="logo" aria-label="Estates">
          Estates
        </span>
        <span className="mock-where">
          {map.name} board, round {s.round}
        </span>
        <span className="mock-direction">
          Direction {dir.toUpperCase()}: {DIRECTION_NAMES[dir]}
        </span>
      </header>

      <aside className="mock-players" aria-label="Players">
        <PlayerList v={v} />
        <p className="mock-bank">
          Bank: {s.bank.houses} houses, {s.bank.hotels} hotels
        </p>
      </aside>

      <ol className="mock-strip" aria-label="Players">
        {s.players.map((p) => (
          <li
            key={p.id}
            className={`strip-chip${s.turn.player === p.id ? " current" : ""}`}
            style={{ "--who": v.color(p.id) } as CSSProperties}
          >
            <PieceIcon piece={v.piece(p.id)} color={v.color(p.id)} label={v.label(p.id)} />
            <span className="strip-name">{p.name}</span>
            <span className="strip-cash num">{money(s, p.cash)}</span>
          </li>
        ))}
      </ol>

      <main className="mock-board-col">
        <div className="mock-board-frame">
          <Board v={v} />
        </div>
      </main>

      <aside className="mock-side" aria-label="What happened">
        <h2 className="side-heading">What happened</h2>
        <ol className="turn-log">
          {fx.log.map((block, i) => (
            <li key={i} className="turn-block">
              <h3
                className="turn-head"
                style={
                  {
                    "--who": v.color(s.players.find((p) => p.name === block.player)?.id),
                  } as CSSProperties
                }
              >
                {block.player}, round {block.round}
              </h3>
              <ol className="turn-lines">
                {block.lines.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ol>
            </li>
          ))}
        </ol>
      </aside>

      <RouteStrip v={v} />
      <ActionBar v={v} />
    </div>
  );
}

function PlayerList({ v }: { v: View }) {
  const s = v.s;
  return (
    <ol className="players">
      {s.players.map((p) => {
        const status = statusLabel(s, p);
        const owned = Object.entries(s.properties).filter(([, ps]) => ps.owner === p.id).length;
        return (
          <li
            key={p.id}
            className={`player${s.turn.player === p.id ? " current" : ""}`}
            style={{ "--who": v.color(p.id) } as CSSProperties}
          >
            <span className="player-piece">
              <PieceIcon piece={v.piece(p.id)} color={v.color(p.id)} label={v.label(p.id)} />
            </span>
            <span className="player-name">{p.name}</span>
            <span className="player-cash num">{money(s, p.cash)}</span>
            <span className="player-sub num">
              {owned} properties, worth {money(s, estates.netWorth(s, p.id))}
            </span>
            {status && <span className="player-status">{status}</span>}
          </li>
        );
      })}
    </ol>
  );
}

function Board({ v }: { v: View }) {
  const s = v.s;
  const map = s.config.map;
  const n = map.tiles.length;
  const side = n / 4;
  const tracks = `1.55fr repeat(${side - 1}, 1fr) 1.55fr`;
  return (
    <div className="board" style={{ gridTemplateColumns: tracks, gridTemplateRows: tracks }}>
      {map.tiles.map((tile, i) => (
        <Tile key={i} v={v} index={i} tile={tile} side={tileSide(i, n)} cell={tileCell(i, n)} />
      ))}
      <div className="centre" style={{ gridRow: `2 / ${side + 1}`, gridColumn: `2 / ${side + 1}` }}>
        <Centre v={v} />
      </div>
    </div>
  );
}

function Tile({
  v,
  index,
  tile,
  side,
  cell,
}: {
  v: View;
  index: number;
  tile: estates.TileDef;
  side: string;
  cell: { row: number; col: number };
}) {
  const s = v.s;
  const map = s.config.map;
  const ps = s.properties[index];
  const group = tile.kind === "property" ? map.groups.find((g) => g.id === tile.group) : undefined;
  const jailed =
    tile.kind === "jail" ? s.players.filter((p) => p.jail && p.position === index) : [];
  const visitors = s.players
    .filter((p) => p.status === "active" && p.position === index && !p.jail)
    .map((p) => p.id);
  const { shown, extra } = stackTokens(visitors, s.turn.player);
  const owner = ps?.owner ?? null;
  const ownerName = s.players.find((p) => p.id === owner)?.name;
  const classes = ["tile", `side-${side}`, `kind-${tile.kind}`];
  if (ps?.mortgaged) classes.push("mortgaged");
  if (index === v.fx.buyTile) classes.push("landed");
  const price =
    "price" in tile ? money(s, tile.price) : tile.kind === "tax" ? money(s, tile.amount) : null;
  return (
    <div
      className={classes.join(" ")}
      style={
        {
          gridRow: cell.row,
          gridColumn: cell.col,
          "--group": group?.color ?? "transparent",
          "--owner": v.color(owner),
        } as CSSProperties
      }
      role="img"
      aria-label={[
        tile.name,
        price,
        ownerName ? `owned by ${ownerName}` : null,
        ps?.mortgaged ? "mortgaged" : null,
      ]
        .filter(Boolean)
        .join(", ")}
    >
      {group && (
        <span className="band">
          {ps && ps.buildings > 0 && (
            <span className="buildings">
              {ps.buildings === 5 ? (
                <Hotel className="hotel" aria-hidden="true" />
              ) : (
                Array.from({ length: ps.buildings }, (_, i) => (
                  <House key={i} className="house" aria-hidden="true" />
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
            <span className="tile-name">{tile.name}</span>
            {(price || owner) && (
              <span className="price-row">
                {ps?.mortgaged ? (
                  <span className="mortgage-tag">Mortgaged</span>
                ) : (
                  price && <span className="tile-price num">{price}</span>
                )}
                {owner && (
                  <span className="owner-flag">
                    <PieceIcon
                      piece={v.piece(owner)}
                      color="var(--flag-piece)"
                      label=""
                      decorative
                    />
                  </span>
                )}
              </span>
            )}
          </span>
        </span>
        <span className="lane" data-count={Math.min(shown.length + (extra ? 1 : 0), 4)}>
          {shown.map(({ player, index: i }) => (
            <span key={player} className="token-slot" style={{ "--i": i } as CSSProperties}>
              <PieceIcon
                piece={v.piece(player)}
                color={v.color(player)}
                label={v.label(player)}
                className={`token${player === s.turn.player ? " current" : ""}`}
              />
            </span>
          ))}
          {extra > 0 && (
            <span
              className="token-slot more"
              style={{ "--i": shown.length } as CSSProperties}
              aria-label={`and ${extra} more`}
            >
              +{extra}
            </span>
          )}
        </span>
      </span>
      {tile.kind === "jail" && (
        <span className="cell">
          <Lock className="cell-icon" aria-hidden="true" />
          {jailed.map((p) => (
            <PieceIcon
              key={p.id}
              piece={v.piece(p.id)}
              color={v.color(p.id)}
              label={`${v.label(p.id)}, in jail`}
              className="token"
            />
          ))}
        </span>
      )}
    </div>
  );
}

function Dice({ a, b }: { a: number; b: number }) {
  const pips: Record<number, number[]> = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };
  const die = (n: number, k: number) => (
    <span className="die" key={k} role="img" aria-label={`${n}`}>
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className={pips[n]?.includes(i) ? "pip" : "pip off"} />
      ))}
    </span>
  );
  return <span className="dice">{[die(a, 0), die(b, 1)]}</span>;
}

/** The board's centre: identity (logo, map, art) and the stage (whose turn, dice, decision). */
function Centre({ v }: { v: View }) {
  const s = v.s;
  const map = s.config.map;
  const pk = map.id === "pakistan";
  const me = s.players.find((p) => p.id === s.turn.player);
  const tile = map.tiles[v.fx.buyTile];
  const group = tile?.kind === "property" ? map.groups.find((g) => g.id === tile.group) : undefined;
  const [d1, d2] = s.turn.lastRoll?.dice ?? [1, 1];
  return (
    <div className="centre-inner">
      <div className="identity">
        {pk && <Rosette className="identity-rosette" />}
        <span className="identity-text">
          <span className="identity-logo">Estates</span>
          <span className="identity-map">{map.name}</span>
        </span>
        {pk && <Rosette className="identity-rosette" />}
      </div>
      {pk ? <Minarets className="identity-art" /> : <Skyline className="identity-art" />}

      <section className="stage" aria-label="Current turn">
        <p className="turn-sign" style={{ "--who": v.color(me?.id) } as CSSProperties}>
          {me && <PieceIcon piece={v.piece(me.id)} color={v.color(me.id)} label={v.label(me.id)} />}
          <span className="turn-name">{me?.name}</span>
          <span className="turn-status">Buying?</span>
        </p>
        <Dice a={d1} b={d2} />
        {tile && "price" in tile && (
          <div
            className="deed"
            style={{ "--group": group?.color ?? "var(--ink)" } as CSSProperties}
          >
            <span className="deed-band">
              <span className="deed-name">{tile.name}</span>
              <span className="deed-group">{group?.name}</span>
            </span>
            <span className="deed-row">
              <span>Price</span>
              <b className="num">{money(s, tile.price)}</b>
            </span>
            {tile.kind === "property" && (
              <span className="deed-row">
                <span>Rent, or with the whole set</span>
                <b className="num">
                  {money(s, tile.rent[0])} / {money(s, tile.rent[0] * 2)}
                </b>
              </span>
            )}
            <span className="deed-row hint">{groupHint(s, me?.id, v.fx.buyTile)}</span>
          </div>
        )}
        <div className="choices">
          <button type="button" className="primary">
            Buy for {tile && "price" in tile ? money(s, tile.price) : ""}
          </button>
          <button type="button" className="secondary">
            Auction it
          </button>
        </div>
      </section>
    </div>
  );
}

/** "You have $905 and own 1 of 3 in University Quarter." */
function groupHint(s: estates.EstatesState, me: string | undefined, tileIndex: number): string {
  const map = s.config.map;
  const tile = map.tiles[tileIndex];
  const cash = money(s, s.players.find((p) => p.id === me)?.cash ?? 0);
  if (tile?.kind !== "property") return `You have ${cash}.`;
  const lots = estates.groupTileIndices(map, tile.group);
  const mine = lots.filter((i) => s.properties[i]?.owner === me).length;
  const group = map.groups.find((g) => g.id === tile.group)?.name ?? "";
  return `You have ${cash} and own ${mine} of ${lots.length} in ${group}.`;
}

/** Phones: the tiles ahead of the current player, readable at full size. */
function RouteStrip({ v }: { v: View }) {
  const s = v.s;
  const map = s.config.map;
  const me = s.players.find((p) => p.id === s.turn.player);
  const start = me?.position ?? 0;
  const stops = Array.from({ length: 3 }, (_, k) => (start + k) % map.tiles.length);
  return (
    <section className="route" aria-label="Where Hina is and the next tiles">
      <ol className="route-stops">
        {stops.map((i) => {
          const t = map.tiles[i];
          const ps = s.properties[i];
          const group =
            t?.kind === "property" ? map.groups.find((g) => g.id === t.group) : undefined;
          const owner = ps?.owner ? s.players.find((p) => p.id === ps.owner) : undefined;
          return (
            <li
              key={i}
              className={`route-stop${i === start ? " here" : ""}`}
              style={
                {
                  "--group": group?.color ?? "var(--route-plain)",
                  "--owner": v.color(owner?.id),
                } as CSSProperties
              }
            >
              <span className="route-band">
                <TileIcon map={map} index={i} className="tile-icon" />
              </span>
              <span className="route-name">{t?.name}</span>
              <span className="route-meta">
                <span className="route-price num">
                  {t && "price" in t ? money(s, t.price) : ""}
                </span>
                {owner && (
                  <span className="route-owner">
                    <PieceIcon
                      piece={v.piece(owner.id)}
                      color="var(--flag-piece)"
                      label=""
                      decorative
                    />
                    {owner.name}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Phones: the decision in the thumb zone, with the deed it's about. */
function ActionBar({ v }: { v: View }) {
  const s = v.s;
  const tile = s.config.map.tiles[v.fx.buyTile];
  const group =
    tile?.kind === "property" ? s.config.map.groups.find((g) => g.id === tile.group) : undefined;
  const me = s.players.find((p) => p.id === s.turn.player);
  return (
    <section className="action-bar" aria-label="Hina's move">
      {tile && "price" in tile && (
        <div className="deed" style={{ "--group": group?.color ?? "var(--ink)" } as CSSProperties}>
          <span className="deed-band">
            <span className="deed-name">{tile.name}</span>
            <span className="deed-group">{group?.name}</span>
          </span>
          {tile.kind === "property" && (
            <span className="deed-row">
              <span>Rent, or with the whole set</span>
              <b className="num">
                {money(s, tile.rent[0])} / {money(s, tile.rent[0] * 2)}
              </b>
            </span>
          )}
          <span className="deed-row hint">{groupHint(s, me?.id, v.fx.buyTile)}</span>
        </div>
      )}
      <div className="choices">
        <button type="button" className="primary">
          Buy for {tile && "price" in tile ? money(s, tile.price) : ""}
        </button>
        <button type="button" className="secondary">
          Auction it
        </button>
      </div>
    </section>
  );
}
