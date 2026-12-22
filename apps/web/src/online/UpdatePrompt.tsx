import { dismissMismatch, reloadToNewVersion, useVersionMismatch } from "../app/version";
import "./online.css";

/** Online screens: the server runs another version than this app, so offer to load the new one. */
export function UpdatePrompt() {
  const { outdated, reload } = useVersionMismatch();
  if (!outdated) return null;
  return (
    <div className="conn-banner update-prompt" role="status">
      <span>
        {reload === "notReady"
          ? "The new version isn't quite ready. Try again in a minute."
          : "New version available."}
      </span>
      <span className="update-actions">
        <button
          type="button"
          className="button small primary"
          disabled={reload === "working"}
          onClick={() => void reloadToNewVersion()}
        >
          {reload === "working" ? "Loading…" : reload === "notReady" ? "Try again" : "Reload"}
        </button>
        <button type="button" className="button small" onClick={dismissMismatch}>
          Later
        </button>
      </span>
    </div>
  );
}
