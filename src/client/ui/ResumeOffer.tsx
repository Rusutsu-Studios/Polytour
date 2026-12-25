import { useId } from "react";
import type { LobbyState } from "../../shared/protocol/index.js";
import { useLocale } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import Icon from "./Icon.js";
import "./ResumeOffer.css";

/**
 * The way back into the last room of a player who closed their tab or quit a
 * match. It stands where the pieces do, so nothing on the page moves when it
 * arrives.
 */
export default function ResumeOffer({
  name,
  status,
  code,
  disabled,
  onResume,
  onDecline,
}: {
  /** Who the player is in that room: one browser can hold several seats. */
  name: string;
  status: LobbyState["status"];
  /** Null when the page already names the room, or when it must stay hidden. */
  code: string | null;
  disabled: boolean;
  onResume: () => void;
  /** The player gives this seat up: it is never offered again. */
  onDecline: () => void;
}) {
  const { t } = useLocale();
  const titleId = useId();
  const titles = {
    lobby: t("Votre salle est ouverte", "Your room is open"),
    playing: t("Partie en cours", "Game in progress"),
    finished: t("Partie terminée", "Game over"),
  };
  return (
    <section className="resume-offer" aria-labelledby={titleId}>
      <div>
        <h2 id={titleId}>{titles[status]}</h2>
        <p>
          {code !== null && <strong>{code}</strong>}
          <span>{name}</span>
        </p>
      </div>
      <ActionButton
        type="button"
        className="button ink"
        disabled={disabled}
        onClick={onResume}
      >
        {status === "playing"
          ? t("Reprendre la partie", "Resume game")
          : t("Revenir dans la salle", "Return to the room")}
      </ActionButton>
      <button
        type="button"
        className="icon-button"
        aria-label={t(
          "Ne plus proposer cette partie",
          "Stop offering this game",
        )}
        title={t("Ne plus proposer cette partie", "Stop offering this game")}
        disabled={disabled}
        onClick={onDecline}
      >
        <Icon name="close" size={18} />
      </button>
    </section>
  );
}
