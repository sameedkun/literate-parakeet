import { estates } from "@game/engine";
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { restartToUpdate, usePwa } from "../app/pwa";
import { navigate } from "../app/router";
import { setCurrentGame } from "../app/session";
import { Undo2 } from "lucide-react";
import { SoundSetting } from "./SoundButton";
import { describeAction } from "../game/describe";
import { errorText } from "../game/errors";
import { money, tileName } from "../game/format";
import { gameInsights } from "../game/insights";
import { resignNote, resultLine } from "../game/results";
import { Awards, WorthChart } from "./ResultsExtras";
import { gameStats } from "@game/server/protocol";
import type { GameStore, Snapshot } from "../game/store";
import { PIECE_NAMES, PieceIcon } from "./art/Pieces";
import { playerColor, playerPiece } from "./theme";
import "./overlays.css";

type Action = estates.EstatesAction;

/**
 * Manage (proposal 0002 §3): the player's properties grouped by colour, with build, sell,
 * mortgage and pay off beside each. A disabled button says why, in the engine's words.
 */
export function ManageSheet({
  snap,
  store,
  onClose,
}: {
  snap: Snapshot;
  store: GameStore;
  onClose: () => void;
}) {
  const s = snap.committed;
  const actor = snap.human?.actor;
  const [problem, setProblem] = useState<string | null>(null);
  if (!actor) return null;
  const map = s.config.map;
  const mine = Object.entries(s.properties)
    .filter(([, ps]) => ps.owner === actor)
    .map(([i]) => Number(i));
  const groups = [
    ...map.groups.map((g) => ({
      name: g.name,
      color: g.color,
      tiles: mine.filter((i) => {
        const t = map.tiles[i];
        return t?.kind === "property" && t.group === g.id;
      }),
    })),
    {
      name: "Stations",
      color: "var(--corner)",
      tiles: mine.filter((i) => map.tiles[i]?.kind === "transit"),
    },
    {
      name: "Utilities",
      color: "var(--corner)",
      tiles: mine.filter((i) => map.tiles[i]?.kind === "utility"),
    },
  ].filter((g) => g.tiles.length > 0);
  const me = s.players.find((p) => p.id === actor);
  const run = (a: Action) => {
    const code = store.act(a, actor);
    setProblem(code ? errorText(code, a) : null);
  };
  const button = (a: Action, text: string) => {
    const code = store.check(a, actor);
    return (
      <button
        type="button"
        className="button small"
        disabled={!!code}
        title={code ? errorText(code, a) : undefined}
        onClick={() => run(a)}
      >
        {text}
        {code && <span className="visually-hidden">: {errorText(code, a)}</span>}
      </button>
    );
  };
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet manage"
        role="dialog"
        aria-modal="true"
        aria-label="Manage your properties"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="sheet-head">
          <h2>Your properties</h2>
          <span className="num">Cash {money(s, me?.cash ?? 0)}</span>
          <UndoButton snap={snap} store={store} />
          <button type="button" className="button" onClick={onClose}>
            Done
          </button>
        </header>
        {groups.length === 0 && <p className="empty">You don't own anything yet.</p>}
        {groups.map((g) => (
          <section
            key={g.name}
            className="manage-group"
            style={{ "--group": g.color } as CSSProperties}
          >
            <h3>{g.name}</h3>
            {g.tiles.map((i) => {
              const ps = s.properties[i];
              const t = map.tiles[i];
              const group =
                t?.kind === "property" ? map.groups.find((x) => x.id === t.group) : undefined;
              const state = ps?.mortgaged
                ? "Mortgaged"
                : ps && ps.buildings > 0
                  ? ps.buildings === 5
                    ? "Hotel"
                    : `${ps.buildings} ${ps.buildings === 1 ? "house" : "houses"}`
                  : t?.kind === "property"
                    ? "No buildings"
                    : "";
              return (
                <div key={i} className="manage-row">
                  <span className="manage-name">
                    {tileName(s, i)}
                    <span className="manage-state">{state}</span>
                  </span>
                  <span className="manage-buttons">
                    {t?.kind === "property" &&
                      button(
                        { type: "build", tile: i },
                        `Build (${money(s, group?.houseCost ?? 0)})`,
                      )}
                    {t?.kind === "property" &&
                      ps &&
                      ps.buildings > 0 &&
                      button({ type: "sellBuilding", tile: i }, "Sell one")}
                    {ps?.mortgaged
                      ? button({ type: "unmortgage", tile: i }, "Pay off")
                      : button(
                          { type: "mortgage", tile: i },
                          `Mortgage (+${money(s, t && "price" in t ? estates.mortgageValue(t) : 0)})`,
                        )}
                  </span>
                </div>
              );
            })}
          </section>
        ))}
        {problem && <p className="actions-problem">{problem}</p>}
      </div>
    </div>
  );
}

/**
 * Undo (proposal 0002 §9): takes back the acting player's latest build, sale or mortgage. Shown
 * only while there is one to take back.
 */
export function UndoButton({ snap, store }: { snap: Snapshot; store: GameStore }) {
  const undo = snap.undo;
  if (!undo || snap.animating) return null;
  const what = describeAction(snap.committed, undo.actor, undo.action);
  return (
    <button
      type="button"
      className="button undo"
      title={`Undo: ${what}`}
      aria-label={`Undo: ${what}`}
      onClick={() => store.undo()}
    >
      <Undo2 aria-hidden="true" size={18} /> Undo
    </button>
  );
}

/** Asked when the browser's Back button would leave a game that can't be saved (storage blocked). */
export function LeaveGame({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  return (
    <div className="handover" role="dialog" aria-modal="true" aria-labelledby="leave-title">
      <div className="handover-card">
        <h2 id="leave-title">Leave game?</h2>
        <p>Your browser is blocking storage, so this game can't be saved: leaving ends it.</p>
        <div className="menu-confirm">
          <button type="button" className="button primary" autoFocus onClick={onStay}>
            Keep playing
          </button>
          <button type="button" className="button danger" onClick={onLeave}>
            Leave game
          </button>
        </div>
      </div>
    </div>
  );
}

/** Pass-and-play handover (proposal 0002 §4): covers the board until the right person confirms. */
export function Handover({ snap, store }: { snap: Snapshot; store: GameStore }) {
  const s = snap.committed;
  const to = s.players.find((p) => p.id === snap.handover);
  if (!to) return null;
  const color = playerColor(s.players, to.id);
  return (
    <div className="handover" role="dialog" aria-modal="true" aria-labelledby="handover-title">
      <div className="handover-card" style={{ "--who": color } as CSSProperties}>
        <PieceIcon
          piece={playerPiece(s.players, to.id)}
          color={color}
          label={`${to.name}'s ${PIECE_NAMES[playerPiece(s.players, to.id)]}`}
        />
        <h2 id="handover-title">Pass to {to.name}</h2>
        <p>{to.name}: tap when you're ready.</p>
        <button
          type="button"
          className="button primary big"
          autoFocus
          onClick={() => store.confirmHandover()}
        >
          I'm {to.name}, continue
        </button>
      </div>
    </div>
  );
}

/** In-game menu (proposal 0002 §2): resume, save and exit, resign a player, end the game. */
export function GameMenu({
  snap,
  store,
  onClose,
  onEndGame,
  onSaveAndExit,
  onHelp,
  speed,
  watch,
}: {
  snap: Snapshot;
  store: GameStore;
  onClose: () => void;
  /** Opens the help sheet (shortcuts, how to play). */
  onHelp: () => void;
  /** Bot speed. */
  speed?: ReactNode;
  /** Watching bots: the form for a new game. */
  watch?: ReactNode;
  /** End now and show the standings ("Game ended early"). */
  onEndGame: () => void;
  /** Null where the game can't be saved (storage blocked, or watching). */
  onSaveAndExit: (() => void) | null;
}) {
  const s = snap.committed;
  const [resigning, setResigning] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);
  const active = s.players.filter((p) => p.status === "active" && store.isHuman(p.id));
  return (
    <MenuSheet onClose={onClose} primary="Resume">
      <MenuSettings speed={s.result ? undefined : speed} name="game" />
      {watch && (
        <section className="menu-section">
          <h3>New game</h3>
          {watch}
        </section>
      )}
      <section className="menu-section menu-buttons">
        <button type="button" className="button" onClick={onHelp}>
          Help and shortcuts
        </button>
        {onSaveAndExit && !s.result && (
          <button type="button" className="button" onClick={onSaveAndExit}>
            Save and exit
          </button>
        )}
      </section>
      {!s.result && (
        <section className="menu-section menu-danger">
          <h3>{active.length > 0 ? "Resign or end the game" : "End the game"}</h3>
          {resigning ? (
            <div className="menu-confirm">
              <p>{resignNote(s.players.find((p) => p.id === resigning)?.name ?? "")}</p>
              <button
                type="button"
                className="button danger"
                onClick={() => {
                  store.act({ type: "resign" }, resigning);
                  setResigning(null);
                  onClose();
                }}
              >
                Yes, resign {s.players.find((p) => p.id === resigning)?.name}
              </button>
              <button type="button" className="button" onClick={() => setResigning(null)}>
                Keep playing
              </button>
            </div>
          ) : ending ? (
            <div className="menu-confirm">
              <p>End this game now? You'll see the standings, and the saved game is deleted.</p>
              <button type="button" className="button danger" onClick={onEndGame}>
                End the game
              </button>
              <button type="button" className="button" onClick={() => setEnding(false)}>
                Keep playing
              </button>
            </div>
          ) : (
            <div className="menu-buttons">
              {active.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="button danger"
                  onClick={() => setResigning(p.id)}
                >
                  Resign {p.name}
                </button>
              ))}
              <button type="button" className="button danger" onClick={() => setEnding(true)}>
                End game
              </button>
            </div>
          )}
        </section>
      )}
    </MenuSheet>
  );
}

/**
 * Every menu (local, watching, online) has the same shape: the way back to the game on top,
 * settings in the middle, then other buttons, and actions that can't be undone at the bottom.
 */
export function MenuSheet({
  onClose,
  primary,
  children,
}: {
  onClose: () => void;
  primary: string;
  children: ReactNode;
}) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet menu"
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="button primary menu-primary" onClick={onClose}>
          {primary}
        </button>
        {children}
      </div>
    </div>
  );
}

/** The menus' settings: bot speed (local games) and sound. */
export function MenuSettings({ speed, name }: { speed?: ReactNode; name: string }) {
  return (
    <section className="menu-section">
      <h3>Settings</h3>
      {speed && (
        <div className="menu-setting">
          <span>Bot speed</span>
          {speed}
        </div>
      )}
      <div className="menu-setting">
        <span>Sound</span>
        <SoundSetting name={name} />
      </div>
    </section>
  );
}

/** Game over (proposal 0002 §2): the winner, the ranking, a few stats, and what next. */
export function GameOver({
  snap,
  store,
  endedEarly = false,
}: {
  snap: Snapshot;
  store: GameStore;
  /** Ended from the menu: standings by net worth at that point, no winner. */
  endedEarly?: boolean;
}) {
  const s = snap.committed;
  const stats = useMemo(() => gameStats(snap.setup, store.actionLog), [snap.setup, store]);
  const insights = useMemo(() => gameInsights(snap.setup, store.actionLog), [snap.setup, store]);
  const winner = stats.ranking[0];
  const pwa = usePwa();
  const rematch = () => {
    const source = {
      setup: { ...snap.setup, seed: Math.random().toString(36).slice(2, 10) },
      tokens: snap.tokens,
    };
    setCurrentGame(source);
    store.newGame(source);
    if (snap.paused) store.resume(); // ending early pauses the game
  };
  return (
    <div className="handover gameover" role="dialog" aria-modal="true" aria-labelledby="over-title">
      <div
        className="handover-card wide"
        style={{ "--who": playerColor(s.players, winner?.id) } as CSSProperties}
      >
        {winner && (
          <PieceIcon
            piece={playerPiece(s.players, winner.id)}
            color={playerColor(s.players, winner.id)}
            label=""
            decorative
          />
        )}
        <h2 id="over-title">
          {endedEarly ? "Game ended early" : winner ? `${winner.name} won` : "Game over"}
        </h2>
        <p>
          {endedEarly
            ? `Standings by net worth in round ${s.round}${winner ? `: ${winner.name} was ahead` : ""}.`
            : resultLine(s)}
        </p>
        <table className="ranking">
          <thead>
            <tr>
              <th scope="col">Player</th>
              <th scope="col">Net worth</th>
              <th scope="col">Rent in</th>
              <th scope="col">Rent out</th>
              <th scope="col">Turns in jail</th>
            </tr>
          </thead>
          <tbody>
            {stats.ranking.map((r, i) => (
              <tr key={r.id}>
                <th scope="row">
                  {i + 1}. {r.name}
                  {r.outRound !== null && <span className="out"> (out in round {r.outRound})</span>}
                </th>
                <td className="num">{money(s, r.netWorth)}</td>
                <td className="num">{money(s, r.rentCollected)}</td>
                <td className="num">{money(s, r.rentPaid)}</td>
                <td className="num">{r.jailTurns}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {stats.topEarner && (
          <p>
            Most rent: {tileName(s, stats.topEarner.tile)}, {money(s, stats.topEarner.rent)}.
          </p>
        )}
        <WorthChart state={s} rounds={insights.rounds} series={insights.series} />
        <Awards state={s} awards={insights.awards} />
        {pwa.updateReady && (
          <p role="status">
            A new version is ready.{" "}
            <button type="button" className="button small" onClick={restartToUpdate}>
              Restart to update
            </button>
          </p>
        )}
        <div className="menu-row">
          <button type="button" className="button primary big" onClick={rematch}>
            Rematch
          </button>
          <button type="button" className="button" onClick={() => navigate("/new")}>
            New game
          </button>
          <button type="button" className="button" onClick={() => navigate("/")}>
            Home
          </button>
        </div>
      </div>
    </div>
  );
}
