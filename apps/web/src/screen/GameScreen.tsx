import { estates } from "@game/engine";
import { useEffect, useState, useSyncExternalStore, type CSSProperties } from "react";
import type { Speed } from "../game/animation";
import { money } from "../game/format";
import { GameStore, stageCaption, type GameParams, type Snapshot } from "../game/store";
import { PieceIcon } from "./art/Pieces";
import { TileIcon } from "./art/TileIcon";
import { Board } from "./Board";
import { Inspector } from "./Inspector";
import { Log } from "./Log";
import { PlayerList, PlayerStrip } from "./Players";
import { Stage } from "./Stage";
import { inkOn, playerColor, playerPiece } from "./theme";
import "./screen.css";

/** Below this width the inspector opens as a sheet instead of a side panel. */
const SHEET_QUERY = "(max-width: 1399px)";

const SPEEDS: { id: Speed; label: string }[] = [
  { id: "relaxed", label: "Relaxed" },
  { id: "normal", label: "Normal" },
  { id: "fast", label: "Fast" },
  { id: "instant", label: "Instant" },
];

function randomSeed(): string {
  return Math.random().toString(36).slice(2, 8);
}

function paramsFromUrl(): GameParams {
  const q = new URLSearchParams(window.location.search);
  const players = Number(q.get("players") ?? 4);
  const mapId = q.get("map") ?? "classic";
  const presetId = q.get("preset") ?? "classic";
  return {
    seed: q.get("seed") ?? randomSeed(),
    players: Number.isInteger(players) && players >= 2 && players <= 8 ? players : 4,
    mapId: estates.BUILT_IN_MAPS[mapId] ? mapId : "classic",
    presetId: estates.getPreset(presetId) ? presetId : "classic",
  };
}

/**
 * Development only: `?at=N` plays the first N bot actions at once and pauses there, so a
 * position can be reviewed (and screenshotted) exactly.
 */
function startAt(): number | null {
  if (!import.meta.env.DEV) return null;
  const at = Number(new URLSearchParams(window.location.search).get("at"));
  return Number.isInteger(at) && at > 0 ? at : null;
}

function writeUrl(p: GameParams) {
  const q = new URLSearchParams(window.location.search);
  q.set("seed", p.seed);
  q.set("players", String(p.players));
  q.set("map", p.mapId);
  q.set("preset", p.presetId);
  window.history.replaceState(null, "", `${window.location.pathname}?${q.toString()}`);
}

function useMedia(query: string): boolean {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setMatch(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [query]);
  return match;
}

function createStore(reducedMotion: boolean): GameStore {
  const store = new GameStore(paramsFromUrl(), { reducedMotion });
  const at = startAt();
  if (at !== null) {
    store.runSync(at);
    store.pause();
  }
  return store;
}

/** The game screen, watching a bot-only game. Human actions and setup come in later milestones. */
export function GameScreen() {
  const reducedMotion = useMedia("(prefers-reduced-motion: reduce)");
  const sheetLayout = useMedia(SHEET_QUERY);
  const [store] = useState(() => createStore(reducedMotion));
  const snap = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const [selected, setSelected] = useState<number | null>(null);
  const [sheet, setSheet] = useState<"log" | "tile" | null>(null);

  useEffect(() => {
    store.start();
    return () => store.dispose();
  }, [store]);
  useEffect(() => store.setReducedMotion(reducedMotion), [store, reducedMotion]);
  useEffect(() => writeUrl(snap.params), [snap.params]);

  const s = snap.display;
  const map = s.config.map;
  const preset = estates.getPreset(snap.params.presetId)?.name ?? snap.params.presetId;
  const here = s.players.find((p) => p.id === s.turn.player)?.position ?? 0;
  const focusTile = selected ?? here;

  const selectTile = (tile: number) => {
    setSelected(tile === selected ? null : tile);
    if (sheetLayout) setSheet("tile");
  };
  const newGame = (patch: Partial<GameParams>) => {
    setSelected(null);
    store.newGame({ ...snap.params, seed: randomSeed(), ...patch });
  };

  const speed = (where: string) => (
    <fieldset className="speed">
      <legend className="visually-hidden">Bot speed</legend>
      {SPEEDS.map((sp) => (
        <label key={sp.id} className={snap.speed === sp.id ? "on" : ""}>
          <input
            type="radio"
            name={`speed-${where}`}
            value={sp.id}
            checked={snap.speed === sp.id}
            onChange={() => store.setSpeed(sp.id)}
          />
          {sp.label}
        </label>
      ))}
    </fieldset>
  );

  const controls = (where: string, withSpeed: boolean) => (
    <div className="controls">
      {/* The screen's one primary action. */}
      <button
        type="button"
        className="button primary"
        onClick={() => (snap.paused ? store.resume() : store.pause())}
      >
        {snap.paused ? "Resume" : "Pause"}
      </button>
      <button
        type="button"
        className="button"
        onClick={() => store.skip()}
        disabled={!snap.animating}
      >
        Skip animation
      </button>
      {withSpeed && speed(where)}
    </div>
  );

  const watchSettings = (
    <form
      className="watch"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        newGame({
          players: Number(f.get("players")),
          mapId: String(f.get("map")),
          presetId: String(f.get("preset")),
        });
      }}
    >
      <label>
        Bots{" "}
        <select name="players" defaultValue={snap.params.players} key={`p${snap.params.players}`}>
          {[2, 3, 4, 5, 6, 7, 8].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <label>
        Board{" "}
        <select name="map" defaultValue={snap.params.mapId} key={`m${snap.params.mapId}`}>
          {Object.values(estates.BUILT_IN_MAPS).map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Rules{" "}
        <select name="preset" defaultValue={snap.params.presetId} key={`r${snap.params.presetId}`}>
          {estates.PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="button">
        New game
      </button>
    </form>
  );

  return (
    <div className="game" data-map={map.id}>
      <header className="topbar">
        <h1 className="wordmark">Estates</h1>
        <p className="topbar-info">
          {s.players.length} bots, {map.name} board, {preset} rules
        </p>
        <div className="topbar-wide">{watchSettings}</div>
      </header>

      <aside className="rail-players">
        <PlayerList snap={snap} />
        <p className="bank">
          {s.config.rules.freeParkingJackpot ? `Pot ${money(s, s.pot)}. ` : ""}Bank:{" "}
          {s.bank.houses ?? "unlimited"} houses, {s.bank.hotels ?? "unlimited"} hotels
        </p>
        <div className="rail-controls">{controls("desk", true)}</div>
      </aside>

      <div className="strip">
        <PlayerStrip snap={snap} reducedMotion={reducedMotion} />
      </div>

      <main className="board-col">
        <Board
          state={s}
          currentPlayer={s.turn.player}
          trail={snap.trail}
          highlightTile={snap.highlightTile}
          selectedTile={selected}
          onSelectTile={selectTile}
        >
          <Stage snap={snap} />
        </Board>
        {snap.error && <p className="error">The game stopped: {snap.error}</p>}
      </main>

      <aside className="rail-side">
        <div className="side-inspector">
          <Inspector state={s} tile={focusTile} />
        </div>
        <h2 className="rail-heading">What happened</h2>
        <div className="log-scroll">
          <Log turns={snap.turns} players={s.players} />
        </div>
      </aside>

      <RouteCards snap={snap} onSelect={selectTile} />

      <button type="button" className="event-line" onClick={() => setSheet("log")}>
        <span className="event-text">{stageCaption(snap)}</span>
        <span className="event-more">Log</span>
      </button>

      <section className="phone-panel" aria-label="Game controls">
        {controls("phone", false)}
        <details className="phone-watch">
          <summary>Speed and new game</summary>
          {speed("phone")}
          {watchSettings}
        </details>
      </section>

      {sheet && (
        <div className="sheet-backdrop" onClick={() => setSheet(null)}>
          <div
            className="sheet"
            role="dialog"
            aria-modal="true"
            aria-label={sheet === "log" ? "Log" : "Tile"}
            onClick={(e) => e.stopPropagation()}
          >
            <button type="button" className="button sheet-close" onClick={() => setSheet(null)}>
              Close
            </button>
            {sheet === "log" ? (
              <Log turns={snap.turns} players={s.players} />
            ) : (
              <Inspector state={s} tile={focusTile} />
            )}
          </div>
        </div>
      )}

      <p className="visually-hidden" aria-live="polite">
        {snap.turns[0]?.lines.at(-1)?.text}
      </p>
    </div>
  );
}

/** Phones: the current player's tile and the next two, readable at full size. */
function RouteCards({ snap, onSelect }: { snap: Snapshot; onSelect: (tile: number) => void }) {
  const s = snap.display;
  const map = s.config.map;
  const start = s.players.find((p) => p.id === s.turn.player)?.position ?? 0;
  const stops = [0, 1, 2].map((k) => (start + k) % map.tiles.length);
  return (
    <ol className="route" aria-label="This tile and the next two">
      {stops.map((i) => {
        const t = map.tiles[i];
        const ps = s.properties[i];
        const group = t?.kind === "property" ? map.groups.find((g) => g.id === t.group) : undefined;
        const owner = ps?.owner ? s.players.find((p) => p.id === ps.owner) : undefined;
        const color = playerColor(s.players, owner?.id);
        return (
          <li
            key={i}
            className={`route-stop${i === start ? " here" : ""}`}
            style={{ "--group": group?.color ?? "var(--corner)" } as CSSProperties}
          >
            <button type="button" onClick={() => onSelect(i)}>
              <span className="route-band">
                <TileIcon map={map} index={i} className="route-icon" />
              </span>
              <span className="route-name">{t?.name}</span>
              <span className="route-meta">
                {ps?.mortgaged ? (
                  <span className="stamp">Mortgaged</span>
                ) : (
                  <span className="route-price num">
                    {t && "price" in t
                      ? money(s, t.price)
                      : t?.kind === "tax"
                        ? money(s, t.amount)
                        : ""}
                  </span>
                )}
                {owner && (
                  <span className="route-owner" style={{ background: color, color: inkOn(color) }}>
                    <PieceIcon
                      piece={playerPiece(s.players, owner.id)}
                      color={inkOn(color)}
                      label=""
                      decorative
                    />
                    {owner.name}
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
