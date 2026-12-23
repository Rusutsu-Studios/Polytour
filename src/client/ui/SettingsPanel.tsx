import { motion } from "motion/react";
import {
  type KeyboardEvent,
  type ReactNode,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useLocale } from "../i18n.js";
import AccessibilitySettings, {
  type AccessibilitySettingsProps,
} from "./AccessibilitySettings.js";
import AudioSettings from "./AudioSettings.js";
import DebugSettings, { type DebugSettingsProps } from "./DebugSettings.js";
import Icon from "./Icon.js";
import RoomSettingsFields, { type RoomSettingsProps } from "./RoomSettings.js";
import VideoSettings, { type VideoSettingsProps } from "./VideoSettings.js";
import "./SettingsPanel.css";

export type SettingsTab =
  | "rules"
  | "video"
  | "accessibility"
  | "audio"
  | "debug";

const TAB_ICONS = {
  rules: "sliders",
  video: "screen",
  accessibility: "accessibility",
  audio: "sound",
  debug: "pulse",
} as const satisfies Record<SettingsTab, string>;

/** Height of one entry of the rail plus its gap; SettingsPanel.css agrees. */
const TAB_STEP = 54;

const TAB_MOVES: Partial<
  Record<string, (index: number, count: number) => number>
> = {
  ArrowDown: (index, count) => (index + 1) % count,
  ArrowRight: (index, count) => (index + 1) % count,
  ArrowUp: (index, count) => (index + count - 1) % count,
  ArrowLeft: (index, count) => (index + count - 1) % count,
  Home: () => 0,
  End: (_, count) => count - 1,
};

export type SettingsPanelProps = VideoSettingsProps &
  AccessibilitySettingsProps &
  DebugSettingsProps & {
    initialTab?: SettingsTab;
    debugAvailable: boolean;
    onDebugActiveChange: (active: boolean) => void;
    /** The room rules, when this screen belongs to a room. Null on the home screen. */
    rules?: RoomSettingsProps | null;
  };

/**
 * Personal preferences shared by the lobby and the match pause dialog. The rail
 * keeps its place while the page beside it changes and scrolls.
 */
export default function SettingsPanel({
  initialTab = "video",
  onViewReset,
  zoomAvailable,
  streamer,
  onStreamerChange,
  debugAvailable,
  onDebugActiveChange,
  rules = null,
  ...diagnostics
}: SettingsPanelProps) {
  const { locale, setLocale, t } = useLocale();
  const id = useId();
  const tabs: readonly SettingsTab[] = [
    ...(rules ? (["rules"] as const) : []),
    "video",
    "accessibility",
    "audio",
    ...(debugAvailable ? (["debug"] as const) : []),
  ];
  const [selectedTab, setTab] = useState<SettingsTab>(initialTab);
  // A tab this screen does not offer falls back to the first one it has.
  const tab = tabs.includes(selectedTab) ? selectedTab : (tabs[0] ?? "video");
  const tabRefs = useRef<
    Partial<Record<SettingsTab, HTMLButtonElement | null>>
  >({});
  const debugActive = debugAvailable && tab === "debug";

  // Stop diagnostic traffic before timers or events can see a closed tab.
  useLayoutEffect(() => {
    onDebugActiveChange(debugActive);
    return () => onDebugActiveChange(false);
  }, [debugActive, onDebugActiveChange]);

  const handleTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const next =
      tabs[TAB_MOVES[event.key]?.(tabs.indexOf(tab), tabs.length) ?? -1];
    if (!next) return;
    event.preventDefault();
    setTab(next);
    tabRefs.current[next]?.focus();
  };
  const tabLabels: Record<SettingsTab, string> = {
    rules: t("Règles", "Rules"),
    video: t("Vidéo", "Video"),
    accessibility: t("Accessibilité", "Accessibility"),
    audio: t("Audio", "Audio"),
    debug: t("Débogage", "Debug"),
  };
  const rulesNote = diagnostics.hasGame
    ? t(
        "Les réglages sont fixés pour toute la durée de cette partie.",
        "Settings are fixed for the duration of this game.",
      )
    : !rules?.save
      ? t(
          "Le chef de salle choisit les règles de la partie.",
          "The room leader chooses the rules of the game.",
        )
      : rules.disabled
        ? t(
            "Reconnexion en cours. Vos changements seront envoyés ensuite.",
            "Reconnecting. Your changes will be sent afterwards.",
          )
        : null;
  const pages: Record<SettingsTab, () => ReactNode> = {
    rules: () =>
      rules && (
        <div className="pause-rules">
          {rulesNote && <p className="field-note">{rulesNote}</p>}
          <RoomSettingsFields {...rules} />
        </div>
      ),
    video: () => (
      <VideoSettings onViewReset={onViewReset} zoomAvailable={zoomAvailable} />
    ),
    accessibility: () => (
      <AccessibilitySettings
        streamer={streamer}
        onStreamerChange={onStreamerChange}
      />
    ),
    audio: () => <AudioSettings />,
    debug: () => debugActive && <DebugSettings {...diagnostics} />,
  };

  return (
    <div className="personal-settings">
      <div className="settings-rail">
        <div
          className="settings-tabs"
          role="tablist"
          aria-orientation="vertical"
          aria-label={t("Catégories de réglages", "Settings categories")}
        >
          <motion.span
            className="settings-tab-marker"
            aria-hidden="true"
            initial={false}
            animate={{ y: tabs.indexOf(tab) * TAB_STEP }}
            transition={{ duration: 0.18, ease: "easeOut" }}
          />
          {tabs.map((value) => (
            <button
              key={value}
              ref={(element) => {
                tabRefs.current[value] = element;
              }}
              id={`${id}-tab-${value}`}
              type="button"
              role="tab"
              aria-selected={tab === value}
              aria-controls={`${id}-panel-${value}`}
              tabIndex={tab === value ? 0 : -1}
              onClick={() => setTab(value)}
              onKeyDown={handleTabKey}
            >
              <Icon name={TAB_ICONS[value]} size={20} />
              <span>{tabLabels[value]}</span>
            </button>
          ))}
        </div>
        <div className="settings-language">
          <label htmlFor={`${id}-language`}>{t("Langue", "Language")}</label>
          <select
            id={`${id}-language`}
            value={locale}
            onChange={(event) =>
              setLocale(event.target.value === "en" ? "en" : "fr")
            }
          >
            <option value="fr">Français</option>
            <option value="en">English</option>
          </select>
        </div>
      </div>
      {tabs.map((value) => (
        <div
          key={value}
          id={`${id}-panel-${value}`}
          className="settings-panel"
          role="tabpanel"
          aria-labelledby={`${id}-tab-${value}`}
          hidden={tab !== value}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: WAI-ARIA panels without controls need a keyboard focus target.
          tabIndex={0}
        >
          {pages[value]()}
        </div>
      ))}
    </div>
  );
}
