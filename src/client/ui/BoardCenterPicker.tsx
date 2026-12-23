import { useId } from "react";
import { BOARD_CENTERS, type BoardCenter } from "../board-center.js";
import { useLocale } from "../i18n.js";
import { updateSettings, useSettings } from "../settings/store.js";
import Icon from "./Icon.js";
import "./BoardCenterPicker.css";

/** The board itself with each middle, taken from the 3D scene. */
const PICTURES = import.meta.glob<string>("./center/*.webp", {
  eager: true,
  import: "default",
});

/**
 * Picks what fills the middle of the board, on this player's screen only: a row
 * of pictures under the board of the home page, or one row of the settings.
 */
export default function BoardCenterPicker({
  setting = false,
}: {
  /** A row of the settings sheet. */
  setting?: boolean;
}) {
  const { t } = useLocale();
  const { boardCenter } = useSettings();
  const name = useId();
  const labels: Record<BoardCenter, string> = {
    town: t("Ville 3D", "3D town"),
    garden: t("Jardin", "Garden"),
    classic: t("Classique", "Classic"),
    map: t("Carte", "Map"),
    mat: t("Tapis", "Mat"),
    sky: t("Ciel", "Sky"),
  };
  return (
    <fieldset
      className={
        setting
          ? "settings-row settings-choice center-setting"
          : "board-center-picker"
      }
    >
      <legend>
        {setting && <Icon name="build" size={24} />}
        {t("Centre du plateau", "Board center")}
      </legend>
      <div className="center-tiles">
        {BOARD_CENTERS.map((center) => (
          <label key={center} className="center-tile">
            <input
              type="radio"
              name={name}
              value={center}
              checked={boardCenter === center}
              onChange={() => updateSettings({ boardCenter: center })}
            />
            <img
              src={PICTURES[`./center/${center}.webp`]}
              alt=""
              width={320}
              height={200}
              draggable={false}
            />
            <span>{labels[center]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
