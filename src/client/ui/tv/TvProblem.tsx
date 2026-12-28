import { useLocale } from "../../i18n.js";
import type { useRoom } from "../../net/room.js";
import { Question } from "../AbsentPlayers.js";
import ActionButton from "../ActionButton.js";

/**
 * The room is gone, closed to this television or out of reach. It is said large
 * enough for the whole sofa, with the way out already under the OK button.
 */
export default function TvProblem({
  room,
  screen,
  refused,
  message,
  error,
  busy,
  onShow,
  onLeave,
}: {
  room: Pick<ReturnType<typeof useRoom>, "dismissed" | "halted" | "reconnect">;
  /** A television without a place, which the code of the room brings back. */
  screen: boolean;
  /** It was still waiting at the door of a locked room. */
  refused: boolean;
  message: string;
  /** Why showing the room again has just failed. */
  error: string | null;
  busy: boolean;
  onShow: () => void;
  onLeave: () => void;
}) {
  const { t } = useLocale();
  const removed = screen && room.dismissed && room.halted === null;
  const title =
    room.halted === "expired"
      ? t("Cette salle a expiré.", "This room has expired.")
      : room.halted === "outdated"
        ? t("Le jeu a été mis à jour.", "The game has been updated.")
        : removed
          ? refused
            ? t("Cette télé n’a pas été acceptée.", "This TV was not let in.")
            : t(
                "Cette table n’est plus sur la télé.",
                "This table is no longer on the TV.",
              )
          : room.dismissed
            ? t("Vous n’êtes plus dans la salle.", "You are out of the room.")
            : t("La télé est hors ligne.", "The TV is offline.");
  const away = screen
    ? t("Choisir une autre table", "Choose another table")
    : t("Retour à l’accueil", "Back to the home screen");
  const back =
    room.halted === "outdated"
      ? {
          label: t("Actualiser", "Refresh"),
          // The only way to a newer version for somebody with a remote.
          run: () => window.location.reload(),
        }
      : removed
        ? {
            label: refused
              ? t("Demander à nouveau", "Ask again")
              : t("Afficher à nouveau", "Show it again"),
            run: onShow,
          }
        : room.dismissed
          ? null
          : { label: t("Reconnecter", "Reconnect"), run: room.reconnect };
  return (
    // A room out of reach can turn out to be gone: the new way out takes over
    // the focus of the button it replaces.
    <Question key={title} title={title}>
      {error ? (
        <p className="seat-question-error" role="alert">
          {error}
        </p>
      ) : (
        <p role="alert">
          {removed && refused
            ? t(
                "Seul le chef de salle peut la laisser entrer.",
                "Only the room leader can let it in.",
              )
            : removed
              ? t(
                  "Le chef de salle l’a retirée de cet écran. Les joueurs continuent sans la télé.",
                  "The room leader took it off this screen. The players go on without the TV.",
                )
              : room.halted === "expired"
                ? screen
                  ? t(
                      "Ouvrez une nouvelle table, ou affichez celle de vos amis.",
                      "Open a new table, or show the one of your friends.",
                    )
                  : t(
                      "Revenez à l’accueil pour créer une partie.",
                      "Go back to the home screen to create a game.",
                    )
                : message}
        </p>
      )}
      <div className="seat-question-actions">
        {back && (
          <ActionButton
            type="button"
            className="button primary"
            data-safe
            disabled={busy}
            onClick={back.run}
          >
            {back.label}
          </ActionButton>
        )}
        <ActionButton
          type="button"
          className={back ? "button secondary" : "button primary"}
          data-safe={!back || undefined}
          disabled={busy}
          onClick={onLeave}
        >
          {away}
        </ActionButton>
      </div>
    </Question>
  );
}
