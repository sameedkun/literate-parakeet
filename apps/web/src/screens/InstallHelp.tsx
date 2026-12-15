import "../screen/overlays.css";

/** iOS Safari has no install prompt: how to add the app from the Share menu. */
export function IosInstallHelp({ onClose }: { onClose: () => void }) {
  return (
    <div className="handover" role="dialog" aria-modal="true" aria-labelledby="ios-title">
      <div className="handover-card">
        <h2 id="ios-title">Install Estates</h2>
        <p>
          Tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. It then opens like
          an app and works offline.
        </p>
        <button type="button" className="button primary" autoFocus onClick={onClose}>
          OK
        </button>
      </div>
    </div>
  );
}
