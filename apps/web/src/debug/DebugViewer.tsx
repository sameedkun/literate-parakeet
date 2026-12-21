import { estates } from "@game/engine";
import { useEffect, useMemo, useState } from "react";
import { Board } from "./Board";
import { SidePanel } from "./SidePanel";
import { botGameTimeline, timelineFromFile, type GameParams, type Timeline } from "./timeline";
import "./debug.css";

const MAPS = Object.values(estates.BUILT_IN_MAPS);
const PRESETS = estates.PRESETS;

function paramsFromUrl(): GameParams & { step: number } {
  const q = new URLSearchParams(window.location.search);
  const players = Number(q.get("players") ?? 4);
  return {
    seed: q.get("seed") ?? "debug-1",
    players: Number.isInteger(players) && players >= 2 && players <= 8 ? players : 4,
    mapId: q.get("map") ?? "classic",
    presetId: q.get("preset") ?? "classic",
    step: Number(q.get("step") ?? 0) || 0,
  };
}

function writeUrl(p: GameParams, step: number) {
  const q = new URLSearchParams({
    seed: p.seed,
    players: String(p.players),
    map: p.mapId,
    preset: p.presetId,
    step: String(step),
  });
  window.history.replaceState(null, "", `?${q.toString()}`);
}

/** Tiles mentioned by a step's events, for highlighting. */
function touchedTiles(events: estates.EstatesEvent[]): Set<number> {
  const out = new Set<number>();
  for (const e of events) {
    if (e.type === "moved") out.add(e.to);
    if ("tile" in e && typeof e.tile === "number") out.add(e.tile);
  }
  return out;
}

export function DebugViewer() {
  const [initial] = useState(paramsFromUrl);
  const [params, setParams] = useState<GameParams>(initial);
  const [draft, setDraft] = useState<GameParams>(initial);
  const [loaded, setLoaded] = useState<{ timeline: Timeline; name: string } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [step, setStep] = useState(initial.step);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(8);

  const generated = useMemo(() => (loaded ? null : botGameTimeline(params)), [params, loaded]);
  const timeline = loaded?.timeline ?? generated;
  const last = timeline ? timeline.frames.length - 1 : 0;
  const at = Math.min(step, last);
  const frame = timeline?.frames[at];

  useEffect(() => {
    if (!loaded) writeUrl(params, at);
  }, [params, at, loaded]);

  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setStep((s) => {
        if (s >= last) {
          setPlaying(false);
          return s;
        }
        return s + 1;
      });
    }, 1000 / speed);
    return () => window.clearInterval(id);
  }, [playing, speed, last]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === "ArrowRight") setStep((s) => Math.min(last, s + 1));
      if (e.key === "ArrowLeft") setStep((s) => Math.max(0, s - 1));
      if (e.key === " ") {
        e.preventDefault();
        setPlaying((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [last]);

  const startGame = (p: GameParams) => {
    setLoaded(null);
    setLoadError(null);
    setPlaying(false);
    setParams(p);
    setStep(0);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const timeline = timelineFromFile(JSON.parse(await file.text()));
      setLoaded({ timeline, name: file.name });
      setLoadError(null);
      setPlaying(false);
      setStep(Math.max(0, timeline.frames.length - 1));
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    }
  };

  const firstViolation = timeline?.frames.findIndex((f) => f.violations.length > 0) ?? -1;

  return (
    <div className="debug">
      <header className="controls">
        <strong>WayPlay · debug viewer</strong>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            startGame(draft);
          }}
        >
          <label>
            Seed{" "}
            <input
              value={draft.seed}
              onChange={(e) => setDraft({ ...draft, seed: e.target.value })}
            />
          </label>
          <label>
            Players{" "}
            <select
              value={draft.players}
              onChange={(e) => setDraft({ ...draft, players: Number(e.target.value) })}
            >
              {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            Map{" "}
            <select
              value={draft.mapId}
              onChange={(e) => setDraft({ ...draft, mapId: e.target.value })}
            >
              {MAPS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Rules{" "}
            <select
              value={draft.presetId}
              onChange={(e) => setDraft({ ...draft, presetId: e.target.value })}
            >
              {PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit">New game</button>
          <button
            type="button"
            onClick={() =>
              startGame({ ...draft, seed: `debug-${Math.floor(Math.random() * 1e6)}` })
            }
          >
            Random seed
          </button>
        </form>
        <label className="file">
          Load sim failure…{" "}
          <input
            type="file"
            accept=".json,application/json"
            onChange={(e) => onFile(e.target.files?.[0])}
          />
        </label>
      </header>

      <div className="playback">
        <button onClick={() => setStep(0)} disabled={at === 0} title="Start">
          ⏮
        </button>
        <button onClick={() => setStep(Math.max(0, at - 1))} disabled={at === 0} title="Back (←)">
          ◀
        </button>
        <button onClick={() => setPlaying(!playing)} title="Play/pause (space)">
          {playing ? "⏸" : "▶"}
        </button>
        <button
          onClick={() => setStep(Math.min(last, at + 1))}
          disabled={at >= last}
          title="Forward (→)"
        >
          ▶|
        </button>
        <button onClick={() => setStep(last)} disabled={at >= last} title="End">
          ⏭
        </button>
        <input
          className="scrubber"
          type="range"
          min={0}
          max={last}
          value={at}
          onChange={(e) => setStep(Number(e.target.value))}
          aria-label="Step"
        />
        <span className="step">
          Step {at} / {last}
        </span>
        <label>
          Speed{" "}
          <input
            type="range"
            min={1}
            max={60}
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
          />
        </label>
      </div>

      {loaded && (
        <p className="banner">
          Replaying file {loaded.name} (seed {loaded.timeline.setup.seed}).
        </p>
      )}
      {loadError && <p className="banner bad">{loadError}</p>}
      {timeline?.failure && <p className="banner bad">Stopped early: {timeline.failure}</p>}
      {firstViolation > 0 && (
        <p className="banner bad">
          First invariant violation at step {firstViolation}.{" "}
          <button onClick={() => setStep(firstViolation)}>Go there</button>
        </p>
      )}

      {frame && (
        <main className="layout">
          <Board state={frame.state} highlight={touchedTiles(frame.events)}>
            <div className="center-info">
              <div className="center-title">{frame.state.config.map.name}</div>
              <div>
                {timeline?.setup.seed} · {frame.state.players.length} players ·{" "}
                {frame.state.config.presetId}
              </div>
              {frame.state.result ? (
                <div className="center-result">Winner: {frame.state.result.winners.join(", ")}</div>
              ) : (
                <div>
                  Round {frame.state.round} · {frame.state.turn.player} ·{" "}
                  {frame.state.turn.phase.kind}
                </div>
              )}
            </div>
          </Board>
          <SidePanel frame={frame} />
        </main>
      )}
    </div>
  );
}
