import { estates } from "@game/engine";
import { useMemo, useState } from "react";
import { loadLastGame } from "../app/last-game";
import { navigate } from "../app/router";
import { howToPlay } from "../game/howto";
import "./screens.css";

/** How to play: the rules of the chosen preset on the chosen board, in plain words. */
export function HowToPlay() {
  const maps = Object.values(estates.BUILT_IN_MAPS);
  const last = useMemo(() => loadLastGame(), []);
  const [presetId, setPresetId] = useState(last?.presetId ?? "classic");
  const [mapId, setMapId] = useState(last?.mapId ?? maps[0]?.id ?? "classic");
  const config = estates.configFromPreset(presetId, { mapId });
  const sections = howToPlay(config);
  const preset = estates.PRESETS.find((p) => p.id === presetId);
  return (
    <main className="setup howto">
      <header className="setup-head">
        <button type="button" className="button" onClick={() => navigate("/")}>
          Back
        </button>
        <h1 className="setup-title">How to play</h1>
      </header>
      <section className="setup-section" aria-labelledby="howto-pick">
        <h2 id="howto-pick">Rules shown for</h2>
        <div className="howto-pick">
          <label>
            <span>Board</span>
            <select value={mapId} onChange={(e) => setMapId(e.target.value)}>
              {maps.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Rules</span>
            <select value={presetId} onChange={(e) => setPresetId(e.target.value)}>
              {estates.PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {preset && <p className="setup-note">{preset.description}</p>}
      </section>
      {sections.map((s) => (
        <section key={s.id} className="setup-section" aria-labelledby={`howto-${s.id}`}>
          <h2 id={`howto-${s.id}`}>{s.title}</h2>
          {s.lines.map((line) => (
            <p key={line} className="howto-line">
              {line}
            </p>
          ))}
        </section>
      ))}
      <div className="setup-foot howto-foot">
        <button type="button" className="button primary big" onClick={() => navigate("/new")}>
          New game
        </button>
      </div>
    </main>
  );
}
