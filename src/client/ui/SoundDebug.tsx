import { useEffect, useId, useState } from "react";
import { appleSound, isAppleTouch, sessionFor } from "../audio/apple-sound.js";
import { MUSIC, SOUND_IDS } from "../audio/catalogue.js";
import { readSound, type SoundReport } from "../audio/sound-report.js";
import { type translate, useLocale } from "../i18n.js";
import { useSettings } from "../settings/store.js";

const READ_EVERY = 500;

const PATHS = {
  "web-audio": ["Web Audio (iPhone)", "Web Audio (iPhone)"],
  player: ["Lecteur du navigateur", "Browser player"],
  television: ["Vidéo (téléviseur)", "Video (television)"],
} as const;

/** The word of the browser stays: it is what a search for an answer needs. */
function outputLabel(
  {
    path,
    state,
    rate,
    latency,
  }: Pick<SoundReport, "path" | "state" | "rate" | "latency">,
  t: typeof translate,
): string {
  if (state === null) return t("Pas encore ouverte", "Not open yet");
  const label =
    state === "running"
      ? t("active", "active")
      : state === "interrupted"
        ? t("prise par le téléphone", "taken by the phone")
        : path === "web-audio"
          ? t("en veille, touchez l’écran", "asleep, touch the screen")
          : t("en veille", "asleep");
  return [
    `${label} (${state})`,
    rate && `${rate / 1_000} kHz`,
    latency !== null && `${latency} ms`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Whether the music plays, or what it waits for. */
function musicLabel(
  report: SoundReport | null,
  { muted, musicVolume }: { muted: boolean; musicVolume: number },
  t: typeof translate,
): string {
  if (muted) return t("Coupée dans le jeu", "Muted in the game");
  if (musicVolume === 0) return t("Volume à zéro", "Volume at zero");
  if (!report)
    return appleSound.gestures > 0
      ? t("Pas encore chargée", "Not loaded yet")
      : t("Attend un toucher ou un clic", "Waits for a touch");
  const { piece, ready, late, lost } = report.music;
  if (lost) return t("Fichier impossible à lire", "File cannot be played");
  if (!piece) return t("Rien à jouer", "Nothing to play");
  const state =
    late !== null
      ? t("joue", "playing")
      : !ready
        ? t("se charge", "loading")
        : report.path === "web-audio" && report.state !== "running"
          ? t("attend la sortie", "waits for the output")
          : t("prête, pas encore entendue", "ready, not heard yet");
  return `${MUSIC[piece].title}${t("\u00a0: ", ": ")}${state}`;
}

/** Of the browser. Its iOS keeps an old number there: only this one is true. */
const version = ({ userAgent }: Navigator) =>
  (userAgent.match(/Version\/([\d.]+)/) ??
    userAgent.match(/ OS ([\d_]+)/))?.[1];

/** What the phone has made of our wish: it can ignore it without a word. */
function sessionLabel(
  settings: Parameters<typeof sessionFor>[0],
  t: typeof translate,
): string {
  const type = appleSound.sessionType();
  if (type === null) return t("inconnu ici", "unknown here");
  const asked = sessionFor(settings, false);
  // Before a touch nothing has been asked.
  return type === asked || appleSound.gestures === 0
    ? type
    : `${type}${t(`, ${asked} refusé`, `, ${asked} refused`)}`;
}

/**
 * What the sound of this device does, on one phone screen: enough to know from a
 * picture why nothing is heard. Mount it only while it is on screen.
 */
export default function SoundDebug() {
  const { t } = useLocale();
  const id = useId();
  const settings = useSettings();
  const [report, setReport] = useState(readSound);
  useEffect(() => {
    const timer = setInterval(() => setReport(readSound()), READ_EVERY);
    return () => clearInterval(timer);
  }, []);
  const apple = isAppleTouch(navigator);
  const { late = null, behind = 0 } = report?.music ?? {};
  const [pathFr, pathEn] =
    PATHS[report?.path ?? (apple ? "web-audio" : "player")];
  // An iPhone opens its output before the code that plays anything has come.
  const { context } = appleSound;
  const output =
    report ??
    (context && {
      path: "web-audio" as const,
      state: context.state,
      rate: context.sampleRate,
      latency: null,
    });
  const rows: (readonly [string, string])[] = [
    [
      t("Lecture", "Player"),
      [t(pathFr, pathEn), apple && version(navigator)]
        .filter(Boolean)
        .join(" · "),
    ],
    [
      t("Sortie", "Output"),
      output ? outputLabel(output, t) : t("Pas encore ouverte", "Not open yet"),
    ],
    [t("Musique", "Music"), musicLabel(report, settings, t)],
    [
      t("Retard", "Late by"),
      late === null
        ? "-"
        : `${Math.round(late)} ms${behind ? t(` · télévision ${behind} ms`, ` · television ${behind} ms`) : ""}`,
    ],
    [
      t("Bruitages", "Effects"),
      report ? `${report.effects} / ${SOUND_IDS.length}` : "-",
    ],
  ];
  if (apple)
    rows.push(
      [
        t("Niveau envoyé", "Level sent"),
        report?.level == null ? "-" : `${report.level} dB`,
      ],
      [
        t("Fichier", "File"),
        report?.file
          ? `${report.file.type}, ${report.file.silence} ms ${t("de silence", "of silence")}`
          : "-",
      ],
      [t("Mode audio", "Audio session"), sessionLabel(settings, t)],
      [t("Touchers", "Touches"), String(appleSound.gestures)],
      [
        t("Dernière erreur", "Last error"),
        appleSound.error ?? t("aucune", "none"),
      ],
    );
  return (
    <section className="pause-debug-sound" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>{t("Son", "Sound")}</h3>
      <dl>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
