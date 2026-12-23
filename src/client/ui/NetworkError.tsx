import { translate as t } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import Icon from "./Icon.js";
import "./NetworkError.css";

export default function NetworkError({
  message,
  offline,
  leaving,
  onReconnect,
  onDismiss,
}: {
  message: string;
  offline: boolean;
  leaving: boolean;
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
          onClick={onReconnect}
          disabled={leaving}
          disabledReason={t(
            "Vous quittez la salle. Veuillez patienter.",
            "You are leaving the room. Please wait.",
          )}
        >
          {t("Reconnecter", "Reconnect")}
        </ActionButton>
      )}
      <button
        type="button"
        className="icon-button"
        aria-label={t("Fermer le message", "Dismiss message")}
        onClick={onDismiss}
      >
        <Icon name="close" size={18} />
      </button>
    </div>
  );
}
