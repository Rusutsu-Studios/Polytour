import { type ReactNode, useId } from "react";
import { BOARD_CENTERS, type BoardCenter } from "../board-center.js";
import { useLocale } from "../i18n.js";
import { updateSettings, useSettings } from "../settings/store.js";
import "./BoardCenterPicker.css";

/** The middle of each thumbnail, inside the diamond 14,16 32,6 50,16 32,26. */
const MIDDLES: Record<BoardCenter, ReactNode> = {
  town: (
    <>
      <path d="m14 16 18-10 18 10-18 10z" fill="#9fcb59" />
      <path d="M26 15v-5l3-2 3 2v5l-3 2z" fill="#eb8a3c" />
      <path d="M33 21v-7l3-2 3 2v7l-3 2z" fill="#4a7fd0" />
      <path d="M22 20v-3l2-1 2 1v3l-2 1z" fill="#4fa564" />
    </>
  ),
  garden: <path d="m14 16 18-10 18 10-18 10z" fill="#9bc855" />,
  classic: (
    <>
      <path d="m14 16 18-10 18 10-18 10z" fill="#fcf7ea" />
      <path
        d="m17 16 15-8.3 15 8.3-15 8.300z"
        fill="none"
        stroke="#2f535d"
        strokeWidth="0.8"
      />
      <path d="M26 16h12" stroke="#2f535d" strokeWidth="2.4" />
      <circle cx="40.5" cy="16.7" r="1.1" fill="#c74024" />
    </>
  ),
  map: (
    <>
      <path d="m14 16 18-10 18 10-18 10z" fill="#86cdec" />
      <path
        d="M23 13.500l5-1.5 1 2-3 2 2 2-2 3-2-3zM33 10l7 2 3 3-4 2-3-2-2 1 2 4-3 1-2-5z"
        fill="#fdf6e0"
      />
    </>
  ),
  mat: (
    <>
      <path d="m14 16 18-10 18 10-18 10z" fill="#1f7282" />
      <ellipse cx="32" cy="16" rx="9" ry="5" fill="#2a8191" />
      <path
        d="m16.5 16 15.5-8.6 15.5 8.6-15.5 8.600z"
        fill="none"
        stroke="#f3e8d2"
        strokeWidth="0.7"
      />
    </>
  ),
  sky: (
    <>
      <path d="m14 16 18-10 18 10-18 10z" fill="#a9e0f6" />
      <path
        d="M22 18a2 2 0 0 1 1-3.8 3 3 0 0 1 5.5 0A2 2 0 0 1 29 18zM36 15a1.6 1.6 0 0 1 .6-3 2.4 2.4 0 0 1 4.5 0 1.6 1.6 0 0 1 .4 3z"
        fill="#fff"
      />
    </>
  ),
};

/** Picks what fills the middle of the board, on this player's screen only. */
export default function BoardCenterPicker() {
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
    <fieldset className="board-center-picker">
      <legend>{t("Centre du plateau", "Board center")}</legend>
      <div>
        {BOARD_CENTERS.map((center) => (
          <label key={center}>
            <input
              type="radio"
              name={name}
              value={center}
              checked={boardCenter === center}
              onChange={() => updateSettings({ boardCenter: center })}
            />
            <svg viewBox="0 0 64 32" aria-hidden="true">
              {/* The ring of lots, then the middle up to its inner edge. */}
              <path d="M32 0 64 16 32 32 0 16z" fill="#c9bfdc" />
              <g transform="translate(-9.6 -4.8) scale(1.3)">
                {MIDDLES[center]}
              </g>
            </svg>
            <span>{labels[center]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
