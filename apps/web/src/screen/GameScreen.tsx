import { estates } from "@game/engine";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Speed } from "../game/animation";
import { GameStore, type GameParams } from "../game/store";
import { Board } from "./Board";
import { Inspector } from "./Inspector";
import { Log } from "./Log";
import { PlayerList, PlayerStrip } from "./Players";
import { Stage } from "./Stage";
import "./screen.css";

const PHONE_QUERY = "(max-width: 999px)";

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

function writeUrl(p: GameParams) {
  const q = new URLSearchParams({
    seed: p.seed,
    players: String(p.players),
    map: p.mapId,
    preset: p.presetId,
  });
  window.history.replaceState(null, "", `${window.location.pathname}?${q.toString()}`);
}

function useReducedMotion(): boolean {
  const query = "(prefers-reduced-motion: reduce)";
  const [reduced, setReduced] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

/**
 * Phase 2 milestone 1: the game screen, watching a bot-only game. Human actions, setup and
 * pass-and-play come in later milestones.
 */
export function GameScreen() {
  const reducedMotion = useReducedMotion();
  const [store] = useState(() => new GameStore(paramsFromUrl(), { reducedMotion }));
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
  const focusTile = selected ?? s.players.find((p) => p.id === s.turn.player)?.position ?? 0;
  const latest = snap.log.find((l) => l.kind !== "turn") ?? snap.log[0];

  const selectTile = (tile: number) => {
    setSelected(tile === selected ? null : tile);
    // Phones show tile details in a sheet; desktops in the right-hand panel.
    if (window.matchMedia(PHONE_QUERY).matches) setSheet("tile");
  };
  const newGame = (patch: Partial<GameParams>) => {
    setSelected(null);
    store.newGame({ ...snap.params, seed: randomSeed(), ...patch });
  };

  const controls = (where: string) => (
    <div className="controls">
      <button
        type="button"
        className="control primary-quiet"
        onClick={() => (snap.paused ? store.resume() : store.pause())}
      >
        {snap.paused ? "Resume" : "Pause"}
      </button>
      <button
        type="button"
        className="control"
        onClick={() => store.skip()}
        disabled={!snap.animating}
      >
        Skip animation
      </button>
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
          {[2, 3, 4, 5, 6, 7, 8].map((n) => (
            <option key={n}>{n}</option>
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
      <button type="submit" className="control">
        New game
      </button>
    </form>
  );

  return (
    <div className="game">
      <header className="topbar">
        <h1 className="wordmark">Estates</h1>
        <p className="topbar-info">
          Watching {s.players.length} bots on the {map.name} board with {preset} rules
        </p>
        <div className="topbar-wide">{watchSettings}</div>
      </header>

      <aside className="rail-left">
        <PlayerList snap={snap} />
        <p className="pot">
          {s.config.rules.freeParkingJackpot ? `Pot ${s.pot}. ` : ""}Bank:{" "}
          {s.bank.houses ?? "unlimited"} houses, {s.bank.hotels ?? "unlimited"} hotels
        </p>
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

      <aside className="rail-right">
        <Inspector state={s} tile={focusTile} />
        <h2 className="rail-heading">What happened</h2>
        <div className="log-scroll">
          <Log lines={snap.log} players={s.players} />
        </div>
      </aside>

      <section className="phone-bar" aria-label="Game controls">
        <button
          type="button"
          className="ticker"
          onClick={() => setSheet("log")}
          aria-label="Open the full log"
        >
          <span className="ticker-text">{latest?.text}</span>
          <span className="ticker-more">Log</span>
        </button>
        {controls("phone")}
        <details className="phone-watch">
          <summary>New game</summary>
          {watchSettings}
        </details>
      </section>

      <div className="rail-left-controls">{controls("desk")}</div>

      {sheet && (
        <div className="sheet-backdrop" onClick={() => setSheet(null)}>
          <div
            className="sheet"
            role="dialog"
            aria-modal="true"
            aria-label={sheet === "log" ? "Log" : "Tile"}
            onClick={(e) => e.stopPropagation()}
          >
            <button type="button" className="sheet-close" onClick={() => setSheet(null)}>
              Close
            </button>
            {sheet === "log" ? (
              <Log lines={snap.log} players={s.players} />
            ) : (
              <Inspector state={s} tile={focusTile} />
            )}
          </div>
        </div>
      )}

      <p className="visually-hidden" aria-live="polite">
        {snap.log.find((l) => l.kind !== "event")?.text}
      </p>
    </div>
  );
}
