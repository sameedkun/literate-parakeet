import { estates, type BotLevel } from "@game/engine";
import { useMemo, useState, type CSSProperties } from "react";
import { navigate } from "../app/router";
import { setCurrentGame } from "../app/session";
import { RULE_GROUPS, type RuleMeta } from "../game/rules-meta";
import { BOT_NAMES } from "../game/store";
import { PIECE_NAMES, PieceIcon } from "../screen/art/Pieces";
import { PIECES, PLAYER_COLORS } from "../screen/theme";
import "./screens.css";

interface PlayerRow {
  key: number;
  name: string;
  human: boolean;
  /** Token index: piece and colour. */
  token: number;
  /** For bots. */
  level: BotLevel;
}

const LEVELS: { id: BotLevel; label: string }[] = [
  { id: "easy", label: "Easy" },
  { id: "normal", label: "Normal" },
  { id: "hard", label: "Hard" },
];

type Rules = estates.RuleConfig;

let rowKey = 1;

function defaultPlayers(): PlayerRow[] {
  return [
    { key: rowKey++, name: "Player 1", human: true, token: 0, level: "normal" },
    { key: rowKey++, name: BOT_NAMES[1] ?? "Sara", human: false, token: 1, level: "normal" },
    { key: rowKey++, name: BOT_NAMES[2] ?? "Bilal", human: false, token: 2, level: "normal" },
  ];
}

/** Game setup (proposal 0002 §2): board, rules, players, and a pinned Start button. */
export function Setup() {
  const maps = Object.values(estates.BUILT_IN_MAPS);
  const [mapId, setMapId] = useState(maps[0]?.id ?? "classic");
  const [presetId, setPresetId] = useState("classic");
  const [tweaks, setTweaks] = useState<Partial<Rules>>({});
  const [players, setPlayers] = useState<PlayerRow[]>(defaultPlayers);
  const [seed, setSeed] = useState("");

  const base = useMemo(
    () => estates.configFromPreset(presetId, { mapId }).rules,
    [presetId, mapId],
  );
  const rules: Rules = { ...base, ...tweaks };
  const custom = Object.keys(tweaks).length > 0;
  const rest =
    estates.BUILT_IN_MAPS[mapId]?.tiles.find((t) => t.kind === "freeParking")?.name ??
    "the rest corner";
  const named = (r: RuleMeta): RuleMeta => ({
    ...r,
    label: r.label.replace("{rest}", rest),
    hint: r.hint.replace("{rest}", rest),
  });

  const names = players.map((p) => p.name.trim().toLowerCase());
  const problems: string[] = [];
  if (players.length < 2) problems.push("Add at least two players.");
  if (names.some((n) => !n)) problems.push("Every player needs a name.");
  if (new Set(names).size !== names.length) problems.push("Names must be different.");

  const setRule = (key: keyof Rules, value: Rules[keyof Rules]) => {
    setTweaks((t) => {
      const next = { ...t, [key]: value };
      // A rule set back to the preset's value is no longer a tweak.
      return Object.fromEntries(
        Object.entries(next).filter(([k, v]) => base[k as keyof Rules] !== v),
      ) as Partial<Rules>;
    });
  };

  const updatePlayer = (key: number, patch: Partial<PlayerRow>) =>
    setPlayers((ps) => {
      // Picking a token someone else has swaps the two, so tokens stay unique.
      const me = ps.find((p) => p.key === key);
      return ps.map((p) => {
        if (p.key === key) return { ...p, ...patch };
        if (patch.token !== undefined && p.token === patch.token && me)
          return { ...p, token: me.token };
        return p;
      });
    });

  const addPlayer = () =>
    setPlayers((ps) => {
      const used = new Set(ps.map((p) => p.token));
      const token = PIECES.findIndex((_, i) => !used.has(i));
      const taken = new Set(ps.map((p) => p.name));
      const name = BOT_NAMES.find((n) => !taken.has(n)) ?? `Player ${ps.length + 1}`;
      // A new bot plays at the level of the last bot added, so a table of Hard bots stays Hard.
      const level = ps.findLast((p) => !p.human)?.level ?? "normal";
      return [...ps, { key: rowKey++, name, human: false, token, level }];
    });

  const start = () => {
    if (problems.length) return;
    const config = estates.configFromPreset(presetId, { mapId, tweaks });
    const seats = players.map((p, i) => ({
      id: `p${i + 1}`,
      name: p.name.trim(),
      isBot: !p.human,
      ...(p.human ? {} : { botLevel: p.level }),
    }));
    const tokens = Object.fromEntries(players.map((p, i) => [`p${i + 1}`, p.token]));
    setCurrentGame({
      setup: {
        config: custom ? { ...config, presetId: null } : config,
        seed: seed.trim() || Math.random().toString(36).slice(2, 10),
        seats,
      },
      tokens,
    });
    navigate("/game");
  };

  return (
    <main className="setup">
      <header className="setup-head">
        <button type="button" className="button" onClick={() => navigate("/")}>
          Back
        </button>
        <h1 className="setup-title">New game</h1>
      </header>

      <section className="setup-section" aria-labelledby="board-h">
        <h2 id="board-h">Board</h2>
        <div className="choice-row">
          {maps.map((m) => (
            <label key={m.id} className={`board-choice${mapId === m.id ? " on" : ""}`}>
              <input
                type="radio"
                name="map"
                checked={mapId === m.id}
                onChange={() => setMapId(m.id)}
              />
              <span className="board-swatches" aria-hidden="true">
                {m.groups.map((g) => (
                  <span key={g.id} style={{ background: g.color }} />
                ))}
              </span>
              <span className="board-choice-name">{m.name}</span>
            </label>
          ))}
        </div>
      </section>

      <section className="setup-section" aria-labelledby="rules-h">
        {/* Rule texts name the map's own rest corner (Town Square, Chai Dhaba, ...). */}
        <h2 id="rules-h">Rules</h2>
        <div className="choice-row">
          {estates.PRESETS.map((p) => (
            <label key={p.id} className={`pill-choice${presetId === p.id && !custom ? " on" : ""}`}>
              <input
                type="radio"
                name="preset"
                checked={presetId === p.id && !custom}
                onChange={() => {
                  setPresetId(p.id);
                  setTweaks({});
                }}
              />
              {p.name}
            </label>
          ))}
        </div>
        {custom && (
          <p className="custom-note">
            <span className="pill-choice on static">
              Custom (changed from {estates.getPreset(presetId)?.name ?? presetId})
            </span>
            <button type="button" className="link-button" onClick={() => setTweaks({})}>
              Reset to {estates.getPreset(presetId)?.name ?? presetId}
            </button>
          </p>
        )}
        <details className="customise">
          <summary>Customise rules</summary>
          {RULE_GROUPS.map((g) => (
            <fieldset key={g.title} className="rule-group">
              <legend>{g.title}</legend>
              {g.rules.map((r) => (
                <RuleControl
                  key={r.key}
                  meta={named(r)}
                  value={rules[r.key]}
                  onChange={(v) => setRule(r.key, v)}
                />
              ))}
            </fieldset>
          ))}
        </details>
      </section>

      <section className="setup-section" aria-labelledby="players-h">
        <h2 id="players-h">Players</h2>
        <ol className="player-rows">
          {players.map((p) => (
            <li
              key={p.key}
              className="player-row"
              style={{ "--who": PLAYER_COLORS[p.token] } as CSSProperties}
            >
              <TokenPicker value={p.token} onChange={(token) => updatePlayer(p.key, { token })} />
              <input
                className="name-input"
                aria-label="Name"
                value={p.name}
                maxLength={16}
                onChange={(e) => updatePlayer(p.key, { name: e.target.value })}
              />
              <span
                className="segmented"
                role="radiogroup"
                aria-label={`${p.name || "Player"} is played by`}
              >
                <label className={p.human ? "on" : ""}>
                  <input
                    type="radio"
                    checked={p.human}
                    onChange={() => updatePlayer(p.key, { human: true })}
                  />
                  Human
                </label>
                <label className={!p.human ? "on" : ""}>
                  <input
                    type="radio"
                    checked={!p.human}
                    onChange={() => updatePlayer(p.key, { human: false })}
                  />
                  Bot
                </label>
              </span>
              {!p.human && (
                <span
                  className="segmented level"
                  role="radiogroup"
                  aria-label={`${p.name || "Bot"}'s level`}
                >
                  {LEVELS.map((l) => (
                    <label key={l.id} className={p.level === l.id ? "on" : ""}>
                      <input
                        type="radio"
                        checked={p.level === l.id}
                        onChange={() => updatePlayer(p.key, { level: l.id })}
                      />
                      {l.label}
                    </label>
                  ))}
                </span>
              )}
              <button
                type="button"
                className="icon-button"
                aria-label={`Remove ${p.name || "player"}`}
                disabled={players.length <= 2}
                onClick={() => setPlayers((ps) => ps.filter((x) => x.key !== p.key))}
              >
                ×
              </button>
            </li>
          ))}
        </ol>
        {players.length < 8 && (
          <button type="button" className="button" onClick={addPlayer}>
            Add player
          </button>
        )}
        <p className="setup-note">
          Two to eight players. Bots play on their own; humans share this device. Easy bots play it
          safe and never offer trades; Hard bots build sooner and keep their houses when short of
          cash.
        </p>
      </section>

      <details className="setup-section advanced">
        <summary>Advanced</summary>
        <label className="seed">
          Seed (the same seed and players replay the same dice)
          <input value={seed} onChange={(e) => setSeed(e.target.value)} placeholder="Random" />
        </label>
      </details>

      <footer className="setup-start">
        {problems.length > 0 && <p className="setup-problems">{problems.join(" ")}</p>}
        <button
          type="button"
          className="button primary big"
          onClick={start}
          disabled={problems.length > 0}
        >
          Start game
        </button>
      </footer>
    </main>
  );
}

/** Piece and colour. `taken` (online lobby): pieces other players have, by token, with their name. */
export function TokenPicker({
  value,
  onChange,
  taken,
}: {
  value: number;
  onChange: (token: number) => void;
  taken?: ReadonlyMap<number, string>;
}) {
  return (
    <details className="token-picker">
      <summary aria-label={`Token: ${PIECE_NAMES[PIECES[value] ?? "star"]}`}>
        <PieceIcon
          piece={PIECES[value] ?? "star"}
          color={PLAYER_COLORS[value] ?? "#888"}
          label=""
          decorative
        />
      </summary>
      <div className="token-options">
        {PIECES.map((piece, i) => (
          <button
            key={piece}
            type="button"
            className={i === value ? "on" : ""}
            disabled={i !== value && taken?.has(i)}
            aria-label={
              i !== value && taken?.has(i)
                ? `${PIECE_NAMES[piece]}, ${taken.get(i)} has it`
                : `${PIECE_NAMES[piece]}`
            }
            onClick={(e) => {
              onChange(i);
              (e.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute(
                "open",
              );
            }}
          >
            <PieceIcon piece={piece} color={PLAYER_COLORS[i] ?? "#888"} label="" decorative />
          </button>
        ))}
      </div>
    </details>
  );
}

export function RuleControl({
  meta,
  value,
  onChange,
}: {
  meta: RuleMeta;
  value: unknown;
  onChange: (v: Rules[keyof Rules]) => void;
}) {
  if (meta.kind === "toggle") {
    return (
      <label className="rule toggle">
        <input
          type="checkbox"
          checked={value === true}
          onChange={(e) => onChange(e.target.checked as never)}
        />
        <span className="rule-text">
          <span className="rule-label">{meta.label}</span>
          <span className="rule-hint">{meta.hint}</span>
        </span>
      </label>
    );
  }
  const off = meta.nullable && value === null;
  const shown = typeof value === "number" ? (meta.percent ? Math.round(value * 100) : value) : "";
  return (
    <div className="rule number">
      <span className="rule-text">
        <span className="rule-label">{meta.label}</span>
        <span className="rule-hint">{meta.hint}</span>
      </span>
      <span className="rule-input">
        {meta.nullable && (
          <label className="rule-off">
            <input
              type="checkbox"
              checked={!off}
              onChange={(e) => onChange((e.target.checked ? 30 : null) as never)}
            />
            On
          </label>
        )}
        {!off && (
          <input
            type="number"
            aria-label={meta.label}
            min={meta.percent ? meta.min * 100 : meta.min}
            max={meta.percent ? meta.max * 100 : meta.max}
            step={meta.percent ? meta.step * 100 : meta.step}
            value={shown}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (!Number.isFinite(n)) return;
              onChange((meta.percent ? n / 100 : n) as never);
            }}
          />
        )}
        {meta.percent && !off && <span>%</span>}
      </span>
    </div>
  );
}
