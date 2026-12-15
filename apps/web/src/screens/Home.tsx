import { estates } from "@game/engine";
import { useEffect, useState } from "react";
import { promptInstall, restartToUpdate, usePwa } from "../app/pwa";
import { navigate } from "../app/router";
import { describeSave, downloadSave, saves, type SavedGameInfo } from "../app/saves";
import { setCurrentGame } from "../app/session";
import { Rosette, Skyline } from "../screen/art/Art";
import { PieceIcon } from "../screen/art/Pieces";
import { PIECES, PLAYER_COLORS } from "../screen/theme";
import "../screen/overlays.css";
import "./screens.css";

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
  const [iosHelp, setIosHelp] = useState(false);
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
            <button type="button" className="button big" onClick={() => navigate("/online")}>
              Play online
            </button>
            <button type="button" className="button big" onClick={watch}>
              Watch the bots play
            </button>
          </div>
        )}
        {canContinue && <p className="home-note">A new game replaces the saved one.</p>}
        {pwa.install && (
          <button
            type="button"
            className="button home-install"
            onClick={() => (pwa.install === "ios" ? setIosHelp(true) : void promptInstall())}
          >
            Install the app, play offline
          </button>
        )}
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
        <Skyline className="home-art" />
      </div>
      {iosHelp && (
        <div className="handover" role="dialog" aria-modal="true" aria-labelledby="ios-title">
          <div className="handover-card">
            <h2 id="ios-title">Install Estates</h2>
            <p>
              Tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. It then opens
              like an app and works offline.
            </p>
            <button
              type="button"
              className="button primary"
              autoFocus
              onClick={() => setIosHelp(false)}
            >
              OK
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
