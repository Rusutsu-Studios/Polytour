import { useLocale } from "../i18n.js";
import { updateSettings, useSettings } from "../settings/store.js";
import PlayerCrew from "./PlayerCrew.js";
import SegmentedSetting from "./SegmentedSetting.js";
import StreamerToggle from "./StreamerToggle.js";

export type AccessibilitySettingsProps = {
  streamer: boolean;
  onStreamerChange: (enabled: boolean) => void;
};

export default function AccessibilitySettings({
  streamer,
  onStreamerChange,
}: AccessibilitySettingsProps) {
  const { t } = useLocale();
  const { reducedMotion } = useSettings();
  return (
    <>
      <div className="settings-row settings-streamer">
        <StreamerToggle enabled={streamer} onChange={onStreamerChange} />
      </div>
      <SegmentedSetting
        icon="accessibility"
        label={t("Réduire les animations", "Reduce motion")}
        options={[
          { value: "system", label: t("Système", "System") },
          { value: "on", label: t("Activé", "On") },
          { value: "off", label: t("Désactivé", "Off") },
        ]}
        value={reducedMotion}
        onChange={(value) => updateSettings({ reducedMotion: value })}
      />
      <p className="settings-description">
        {t(
          "Système suit la préférence d’animation de votre appareil et réduit aussi les animations avec Potato PC.",
          "System follows your device’s motion preference, and also reduces motion with Potato PC.",
        )}
      </p>
      {/* They move or stand still with the answer above. */}
      <div className="settings-floor">
        <PlayerCrew />
      </div>
    </>
  );
}
