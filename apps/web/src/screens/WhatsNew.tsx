import { useEffect } from "react";
import { BUILD_INFO } from "../app/version";
import { minorOf, NOTES } from "../app/whats-new";
import "../screen/overlays.css";

/** What changed for players in this version; opens once on Home after an update, or from Settings. */
export function WhatsNew({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const minor = minorOf(BUILD_INFO.version);
  return (
    <div className="handover" role="dialog" aria-modal="true" aria-labelledby="news-title">
      <div className="handover-card whats-new">
        <h2 id="news-title">What's new in v{minor}</h2>
        <ul>
          {(NOTES[minor] ?? []).map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
        <button type="button" className="button primary" autoFocus onClick={onClose}>
          Got it
        </button>
      </div>
    </div>
  );
}
