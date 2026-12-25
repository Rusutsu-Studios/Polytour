import { translate as t } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import Icon from "./Icon.js";
import "./NetworkError.css";

export default function NetworkError({
  message,
  offline,
  leaving,
  dismissed,
  onHome,
  onReconnect,
  onDismiss,
}: {
  message: string;
  offline: boolean;
  leaving: boolean;
  /** The room is gone, or closed to this player: nothing to come back to. */
  dismissed: boolean;
  onHome: () => void;
  onReconnect: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="network-error" role="alert">
      <span>{message}</span>
      {offline && (
        <ActionButton
          type="button"
          className="text-button"
          onClick={dismissed ? onHome : onReconnect}
          disabled={leaving}
          disabledReason={t(
            "Vous quittez la salle. Veuillez patienter.",
            "You are leaving the room. Please wait.",
          )}
        >
          {dismissed
            ? t("Retour à l’accueil", "Back to the home screen")
            : t("Reconnecter", "Reconnect")}
        </ActionButton>
      )}
      {/* Without this message, the room behind it looks alive. */}
      {!dismissed && (
        <button
          type="button"
          className="icon-button"
          aria-label={t("Fermer le message", "Dismiss message")}
          onClick={onDismiss}
        >
          <Icon name="close" size={18} />
        </button>
      )}
    </div>
  );
}
