import type { PublicState } from "../../../shared/engine/index.js";
import { en, ofName, useLocale } from "../../i18n.js";
import Icon from "../Icon.js";
import PlayerAvatar from "../PlayerAvatar.js";
import "./TvTurn.css";

/**
 * A pause, or the vote for one, on a television that answers for nobody: it
 * says where the room stands and leaves the board in sight.
 */
export default function TvPause({ state }: { state: PublicState }) {
  const { t } = useLocale();
  const { pause } = state;
  if (!pause) return null;
  const name =
    state.players.find((player) => player.seat === pause.requestedBy)?.name ??
    "";
  return (
    <section className="tv-turn tv-pause" aria-live="polite">
      <span className="tv-pause-sign" aria-hidden="true">
        <Icon name="pause" size={52} />
      </span>
      <div className="tv-turn-text">
        <strong>
          {pause.kind === "paused"
            ? t("Partie en pause", "Game paused")
            : t(`${name} demande une pause`, en`${name} asks for a pause`)}
        </strong>
        <span>
          {pause.kind === "paused" && pause.unattended
            ? t(
                "Il n’y avait plus personne. Reprenez depuis un téléphone ou un PC.",
                "Nobody was left. Resume from a phone or PC.",
              )
            : pause.kind === "paused"
              ? t(
                  `Pause ${ofName(name)}. Reprise depuis un téléphone ou un PC.`,
                  en`${name}’s pause. Resume from a phone or PC.`,
                )
              : t("Répondez sur votre appareil", "Answer on your own device")}
        </span>
      </div>
      {pause.kind === "vote" && (
        <ul className="tv-votes">
          {pause.requiredSeats.map((seat) => {
            const accepted = pause.acceptedSeats.includes(seat);
            return (
              <li
                key={seat}
                data-accepted={accepted}
                aria-label={`${state.players.find((player) => player.seat === seat)?.name} : ${accepted ? t("d’accord", "agreed") : t("en attente", "waiting")}`}
              >
                <PlayerAvatar seat={seat} mood={accepted ? "joy" : "calm"} />
                {accepted && <Icon name="check" size={20} />}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
