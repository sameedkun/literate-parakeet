import { useSettings } from "../app/settings";
import type { Hint } from "../game/hints";
import "./overlays.css";

const SHORTCUTS: [string, string][] = [
  ["R", "Roll the dice"],
  ["B", "Buy the lot you landed on"],
  ["A", "Pass on it (auction)"],
  ["E", "End your turn"],
  ["T", "Offer a trade"],
  ["M", "Build, sell or mortgage"],
  ["O", "Who owns what"],
  ["?", "This help"],
  ["Esc", "Close a window"],
];

/** A tip for a new player, over the action buttons. */
export function HintBanner({
  hint,
  onGotIt,
  onTurnOff,
}: {
  hint: Hint;
  onGotIt: () => void;
  onTurnOff: () => void;
}) {
  return (
    <aside className="hint-banner" role="note" aria-label="Hint">
      <p>
        <strong>Tip: </strong>
        {hint.text}
      </p>
      <div className="hint-actions">
        <button type="button" className="button small primary" onClick={onGotIt}>
          Got it
        </button>
        <button type="button" className="button small" onClick={onTurnOff}>
          Turn off hints
        </button>
      </div>
    </aside>
  );
}

/** Keyboard shortcuts and where to learn the rules; opens with ? or from the Help button. */
export function HelpSheet({ onClose }: { onClose: () => void }) {
  const { shortcuts } = useSettings();
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="sheet menu help"
        role="dialog"
        aria-modal="true"
        aria-label="Help"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="help-title">Help</h2>
        <section>
          <h3>Keyboard shortcuts</h3>
          {!shortcuts && (
            <p className="menu-note">
              Single-key shortcuts are off in Settings. Esc and Tab always work.
            </p>
          )}
          <dl className="shortcuts">
            {SHORTCUTS.map(([k, what]) => (
              <div key={k}>
                <dt>
                  <kbd>{k}</kbd>
                </dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section>
          <h3>On a phone</h3>
          <p className="menu-note">
            Tap a tile for its card, pinch or double-tap the board to zoom, tap a player to see what
            they own.
          </p>
        </section>
        <a className="button" href="/how-to-play" target="_blank" rel="noreferrer">
          How to play (opens in a new tab)
        </a>
        <button type="button" className="button primary" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
