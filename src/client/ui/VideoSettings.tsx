import type { CSSProperties } from "react";
import { useEffect, useId, useState } from "react";
import { BOARD_ZOOM, clampBoardZoom } from "../board-view.js";
import { useLocale } from "../i18n.js";
import { updateSettings, useSettings } from "../settings/store.js";
import ActionButton from "./ActionButton.js";
import BoardCenterPicker from "./BoardCenterPicker.js";
import { PLAYER_COLORS } from "./board-display.js";
import CityIllustration from "./CityIllustration.js";
import Icon from "./Icon.js";
import SegmentedSetting from "./SegmentedSetting.js";

const GRAPHICS_ROOF = PLAYER_COLORS[0];

/** The machine it is named after. */
const POTATO = (
  <svg viewBox="0 0 120 88" aria-hidden="true" focusable="false">
    <path
      fill="#d99a55"
      d="M22 46c-4-22 16-38 40-38 26 0 42 14 38 38-3 20-18 32-40 32-23 0-35-13-38-32z"
    />
    <path
      fill="none"
      d="M34 26c5-6 11-9 18-10M86 60c-3 5-7 8-12 10M31 56h0M91 34h0"
    />
    <ellipse cx="50" cy="42" rx="4" ry="5.4" fill="#2a1a5e" stroke="none" />
    <ellipse cx="72" cy="42" rx="4" ry="5.4" fill="#2a1a5e" stroke="none" />
    <path fill="none" d="M53 55q8 8 16 0" />
  </svg>
);

export type VideoSettingsProps = {
  /** Recentres the 3D board; the control is disabled without it. */
  onViewReset: () => void;
  /** False while the flat fallback board is on screen. */
  zoomAvailable: boolean;
};

function useFullscreen() {
  const [active, setActive] = useState(Boolean(document.fullscreenElement));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const changed = () => setActive(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);
  async function toggle() {
    setFailed(false);
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setFailed(true);
    }
  }
  return { active, failed, supported: document.fullscreenEnabled, toggle };
}

export default function VideoSettings({
  onViewReset,
  zoomAvailable,
}: VideoSettingsProps) {
  const { t } = useLocale();
  const { graphics, boardZoom, boardViewLocked } = useSettings();
  const fullscreen = useFullscreen();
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
      <SegmentedSetting
        className="graphics-quality"
        icon="graphics"
        label={t("Graphismes", "Graphics")}
        options={[
          { value: "potato", label: "Potato PC", art: POTATO },
          {
            value: "low",
            label: t("Faible", "Low"),
            art: <CityIllustration tile={3} level={1} color={GRAPHICS_ROOF} />,
          },
          {
            value: "high",
            label: t("Élevé", "High"),
            art: <CityIllustration tile={3} level={3} color={GRAPHICS_ROOF} />,
          },
        ]}
        value={graphics}
        onChange={(value) => updateSettings({ graphics: value })}
      />
      {/* The flat board has no middle to dress. */}
      {zoomAvailable && <BoardCenterPicker setting />}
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
        <ActionButton
          type="button"
          className="button secondary pause-action"
          aria-pressed={fullscreen.active}
          disabled={!fullscreen.supported}
          disabledReason={t(
            "Le plein écran est indisponible dans ce navigateur.",
            "Fullscreen is unavailable in this browser.",
          )}
          onClick={() => void fullscreen.toggle()}
        >
          <Icon name="fullscreen" size={18} />
          {fullscreen.active
            ? t("Quitter le plein écran", "Exit fullscreen")
            : t("Plein écran", "Fullscreen")}
        </ActionButton>
      </div>
      {fullscreen.failed && (
        <p className="pause-error" role="status">
          {t(
            "Le navigateur n’a pas pu changer le mode plein écran. Réessayez.",
            "The browser could not change fullscreen mode. Try again.",
          )}
        </p>
      )}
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
    </>
  );
}
