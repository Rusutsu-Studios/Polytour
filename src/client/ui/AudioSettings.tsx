import type { CSSProperties } from "react";
import { useId } from "react";
import {
  type AudioCredit,
  LICENSE_LINKS,
  MUSIC,
  recordingsOf,
  SOUND_IDS,
} from "../audio/catalogue.js";
import { en, useLocale } from "../i18n.js";
import { updateSettings, useSettings } from "../settings/store.js";
import Icon from "./Icon.js";
import PlayerCrew from "./PlayerCrew.js";

const STEP = 0.05;

function CreditList({ credits }: { credits: readonly AudioCredit[] }) {
  const { t } = useLocale();
  return (
    <ul>
      {credits.map(({ title, author, source }) => (
        <li key={source + title}>
          <a
            href={source}
            target="_blank"
            rel="noreferrer"
            aria-label={t(`${title} (nouvel onglet)`, en`${title} (new tab)`)}
          >
            {title}
          </a>{" "}
          - {author}
        </li>
      ))}
    </ul>
  );
}

export default function AudioSettings() {
  const { t } = useLocale();
  const { muted, musicVolume, soundVolume } = useSettings();
  const id = useId();
  const sliders = [
    {
      key: "musicVolume",
      icon: "music",
      label: t("Musique", "Music"),
      value: musicVolume,
    },
    {
      key: "soundVolume",
      icon: "dice",
      label: t("Bruitages", "Sound effects"),
      value: soundVolume,
    },
  ] as const;
  return (
    <>
      <label className="settings-row settings-switch-row">
        <span>
          <Icon name={muted ? "muted" : "sound"} size={24} />
          {t("Couper le son", "Mute sound")}
        </span>
        <input
          type="checkbox"
          className="settings-switch toy-switch"
          checked={muted}
          onChange={(event) => updateSettings({ muted: event.target.checked })}
        />
      </label>
      {sliders.map(({ key, icon, label, value }) => (
        <div className="settings-row" key={key}>
          <label htmlFor={`${id}-${key}`}>
            <Icon name={icon} size={24} />
            {label}
          </label>
          <div className="settings-zoom">
            <input
              id={`${id}-${key}`}
              type="range"
              className="toy-slider"
              min={0}
              max={1}
              step={STEP}
              value={value}
              disabled={muted}
              aria-valuetext={`${Math.round(value * 100)} %`}
              style={
                { "--setting-progress": `${value * 100}%` } as CSSProperties
              }
              onChange={(event) =>
                updateSettings({ [key]: Number(event.target.value) })
              }
            />
            <output htmlFor={`${id}-${key}`}>
              {Math.round(value * 100)} %
            </output>
          </div>
        </div>
      ))}
      <details className="settings-credits">
        <summary>{t("Crédits audio", "Audio credits")}</summary>
        <h3>{t("Musique", "Music")}</h3>
        <p>
          {t(
            "Kevin MacLeod (incompetech.com), sous licence",
            "Kevin MacLeod (incompetech.com), licensed under",
          )}{" "}
          <a href={LICENSE_LINKS["CC BY 4.0"]} target="_blank" rel="noreferrer">
            Creative Commons: By Attribution 4.0
          </a>
          {t(
            ". Morceaux adaptés\u00a0: volume égalisé et fichiers recompressés.",
            ". Pieces adapted: volume evened out and files compressed again.",
          )}
        </p>
        <CreditList credits={Object.values(MUSIC)} />
        <h3>{t("Bruitages", "Sound effects")}</h3>
        <p>
          {t("Domaine public", "Public domain")} (
          <a href={LICENSE_LINKS["CC0 1.0"]} target="_blank" rel="noreferrer">
            CC0 1.0
          </a>
          ).
        </p>
        <CreditList credits={SOUND_IDS.flatMap(recordingsOf)} />
      </details>
      <div className="settings-floor">
        <PlayerCrew mood={() => (muted ? "away" : "joy")} />
      </div>
    </>
  );
}
