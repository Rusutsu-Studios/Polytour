import { type ReactNode, useState } from "react";
import { en, useLocale } from "../../i18n.js";
import { updateSettings, useSettings } from "../../settings/store.js";
import { Question } from "../AbsentPlayers.js";
import ActionButton from "../ActionButton.js";
import Icon, { type IconName } from "../Icon.js";
import { useFullscreen } from "../VideoSettings.js";
import { useAwake } from "./useAwake.js";
import "./TvBar.css";

function BarButton({
  icon,
  label,
  ...props
}: {
  icon: IconName | ReactNode;
  label: string;
  pressed?: boolean;
  expanded?: boolean;
  first?: boolean;
  /** Why it can do nothing now, if so. */
  blocked?: string;
  onClick: () => void;
}) {
  const { pressed, expanded, first, blocked, onClick } = props;
  return (
    <ActionButton
      type="button"
      className="toy-button"
      aria-pressed={pressed}
      aria-expanded={expanded}
      data-tv-first={first || undefined}
      disabled={Boolean(blocked)}
      disabledReason={blocked}
      onClick={onClick}
    >
      {typeof icon === "string" ? (
        <Icon name={icon as IconName} size={30} />
      ) : (
        icon
      )}
      <span>{label}</span>
    </ActionButton>
  );
}

/**
 * The few buttons of a television during a match. They drop from the top edge
 * for somebody who touches the remote or the mouse, and leave the board alone
 * the rest of the time.
 */
export default function TvBar({
  answers,
  first,
  joinOpen,
  requests,
  onJoin,
  onMenu,
  modes,
  onLeave,
}: {
  /** This television takes the answers of somebody: they can also pause. */
  answers: boolean;
  /** The arrows start here: this television has nothing else to press. */
  first: boolean;
  joinOpen: boolean;
  /** People at the door, whom only this television can answer: the bar stays. */
  requests: number;
  onJoin: () => void;
  onMenu: () => void;
  /** The TV mode of a player's own screen; nothing for one without a place. */
  modes: ReactNode;
  /** Takes a screen without a place away from the table. */
  onLeave: () => void;
}) {
  const { t } = useLocale();
  const { muted } = useSettings();
  const awake = useAwake();
  const fullscreen = useFullscreen();
  const [leaving, setLeaving] = useState(false);
  return (
    <nav
      className="tv-bar"
      // The way in stands over the same board, with its own button to close it.
      data-awake={(awake || requests > 0) && !joinOpen}
      aria-label={t("Télévision", "Television")}
    >
      <BarButton
        icon={muted ? "muted" : "sound"}
        label={muted ? t("Son coupé", "Muted") : t("Son", "Sound")}
        pressed={muted}
        onClick={() => updateSettings({ muted: !muted })}
      />
      {fullscreen.supported && (
        <BarButton
          icon="fullscreen"
          label={t("Plein écran", "Full screen")}
          pressed={fullscreen.active}
          blocked={fullscreen.blocked}
          onClick={() => void fullscreen.toggle()}
        />
      )}
      <BarButton
        icon="people"
        label={
          requests > 0
            ? t(`Rejoindre (${requests})`, en`Join (${requests})`)
            : t("Rejoindre", "Join")
        }
        expanded={joinOpen}
        first={first}
        onClick={onJoin}
      />
      <BarButton
        icon={answers ? "pause" : "settings"}
        label={answers ? t("Pause", "Pause") : t("Réglages", "Settings")}
        onClick={onMenu}
      />
      {modes || (
        <BarButton
          icon="exit"
          label={t("Quitter", "Leave")}
          onClick={() => setLeaving(true)}
        />
      )}
      {leaving && (
        <Question
          title={t("Quitter la table ?", "Leave the table?")}
          onCancel={() => setLeaving(false)}
        >
          <p>
            {t(
              "La partie continue sans la télé. Le code de la salle permet d’y revenir.",
              "The game goes on without the TV. The room code brings it back.",
            )}
          </p>
          <div className="tv-leave-actions">
            <button
              type="button"
              className="button primary"
              data-safe
              onClick={() => setLeaving(false)}
            >
              {t("Rester", "Stay")}
            </button>
            <button type="button" className="button" onClick={onLeave}>
              {t("Quitter", "Leave")}
            </button>
          </div>
        </Question>
      )}
    </nav>
  );
}
