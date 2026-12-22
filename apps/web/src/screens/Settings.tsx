import { useState } from "react";
import { promptInstall, restartToUpdate, usePwa } from "../app/pwa";
import { navigate } from "../app/router";
import { updateSettings, useSettings, type Settings as SettingsShape } from "../app/settings";
import { askNotifications, notificationsSupported } from "../online/turn-alerts";
import { hapticsSupported } from "../app/haptics";
import { BUILD_INFO, VERSION_LABEL } from "../app/version";
import { markNewsSeen, minorOf, NOTES } from "../app/whats-new";
import { play, SOUND_CATEGORIES, unlockAudio, useAudioState } from "../app/sound";
import { IosInstallHelp } from "./InstallHelp";
import { WhatsNew } from "./WhatsNew";
import "./screens.css";

interface Option<T> {
  id: T;
  label: string;
  hint?: string;
}

const HANDOVER: Option<SettingsShape["handover"]>[] = [
  {
    id: "turnChanges",
    label: "Turn changes only",
    hint: "A “Pass to …” screen when it's another person's turn or a trade offer reaches them.",
  },
  {
    id: "everyChange",
    label: "Every change of player",
    hint: "Also before each auction bid by a different person.",
  },
  { id: "never", label: "Never", hint: "For one person playing several seats." },
];

const SPEED: Option<SettingsShape["botSpeed"]>[] = [
  { id: "relaxed", label: "Relaxed" },
  { id: "normal", label: "Normal" },
  { id: "fast", label: "Fast" },
  { id: "instant", label: "Instant" },
];

const THEME: Option<SettingsShape["theme"]>[] = [
  { id: "system", label: "System" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

const MOTION: Option<SettingsShape["motion"]>[] = [
  { id: "system", label: "Like this device", hint: "Follows the device's reduce-motion setting." },
  { id: "reduced", label: "Reduced", hint: "No travelling tokens or tumbling dice." },
];

/** Settings (proposal 0002 §2): kept on this device and used by every game started here. */
export function Settings() {
  const settings = useSettings();
  const pwa = usePwa();
  const [iosHelp, setIosHelp] = useState(false);
  const [news, setNews] = useState(false);
  const audio = useAudioState();
  const [notifyBlocked, setNotifyBlocked] = useState(
    () => notificationsSupported() && Notification.permission === "denied",
  );
  return (
    <main className="setup settings">
      <header className="setup-head">
        <button type="button" className="button" onClick={() => navigate("/")}>
          Back
        </button>
        <h1 className="setup-title">Settings</h1>
      </header>

      <section className="setup-section" aria-labelledby="theme-h">
        <h2 id="theme-h">Appearance</h2>
        <p className="setup-note first">System follows this device's light or dark setting.</p>
        <Choices
          label="Appearance"
          name="theme"
          options={THEME}
          value={settings.theme}
          onChange={(theme) => updateSettings({ theme })}
          inline
        />
      </section>

      <section className="setup-section" aria-labelledby="handover-h">
        <h2 id="handover-h">Handover screen</h2>
        <p className="setup-note first">
          When several people share this device, a screen asks the next person to take it.
        </p>
        <Choices
          label="Handover screen"
          name="handover"
          options={HANDOVER}
          value={settings.handover}
          onChange={(handover) => updateSettings({ handover })}
        />
      </section>

      <section className="setup-section" aria-labelledby="speed-h">
        <h2 id="speed-h">Bot speed</h2>
        <Choices
          label="Bot speed"
          name="speed"
          options={SPEED}
          value={settings.botSpeed}
          onChange={(botSpeed) => updateSettings({ botSpeed })}
          inline
        />
      </section>

      <section className="setup-section" aria-labelledby="access-h">
        <h2 id="access-h">Keyboard and motion</h2>
        <label className="rule toggle">
          <input
            type="checkbox"
            checked={settings.shortcuts}
            onChange={(e) => updateSettings({ shortcuts: e.target.checked })}
          />
          <span className="rule-text">
            <span className="rule-label">Single-key shortcuts</span>
            <span className="rule-hint">
              R roll, B buy, A auction, E end turn, T trade, M manage, O who owns what, ? help. Esc
              and Tab always work.
            </span>
          </span>
        </label>
        <label className="rule toggle">
          <input
            type="checkbox"
            checked={settings.hints}
            onChange={(e) => updateSettings({ hints: e.target.checked })}
          />
          <span className="rule-text">
            <span className="rule-label">Hints for new players</span>
            <span className="rule-hint">
              A short tip the first time each kind of move comes up in a game.
              {settings.hintsSeen.length > 0 && (
                <>
                  {" "}
                  <button
                    type="button"
                    className="link-button"
                    onClick={(e) => {
                      e.preventDefault();
                      updateSettings({ hintsSeen: [], hints: true });
                    }}
                  >
                    Show them all again
                  </button>
                </>
              )}
            </span>
          </span>
        </label>
        <h3 className="settings-sub">Animations</h3>
        <Choices
          label="Animations"
          name="motion"
          options={MOTION}
          value={settings.motion}
          onChange={(motion) => updateSettings({ motion })}
        />
      </section>

      <section className="setup-section" aria-labelledby="sound-h">
        <h2 id="sound-h">Sound</h2>
        {audio === "unsupported" ? (
          <p className="setup-note first">This browser can&rsquo;t play sound.</p>
        ) : (
          <>
            <p className="setup-note first">
              All sounds are made in the browser, so they work offline. The game screen has a mute
              button at the top.
            </p>
            <label className="rule toggle">
              <input
                type="checkbox"
                checked={!settings.soundMuted}
                onChange={(e) => {
                  unlockAudio();
                  updateSettings({ soundMuted: !e.target.checked });
                }}
              />
              <span className="rule-text">
                <span className="rule-label">Sound</span>
              </span>
            </label>
            <label className="settings-volume">
              <span className="rule-label">Volume</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={Math.round(settings.soundVolume * 100)}
                disabled={settings.soundMuted}
                onChange={(e) => updateSettings({ soundVolume: Number(e.target.value) / 100 })}
                onPointerUp={() => play("buy")}
                onKeyUp={() => play("buy")}
              />
              <span className="num">{Math.round(settings.soundVolume * 100)}%</span>
            </label>
            <h3 className="settings-sub">Sounds for</h3>
            {SOUND_CATEGORIES.map((c) => (
              <label className="rule toggle" key={c.id}>
                <input
                  type="checkbox"
                  checked={!settings.soundOff.includes(c.id)}
                  disabled={settings.soundMuted}
                  onChange={(e) =>
                    updateSettings({
                      soundOff: e.target.checked
                        ? settings.soundOff.filter((x) => x !== c.id)
                        : [...settings.soundOff, c.id],
                    })
                  }
                />
                <span className="rule-text">
                  <span className="rule-label">{c.label}</span>
                  <span className="rule-hint">{c.hint}</span>
                </span>
              </label>
            ))}
          </>
        )}
        <h3 className="settings-sub">Vibration</h3>
        <label className="rule toggle">
          <input
            type="checkbox"
            checked={settings.haptics}
            disabled={!hapticsSupported()}
            onChange={(e) => updateSettings({ haptics: e.target.checked })}
          />
          <span className="rule-text">
            <span className="rule-label">Vibrate on this phone</span>
            <span className="rule-hint">
              {hapticsSupported()
                ? "A short buzz when it's your turn, when you pay rent and when you go to jail."
                : "This device or browser can't vibrate (iPhones don't allow it in the browser)."}
            </span>
          </span>
        </label>
      </section>

      <section className="setup-section" aria-labelledby="online-h">
        <h2 id="online-h">Online games</h2>
        <label className="rule toggle">
          <input
            type="checkbox"
            checked={settings.turnNotify}
            disabled={!notificationsSupported()}
            onChange={(e) => {
              const on = e.target.checked;
              if (!on) return updateSettings({ turnNotify: false });
              void askNotifications().then((ok) => {
                updateSettings({ turnNotify: ok });
                setNotifyBlocked(!ok);
              });
            }}
          />
          <span className="rule-text">
            <span className="rule-label">Notify me in the background</span>
            <span className="rule-hint">
              {!notificationsSupported()
                ? "This browser can't show notifications."
                : notifyBlocked
                  ? "The browser blocked notifications for this site. Allow them in the site settings, then try again."
                  : "A browser notification when it's your turn and this tab isn't showing."}
            </span>
          </span>
        </label>
        <label className="rule toggle">
          <input
            type="checkbox"
            checked={settings.reactions}
            onChange={(e) => updateSettings({ reactions: e.target.checked })}
          />
          <span className="rule-text">
            <span className="rule-label">Quick reactions</span>
            <span className="rule-hint">
              Emojis from other players float over the board. Off hides them and your reaction
              buttons.
            </span>
          </span>
        </label>
      </section>

      <section className="setup-section" aria-labelledby="app-h">
        <h2 id="app-h">App</h2>
        {pwa.install ? (
          <>
            <p className="setup-note first">
              Install WayPlay on this device to play offline, against bots or with friends on one
              screen.
            </p>
            <button
              type="button"
              className="button"
              onClick={() => (pwa.install === "ios" ? setIosHelp(true) : void promptInstall())}
            >
              Install the app
            </button>
          </>
        ) : (
          <p className="setup-note first">
            Installed, or this browser can't install apps. Once loaded, WayPlay keeps working
            offline in the browser too.
          </p>
        )}
        {pwa.updateReady && (
          <p className="home-update" role="status">
            A new version is ready.{" "}
            <button type="button" className="button small" onClick={restartToUpdate}>
              Restart to update
            </button>
          </p>
        )}
      </section>

      <section className="setup-section" aria-labelledby="about-h">
        <h2 id="about-h">About</h2>
        <p className="setup-note first">{VERSION_LABEL}</p>
        {NOTES[minorOf(BUILD_INFO.version)] && (
          <button type="button" className="button" onClick={() => setNews(true)}>
            What's new in v{minorOf(BUILD_INFO.version)}
          </button>
        )}
      </section>
      {news && (
        <WhatsNew
          onClose={() => {
            setNews(false);
            markNewsSeen();
          }}
        />
      )}
      {iosHelp && <IosInstallHelp onClose={() => setIosHelp(false)} />}
    </main>
  );
}

function Choices<T extends string>({
  name,
  options,
  value,
  onChange,
  inline = false,
  label,
}: {
  label: string;
  name: string;
  options: Option<T>[];
  value: T;
  onChange: (v: T) => void;
  inline?: boolean;
}) {
  return (
    <div
      className={inline ? "choice-row" : "settings-choices"}
      role="radiogroup"
      aria-label={label}
    >
      {options.map((o) => (
        <label
          key={o.id}
          className={`${inline ? "pill-choice" : "settings-choice"}${value === o.id ? " on" : ""}`}
        >
          <input
            type="radio"
            name={name}
            checked={value === o.id}
            onChange={() => onChange(o.id)}
          />
          {inline ? (
            o.label
          ) : (
            <span className="rule-text">
              <span className="rule-label">{o.label}</span>
              {o.hint && <span className="rule-hint">{o.hint}</span>}
            </span>
          )}
        </label>
      ))}
    </div>
  );
}
