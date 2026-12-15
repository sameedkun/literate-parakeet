import { estates } from "@game/engine";
import { navigate } from "../app/router";
import { Rosette, Skyline } from "../screen/art/Art";
import { PieceIcon } from "../screen/art/Pieces";
import { PIECES, PLAYER_COLORS } from "../screen/theme";
import "./screens.css";

/** Home: start a game, or watch the bots play one. */
export function Home() {
  const watch = () => {
    const seed = Math.random().toString(36).slice(2, 8);
    navigate(`/game?seed=${seed}&players=4&map=classic&preset=classic`);
  };
  return (
    <main className="home">
      <div className="home-card">
        <div className="home-pieces" aria-hidden="true">
          {PIECES.slice(0, 6).map((p, i) => (
            <PieceIcon key={p} piece={p} color={PLAYER_COLORS[i] ?? "#888"} label="" decorative />
          ))}
        </div>
        <h1 className="home-logo">Estates</h1>
        <p className="home-lead">
          Buy streets, build them up and collect rent until everyone else runs out of money. Play on
          one device with friends, against bots, or both.
        </p>
        <div className="home-actions">
          <button type="button" className="button primary big" onClick={() => navigate("/new")}>
            New game
          </button>
          <button type="button" className="button big" onClick={watch}>
            Watch the bots play
          </button>
        </div>
        <p className="home-maps">
          Boards:{" "}
          {Object.values(estates.BUILT_IN_MAPS)
            .map((m) => m.name)
            .join(" and ")}
          <Rosette className="home-rosette" />
        </p>
        <Skyline className="home-art" />
      </div>
    </main>
  );
}
