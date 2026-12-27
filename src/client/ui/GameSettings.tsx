import type { CSSProperties } from "react";
import { useId } from "react";
import { BOARD_ZOOM, clampBoardZoom } from "../board-view.js";
import { useLocale } from "../i18n.js";
import { updateSettings, useSettings } from "../settings/store.js";
import ActionButton from "./ActionButton.js";
import Icon from "./Icon.js";
import PlayerCrew from "./PlayerCrew.js";
import StreamerToggle from "./StreamerToggle.js";

export type GameSettingsProps = {
  streamer: boolean;
  /** Null while the room leader decides for everybody. */
  onStreamerChange: ((enabled: boolean) => void) | null;
  /** Recentres the 3D board; the control is disabled without it. */
  onViewReset: () => void;
  /** False while the flat fallback board is on screen. */
  zoomAvailable: boolean;
};

/** How a player plays: what their screen gives away, and how the board moves. */
export default function GameSettings({
  streamer,
  onStreamerChange,
  onViewReset,
  zoomAvailable,
}: GameSettingsProps) {
  const { t } = useLocale();
  const { boardZoom, boardViewLocked } = useSettings();
  const id = useId();
  const zoomDisabled = !zoomAvailable || boardViewLocked;
  const zoomDisabledReason = !zoomAvailable
    ? t(
        "Le zoom est disponible sur le plateau 3D.",
        "Zoom is available on the 3D board.",
      )
    : t(
        "Déverrouillez la vue du plateau pour ajuster le zoom.",
        "Unlock the board view to adjust zoom.",
      );
  const setZoom = (value: number) =>
    updateSettings({ boardZoom: clampBoardZoom(value) });
  const shortcuts = [
    [t("Glisser", "Drag"), t("Tourner et incliner", "Turn and tilt")],
    [t("Maj + glisser", "Shift + drag"), t("Déplacer", "Move")],
    [t("Molette ou + / -", "Wheel or + / -"), t("Zoomer", "Zoom")],
  ] as const;

  return (
    <>
      <div className="settings-row settings-streamer">
        <StreamerToggle enabled={streamer} onChange={onStreamerChange} />
      </div>
      <div className="settings-row">
        <span id={`${id}-zoom-label`}>
          <Icon name="search" size={24} />
          {t("Zoom du plateau", "Board zoom")}
        </span>
        <fieldset
          className="settings-zoom"
          aria-labelledby={`${id}-zoom-label`}
        >
          <ActionButton
            type="button"
            className="icon-button"
            aria-label={t("Dézoomer le plateau", "Zoom out")}
            disabled={zoomDisabled || boardZoom <= BOARD_ZOOM.min}
            disabledReason={
              zoomDisabled
                ? zoomDisabledReason
                : t(
                    "Le plateau est déjà dézoomé au maximum.",
                    "The board is already zoomed out as far as possible.",
                  )
            }
            onClick={() => setZoom(boardZoom - BOARD_ZOOM.step)}
          >
            -
          </ActionButton>
          <input
            type="range"
            className="toy-slider"
            min={BOARD_ZOOM.min}
            max={BOARD_ZOOM.max}
            step={BOARD_ZOOM.step}
            value={boardZoom}
            disabled={zoomDisabled}
            aria-labelledby={`${id}-zoom-label`}
            aria-describedby={`${id}-view-help`}
            aria-valuetext={`${Math.round(boardZoom * 100)} %`}
            style={
              {
                "--setting-progress": `${((boardZoom - BOARD_ZOOM.min) / (BOARD_ZOOM.max - BOARD_ZOOM.min)) * 100}%`,
              } as CSSProperties
            }
            onChange={(event) => setZoom(Number(event.target.value))}
          />
          <ActionButton
            type="button"
            className="icon-button"
            aria-label={t("Zoomer le plateau", "Zoom in")}
            disabled={zoomDisabled || boardZoom >= BOARD_ZOOM.max}
            disabledReason={
              zoomDisabled
                ? zoomDisabledReason
                : t(
                    "Le plateau est déjà zoomé au maximum.",
                    "The board is already zoomed in as far as possible.",
                  )
            }
            onClick={() => setZoom(boardZoom + BOARD_ZOOM.step)}
          >
            +
          </ActionButton>
          <output aria-labelledby={`${id}-zoom-label`}>
            {Math.round(boardZoom * 100)} %
          </output>
        </fieldset>
      </div>
      <label className="settings-row settings-switch-row">
        <span>
          <Icon name="lock" size={24} />
          {t("Verrouiller la vue du plateau", "Lock board view")}
        </span>
        <input
          type="checkbox"
          className="settings-switch toy-switch"
          checked={boardViewLocked}
          onChange={(event) =>
            updateSettings({ boardViewLocked: event.target.checked })
          }
        />
      </label>
      <div className="settings-actions">
        <ActionButton
          type="button"
          className="button secondary pause-action"
          aria-keyshortcuts="0"
          disabled={!zoomAvailable}
          disabledReason={t(
            "Le recentrage est disponible sur le plateau 3D.",
            "Reset view is available on the 3D board.",
          )}
          onClick={onViewReset}
        >
          <Icon name="reset" size={18} />
          {t("Vue par défaut", "Default view")}
          <span className="settings-key" aria-hidden="true">
            0
          </span>
        </ActionButton>
      </div>
      <div className="settings-shortcuts" id={`${id}-view-help`}>
        {zoomAvailable ? (
          <>
            <h3>
              {t(
                "Bouger la vue pendant la partie",
                "Moving the view in a match",
              )}
            </h3>
            {boardViewLocked && (
              <p>
                {t(
                  "La vue est verrouillée : ces gestes sont désactivés.",
                  "The view is locked, so these gestures are off.",
                )}
              </p>
            )}
            <dl>
              {shortcuts.map(([keys, action]) => (
                <div key={keys}>
                  <dt>{keys}</dt>
                  <dd>{action}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : (
          <p>
            {t(
              "Le plateau simplifié ne permet pas de zoomer ni de déplacer la vue.",
              "The flat board does not support zooming or moving the view.",
            )}
          </p>
        )}
      </div>
      <div className="settings-floor">
        <PlayerCrew />
      </div>
    </>
  );
}
