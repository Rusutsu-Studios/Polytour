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

/** The machine it is named after, painted like the figurines. */
const POTATO = (
  <svg viewBox="0 0 120 88" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="potato-skin" cx="36%" cy="26%" r="82%">
        <stop offset="0" stopColor="#f3c988" />
        <stop offset="0.5" stopColor="#dd9f58" />
        <stop offset="1" stopColor="#a9652c" />
      </radialGradient>
    </defs>
    <ellipse cx="60" cy="80" rx="34" ry="5" fill="#2a1a5e" opacity="0.18" />
    <path
      fill="url(#potato-skin)"
      d="M21 46C17 23 36 6 61 6c27 0 43 15 39 40-3 21-18 33-41 33-24 0-36-13-38-33z"
    />
    <path
      fill="#8a4d1f"
      opacity="0.55"
      d="M31 55a3 2 0 1 0 6 0 3 2 0 1 0-6 0M84 27a3.4 2.2 0 1 0 6.8 0 3.4 2.2 0 1 0-6.8 0M80 64a2.6 1.7 0 1 0 5.2 0 2.6 1.7 0 1 0-5.2 0"
    />
    <path
      fill="#ffffff"
      opacity="0.4"
      d="M34 30c4-9 12-14 22-15-9 4-15 9-19 17-2 3-5 1-3-2z"
    />
    <path
      fill="#4a2413"
      d="M46 42a4.2 5.6 0 1 0 8.4 0 4.2 5.6 0 1 0-8.4 0M68 42a4.2 5.6 0 1 0 8.4 0 4.2 5.6 0 1 0-8.4 0M52 54.5c2.6 3 5.6 4.5 9.2 4.5s6.6-1.5 9.2-4.5c1.2-1.4 3.2.2 2.2 1.8-2.8 4.2-6.6 6.2-11.4 6.2s-8.6-2-11.4-6.2c-1-1.6 1-3.2 2.2-1.8z"
    />
    <path
      fill="#ffffff"
      d="M50.2 39.5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0M72.2 39.5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0"
    />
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
