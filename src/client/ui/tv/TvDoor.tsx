import type { LobbyState } from "../../../shared/protocol/index.js";
import { en, translate as t } from "../../i18n.js";
import ActionButton from "../ActionButton.js";
import Icon from "../Icon.js";
import "./TvDoor.css";

/** A television at the door of a locked room, until its leader lets it in. */
export default function TvDoor({
  lobby,
  onLeave,
}: {
  lobby: LobbyState | null;
  onLeave: () => void;
}) {
  const leader =
    lobby?.seats.find((entry) => entry.seat === lobby.hostSeat)?.name ??
    t("Le chef de salle", "The room leader");
  return (
    <section className="tv-page tv-door">
      <Icon name="tv" size={150} />
      <div role="status">
        <h1>
          {t(
            `${leader} doit accepter cette télé.`,
            en`${leader} needs to let this TV in.`,
          )}
        </h1>
        <p>
          {t(
            "La table s’affichera ici toute seule.",
            "The table will show here by itself.",
          )}
        </p>
      </div>
      <ActionButton
        type="button"
        className="button secondary"
        data-tv-first
        onClick={onLeave}
      >
        {t("Choisir une autre table", "Choose another table")}
      </ActionButton>
    </section>
  );
}
