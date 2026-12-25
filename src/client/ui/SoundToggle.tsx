import { useLocale } from "../i18n.js";
import { updateSettings, useSettings } from "../settings/store.js";
import Icon from "./Icon.js";

/** Mutes or restores all sound in one click, from the lobby or a match. */
export default function SoundToggle({
  compact = false,
}: {
  compact?: boolean;
}) {
  const { t } = useLocale();
  const { muted } = useSettings();
  const label = t("Couper le son", "Mute sound");
  return (
    <button
      type="button"
      className={`sound-toggle ${compact ? "game-tool-button" : "text-button"}`}
      aria-label={label}
      aria-pressed={muted}
      data-help-title={label}
      data-help-message={t(
        "Coupe la musique et les bruitages. Volumes dans Réglages, Audio.",
        "Mutes the music and the sound effects. Volumes in Settings, Audio.",
      )}
      data-help-pin="false"
      onClick={() => updateSettings({ muted: !muted })}
    >
      <Icon name={muted ? "muted" : "sound"} size={compact ? 24 : 21} />
    </button>
  );
}
