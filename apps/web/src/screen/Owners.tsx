import type { estates } from "@game/engine";
import { Hotel, House } from "lucide-react";
import { useEffect, type CSSProperties } from "react";
import { money } from "../game/format";
import { tileLabel } from "../game/labels";
import { ownership } from "../game/ownership";
import { PieceIcon } from "./art/Pieces";
import { inkOn, playerColor, playerPiece } from "./theme";
import "./owners.css";

/**
 * "Who owns what": every player's lots grouped by colour set, with buildings and mortgages, so
 * a phone player can read the board's ownership without zooming. Tapping a lot opens its card.
 */
export function Owners({
  state,
  focusPlayer = null,
  onSelectTile,
}: {
  state: estates.EstatesState;
  /** Scrolled to on opening (from a player's card). */
  focusPlayer?: string | null;
  onSelectTile: (tile: number) => void;
}) {
  useEffect(() => {
    if (focusPlayer) document.getElementById(`owners-${focusPlayer}`)?.scrollIntoView();
  }, [focusPlayer]);
  const map = state.config.map;
  const { players, forSale } = ownership(state);
  return (
    <section className="owners" aria-labelledby="owners-h">
      <h2 id="owners-h" className="owners-title">
        Who owns what
      </h2>
      {players.map((h) => {
        const p = state.players.find((x) => x.id === h.player);
        if (!p) return null;
        const color = playerColor(state.players, p.id);
        return (
          <section
            key={p.id}
            id={`owners-${p.id}`}
            className="owners-player"
            style={{ "--who": color } as CSSProperties}
            aria-label={p.name}
          >
            <header className="owners-head">
              <PieceIcon
                piece={playerPiece(state.players, p.id)}
                color={color}
                label=""
                decorative
              />
              <h3>{p.name}</h3>
              <span className="owners-summary num">
                {money(state, p.cash)} · {h.count} {h.count === 1 ? "lot" : "lots"}
                {h.mortgaged > 0 ? ` · ${h.mortgaged} mortgaged` : ""}
              </span>
            </header>
            {h.sets.length === 0 && <p className="owners-empty">Nothing yet.</p>}
            {h.sets.map((set) => {
              const full = set.tiles.length === set.total;
              return (
                <div
                  key={set.id}
                  className={`owners-set${set.color ? "" : " plain"}`}
                  style={
                    set.color
                      ? ({ "--group": set.color, "--on-group": inkOn(set.color) } as CSSProperties)
                      : undefined
                  }
                >
                  <p className="owners-set-name">
                    <span>{set.name}</span>
                    <span className={`owners-count num${full ? " full" : ""}`}>
                      {full && set.color ? "Full set" : `${set.tiles.length} of ${set.total}`}
                    </span>
                  </p>
                  <ul className="owners-tiles">
                    {set.tiles.map((i) => {
                      const t = map.tiles[i];
                      const ps = state.properties[i];
                      if (!t || !ps) return null;
                      return (
                        <li key={i}>
                          <button
                            type="button"
                            className={`owners-tile${ps.mortgaged ? " mortgaged" : ""}`}
                            onClick={() => onSelectTile(i)}
                          >
                            <span className="owners-label" aria-hidden="true">
                              {tileLabel(t)}
                            </span>
                            <span className="owners-name">{t.name}</span>
                            <span className="owners-state">
                              {ps.mortgaged ? (
                                <span className="owners-stamp">Mortgaged</span>
                              ) : ps.buildings === 5 ? (
                                <Hotel className="hotel" aria-label="Hotel" />
                              ) : ps.buildings > 0 ? (
                                <span
                                  className="owners-houses"
                                  aria-label={`${ps.buildings} ${ps.buildings === 1 ? "house" : "houses"}`}
                                >
                                  {Array.from({ length: ps.buildings }, (_, k) => (
                                    <House key={k} className="house" aria-hidden="true" />
                                  ))}
                                </span>
                              ) : null}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </section>
        );
      })}
      <p className="owners-forsale">
        {forSale === 0
          ? "Every lot has an owner."
          : `Still for sale: ${forSale} ${forSale === 1 ? "lot" : "lots"}.`}
      </p>
    </section>
  );
}
