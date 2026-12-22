import { estates } from "@game/engine";
import { useEffect, useMemo, useState } from "react";
import { promptInstall, restartToUpdate, usePwa } from "../app/pwa";
import { navigate } from "../app/router";
import { describeSave, downloadSave, saves, type SavedGameInfo } from "../app/saves";
import { describeLastGame, loadLastGame, startGame } from "../app/last-game";
import { setCurrentGame } from "../app/session";
import { getSettings, updateSettings, useSettings } from "../app/settings";
import { VERSION_LABEL } from "../app/version";
import { markNewsSeen, useUnseenNews } from "../app/whats-new";
import { Rosette, Skyline } from "../screen/art/Art";
import { PieceIcon } from "../screen/art/Pieces";
import { PIECES, PLAYER_COLORS } from "../screen/theme";
import "../screen/overlays.css";
import { IosInstallHelp } from "./InstallHelp";
import { WhatsNew } from "./WhatsNew";
import "./screens.css";

/** Counts this page load as one visit to Home (for the install note), once. */
let visitCounted = false;
function countVisit() {
  if (visitCounted) return;
  visitCounted = true;
  updateSettings({ visits: getSettings().visits + 1 });
}

/** "5 minutes ago", "yesterday"… */
export function savedAgo(savedAt: number, now: number): string {
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  const minutes = Math.round((savedAt - now) / 60_000);
  if (Math.abs(minutes) < 1) return "just now";
  if (Math.abs(minutes) < 60) return rtf.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return rtf.format(hours, "hour");
  return rtf.format(Math.round(hours / 24), "day");
}

/** The autosave, once read: null when there is none (or storage is blocked). */
function useSavedGame(): [SavedGameInfo | null | undefined, number, () => void] {
  const [info, setInfo] = useState<SavedGameInfo | null | undefined>(undefined);
  const [readAt, setReadAt] = useState(0);
  useEffect(() => {
    let live = true;
    saves()
      .load()
      .catch(() => null)
      .then((record) => {
        if (!live) return;
        setInfo(record ? describeSave(record) : null);
        setReadAt(Date.now());
      });
    return () => {
      live = false;
    };
  }, []);
  const remove = () => {
    setInfo(null);
    void saves()
      .remove()
      .catch(() => {});
  };
  return [info, readAt, remove];
}

/** Home: continue the saved game, start one, or watch the bots play one. */
export function Home() {
  const [saved, readAt, removeSave] = useSavedGame();
  const pwa = usePwa();
  const settings = useSettings();
  const [iosHelp, setIosHelp] = useState(false);
  const news = useUnseenNews();
  useEffect(countVisit, []);
  const install = () => (pwa.install === "ios" ? setIosHelp(true) : void promptInstall());
  // The one-time install note (proposal 0002 §6): earned by starting a game or coming back.
  const nudge =
    !!pwa.install &&
    !settings.installNudgeDismissed &&
    (settings.playedOnce || settings.visits >= 2);
  const watch = () => {
    const seed = Math.random().toString(36).slice(2, 8);
    navigate(`/game?seed=${seed}&players=4&map=classic&preset=classic`);
  };
  const resume = () => {
    if (!saved?.ok) return;
    const { setup, tokens, log } = saved.record;
    setCurrentGame({ setup, tokens, log });
    navigate("/game");
  };
  const canContinue = saved?.ok === true;
  const last = useMemo(() => loadLastGame(), []);
  const playAgain = () => {
    if (!last) return;
    startGame(last);
    navigate("/game");
  };
  return (
    <main className="home">
      <div className="home-card">
        <div className="home-pieces" aria-hidden="true">
          {PIECES.slice(0, 6).map((p, i) => (
            <PieceIcon key={p} piece={p} color={PLAYER_COLORS[i] ?? "#888"} label="" decorative />
          ))}
        </div>
        <h1 className="home-logo">WayPlay</h1>
        <p className="home-lead">
          Buy streets, build them up and collect rent until everyone else runs out of money. Play on
          one device with friends, against bots, or online with friends anywhere.
        </p>
        {saved?.ok && (
          <section className="home-continue" aria-label="Saved game">
            <button type="button" className="button primary big" onClick={resume}>
              Continue game
            </button>
            <p className="home-saved">
              {saved.mapName} board, round {saved.round}. {saved.players}. Saved{" "}
              {savedAgo(saved.record.savedAt, readAt)}.
            </p>
          </section>
        )}
        {saved && !saved.ok && (
          <section className="home-continue old" role="status" aria-label="Saved game">
            <p>This saved game was made with an older version and can't be continued.</p>
            <div className="home-actions">
              <button type="button" className="button" onClick={() => downloadSave(saved.record)}>
                Download game file
              </button>
              <button type="button" className="button danger" onClick={removeSave}>
                Delete
              </button>
            </div>
          </section>
        )}
        {saved !== undefined && (
          <div className="home-actions">
            <button
              type="button"
              className={`button big${canContinue ? "" : " primary"}`}
              onClick={() => navigate("/new")}
            >
              New game
            </button>
            {last && (
              <button type="button" className="button big" onClick={playAgain}>
                Play again
              </button>
            )}
            <button type="button" className="button big" onClick={() => navigate("/online")}>
              Play online
            </button>
            <button type="button" className="button big" onClick={watch}>
              Watch the bots play
            </button>
          </div>
        )}
        {last && saved !== undefined && (
          <p className="home-note">Play again: {describeLastGame(last)}.</p>
        )}
        {canContinue && <p className="home-note">A new game replaces the saved one.</p>}
        {nudge && (
          <section className="home-nudge" aria-label="Install the app">
            <p>Install WayPlay to play offline, with no browser bar in the way.</p>
            <div className="home-actions">
              <button type="button" className="button primary" onClick={install}>
                Install
              </button>
              <button
                type="button"
                className="button"
                onClick={() => updateSettings({ installNudgeDismissed: true })}
              >
                Not now
              </button>
            </div>
          </section>
        )}
        <div className="home-links">
          {pwa.install && !nudge && (
            <button type="button" className="button home-install" onClick={install}>
              Install the app, play offline
            </button>
          )}
          <button type="button" className="button" onClick={() => navigate("/how-to-play")}>
            How to play
          </button>
          <button type="button" className="button" onClick={() => navigate("/settings")}>
            Settings
          </button>
        </div>
        {pwa.updateReady && (
          <p className="home-update" role="status">
            A new version is ready.{" "}
            <button type="button" className="button small" onClick={restartToUpdate}>
              Restart to update
            </button>
          </p>
        )}
        <p className="home-maps">
          Boards:{" "}
          {Object.values(estates.BUILT_IN_MAPS)
            .map((m) => m.name)
            .join(" and ")}
          <Rosette className="home-rosette" />
        </p>
        <p className="home-version">{VERSION_LABEL}</p>
        <Skyline className="home-art" />
      </div>
      {news && <WhatsNew onClose={markNewsSeen} />}
      {iosHelp && <IosInstallHelp onClose={() => setIosHelp(false)} />}
    </main>
  );
}
