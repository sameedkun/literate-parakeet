import { Volume2, VolumeX } from "lucide-react";
import { updateSettings, useSettings } from "../app/settings";
import { play, unlockAudio, useAudioState } from "../app/sound";

/**
 * The mute button, always in the game screen's top bar. Until the browser allows sound (before
 * the first tap) it shows as off; tapping it then turns sound on.
 */
export function SoundButton() {
  const settings = useSettings();
  const audio = useAudioState();
  if (audio === "unsupported") return null;
  const on = !settings.soundMuted && settings.soundVolume > 0 && audio === "ready";
  const label =
    audio === "locked" && !settings.soundMuted
      ? "Sound off until you tap: turn on"
      : on
        ? "Mute sound"
        : "Turn sound on";
  return (
    <button
      type="button"
      className={`button small sound-button${on ? "" : " off"}`}
      aria-label={label}
      title={label}
      aria-pressed={!on}
      data-no-click-sound
      onClick={() => {
        unlockAudio();
        if (on) updateSettings({ soundMuted: true });
        else {
          updateSettings({ soundMuted: false, soundVolume: settings.soundVolume || 0.7 });
          // A tick to confirm (after the context has had a moment to start).
          setTimeout(() => play("chat"), 60);
        }
      }}
    >
      {on ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
    </button>
  );
}
