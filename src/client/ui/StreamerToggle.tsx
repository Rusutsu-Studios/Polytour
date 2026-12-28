import { useLocale } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import Icon from "./Icon.js";

export default function StreamerToggle({
  enabled,
  onChange,
}: {
  enabled: boolean;
  /** Null while the room leader decides for everybody. */
  onChange: ((enabled: boolean) => void) | null;
}) {
  const { t } = useLocale();
  const label = t("Streamer", "Streamer");
  return (
    <ActionButton
      type="button"
      className="streamer-toggle text-button"
      aria-label={label}
      aria-pressed={enabled}
      data-help-title={label}
      data-help-message={t(
        "Masque le code de salle et de connexion. Celui du chef de salle le masque chez tout le monde.",
        "Hides the room code and masks it when joining. The room leader's hides it for everyone.",
      )}
      data-help-pin="false"
      disabled={onChange === null}
      disabledReason={t(
        "Le chef de salle a activé Streamer : le code reste masqué chez tout le monde.",
        "The room leader has turned Streamer on: the code stays hidden for everyone.",
      )}
      onClick={() => onChange?.(!enabled)}
    >
      <Icon name="camera" size={21} />
      <span>{label}</span>
    </ActionButton>
  );
}
